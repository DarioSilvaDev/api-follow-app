# 02 — Diseño de dominio: Turnos (Appointments)

> **Rol:** TL Backend · **Fecha:** 2026-12-12 · **Estado:** propuesta consolidada para
> revisión. **Solo diseño: no propone código ni migraciones ejecutables.**
> **Fuentes auditadas:** `prisma/schema.prisma`, `src/modules/maintenance/*`,
> `src/modules/care-episodes/*`, `src/common/context/*`, `src/common/guards/*`,
> `src/modules/workshops/*`, `ARCHITECTURE.md`, `DECISION-REGISTER.md` (D-023, D-024,
> D-057, D-058), `docs/ADR/ADR-003`, `docs/ADR/ADR-005`, `docs/UNIFIED-BASELINE.md`.
> **Borrador de trabajo:** `drafts/02-domain-design.draft.md` y revisión cruzada
> `drafts/review-tlback.md`.

---

## 1. Contexto y alcance

El taller necesita **ofrecer, reservar, confirmar, reprogramar, atender y cerrar** turnos
respetando horarios por sucursal, excepciones, capacidad, duración, llegada/no llegada y
la conversión en atención real (`CareEpisode`).

Invariante central del producto (D-023, D-057):

```text
Appointment = reserva / intención        CareEpisode = atención iniciada
```

**Fuera de alcance:** implementación, migraciones, UI, cobros, presupuestos y el
algoritmo detallado de disponibilidad (ver `05-AVAILABILITY-ENGINE.md`).

---

## 2. Auditoría de la arquitectura actual

### 2.1 Qué existe y qué se reutiliza

| Elemento | Estado | Reutilización | Brecha |
|---|---|---|---|
| `Appointment` | Modelo Prisma operativo | **Sí**, es el agregado natural | Sin `endsAt`, duración, versión, historial ni anti-solapamiento |
| `AppointmentStatus` | `scheduled, confirmed, in_progress, completed, cancelled, no_show` | Parcial | `scheduled` ambiguo; `in_progress` duplica la atención; falta `checked_in` |
| Endpoints `/maintenance/appointments` | CRUD + cancel | Parcial | Sin transiciones explícitas, disponibilidad ni idempotencia; `PATCH` crudo |
| `BusinessHour` / `BusinessHourException` | Por sucursal, `Time`, único por día | **Sí** | Un intervalo por día; sin CHECKs; sin timezone |
| `WorkshopBranch` | Sucursal con `isActive`, dirección, miembros | **Sí** | Sin timezone ni configuración de agenda |
| `WorkshopMember` | Rol, `defaultBranchId`, estado | **Sí** | `defaultBranchId` es operativo, no seguridad; no hay scope por sucursal |
| `CareEpisode` | Atención con `appointmentId?`, check-in, estados | **Sí** | Sin invariante de un episodio abierto por turno |
| `ServiceType` / `Specialty` | Catálogo global | **Sí** | Sin duración ni oferta por taller |
| Permisos `appointment.*` | `create/update/cancel/list/read` | **Sí** | Faltan permisos para transiciones excepcionales |
| Guards | JWT, Context, Permissions, ConditionalPermissions, WorkshopOnly | **Sí** | No inventar un motor paralelo |
| Eventos | `EventEmitter2`; hoy `appointment.created` | **Sí** | Faltan eventos de ciclo; sin outbox |
| Auditoría | `WorkshopAuditLog` administrativo | Parcial | No hay historial de turno |
| Timezone | `User.timezone`; sucursal no tiene | No | El motor necesita zona de sucursal |

### 2.2 Hallazgos que condicionan el diseño

1. **`customerId` hoy recibe `user.id` del miembro autenticado**, no al cliente
   (`CreateAppointmentCommand(dto, user.id)`). Semántica incorrecta y bloqueante.
2. **`branchId` no se valida contra el taller** en el create; un `branchId` ajeno pasa.
3. **`PATCH /maintenance/appointments/:id`** permite cambiar `vehicleId`, `workshopId` y
   `branchId` sin revalidar tenant/acceso: escape de tenant latente.
4. **Cancel no valida estado**: se puede cancelar un turno `completed` o re-cancelar.
5. **No hay constraint anti-solapamiento ni duración**.
6. **`in_progress` nunca se escribe hoy**; la ejecución vive en `CareEpisode`/`WorkOrder`.
7. **No hay timezone de taller/sucursal**; `BusinessHour` es hora local sin referencia.
8. **Los eventos son in-process y sin outbox**: no son fuente de verdad ni entrega garantizada.
9. **`ARCHITECTURE.md` ya mapea `Appointment` a `Scheduling`**, aunque el código vive en
   `Maintenance`.

---

## 3. Ubicación del módulo

### D-AP-01 · Crear `scheduling/` con convivencia y objetivo final de mudanza

| Opción | Pros | Contras |
|---|---|---|
| A. Extender `maintenance/` | Cero mudanza, menos riesgo inmediato | “God module”; la agenda crecerá (disponibilidad, calendario, booking, recordatorios) |
| B. Mover todo a `scheduling/` de una vez | Alinea con la arquitectura documentada | Big-bang con riesgo de regresión |
| C. Convivir: `scheduling/` dueño del turno; `maintenance/` conserva WorkOrder/Estimate/ServiceRecord y delega | Bajo riesgo, una sola fuente de verdad, migración por fases | Dos módulos tocan la entidad durante la transición |

**Recomendación: C, con objetivo final B.**

- `scheduling/` es dueño del ciclo del turno (crear, confirmar, reprogramar, cancelar,
  no-show, check-in, disponibilidad, historial).
- `maintenance/` conserva ejecución (`WorkOrder`, `Estimate`, `ServiceRecord`) y sus
  vínculos con `CareEpisode`.
- Los endpoints actuales de `maintenance/appointments` **delegan** en handlers de
  `scheduling/`; no se reimplementan.
- `care-episodes/` sigue siendo dueño del check-in y del ciclo de la atención.

No se duplica la tabla ni el concepto.

---

## 4. Modelo conceptual

### 4.1 Bounded context

**Scheduling** es responsable de: configuración de agenda por sucursal (capacidad,
duración, buffers, ventanas), disponibilidad, ciclo de vida de la reserva, historial y
eventos de agenda.

**No** es responsable de: ejecución técnica (`CareEpisode`, `WorkOrder`), presupuestos
(`Estimate`) ni horarios comerciales como dato maestro (los **consume** de Workshops).

**Maintenance:** `WorkOrder`, `Estimate`, `ServiceRecord`, vínculo operativo con atención.
**CareEpisodes:** inicio de atención, check-in, evidencia, verificación y cierre.

### 4.2 Aggregates

| Aggregate | Raíz | Invariante |
|---|---|---|
| Appointment | `Appointment` | No puede exceder la capacidad de la sucursal en su intervalo activo |
| BranchSchedulingSettings | Configuración 1:1 por sucursal | Valores válidos y auditables |
| AppointmentHistory | Historial append-only | Inmutable, escrito en la misma transacción |

`BusinessHour`/`BusinessHourException` son datos maestros de la sucursal (Workshops);
Scheduling los lee.

### 4.3 Entidades y value objects

**Entidades:** `Appointment` (raíz), `AppointmentHistory` (append-only). Post-MVP:
`AppointmentService`, `AppointmentHold`, `ScheduleBlock`.

**Value objects:** `TimeSlot { startUtc, endUtc, timezone }` (intervalo semiabierto
`[start, end)`), `ServiceDuration { minutes > 0 }`, `Capacity { slots ≥ 1 }`,
`IdempotencyKey`, `CancellationReason`, `ActorRef { userId?, memberId?, contextType }`,
`AppointmentVersion`.

### 4.4 Turno vs. Atención

```text
Appointment ── 1..N (histórico) ──> CareEpisode
CareEpisode ── 0..1 ──> Appointment   (walk-in permitido)
Regla operativa: máximo UN CareEpisode abierto por Appointment.
```

- El turno puede existir sin atención (no-show, cancelado).
- La atención puede existir sin turno (walk-in; D-057).
- El check-in es el punto de unión; si hay turno se vincula, si no se crea igual.
- Cerrar/cancelar el turno **nunca** destruye ni cancela automáticamente la atención (D-023).
- El turno no duplica kilometraje, evidencia, diagnóstico ni repuestos.

---

## 5. Máquina de estados

### 5.1 Contrato canónico (único)

Se conservan los nombres existentes para minimizar migración:

```text
scheduled (Pendiente) ──> confirmed ──> checked_in ──> completed
      │                      │              │
      ├──> cancelled         ├──> cancelled ├──> cancelled (solo override)
      └──> no_show           └──> no_show
in_progress = legacy, solo lectura (nunca se escribe)
```

- `scheduled` = pendiente/solicitado. Etiqueta UI: **“Pendiente”**.
- `confirmed` = aceptado. Un turno creado por el taller nace acá.
- `checked_in` = el vehículo llegó y la atención existe.
- `completed` = atención cerrada o cierre administrativo.
- `cancelled` / `no_show` = terminales.
- `rescheduled` **no es estado**: es evento + fila de historial.
- `in_progress` se conserva en el enum por compatibilidad, sin escrituras nuevas.

### 5.2 Transiciones

| # | Transición | Actor | Precondiciones | Efectos | Evento |
|---|---|---|---|---|---|
| T1 | `∅ → confirmed` | Staff con `appointment.create` | Sucursal activa del taller; horario válido; capacidad; vehículo accesible; fecha futura | Crea turno + historial `created`; `confirmedAt = now()` | `appointment.created` |
| T2 | `∅ → scheduled` | Staff (guardar como solicitud) o público (futuro) | Igual que T1 | Crea turno + historial | `appointment.created` (+ `confirmation_requested`) |
| T3 | `scheduled → confirmed` | Staff con `appointment.update` | Turno vigente, no cancelado, fecha futura | `confirmedAt`; historial | `appointment.confirmed` |
| T4 | `scheduled/confirmed → cancelled` | Staff con `appointment.cancel`; cliente (futuro) | Motivo cuando cancela el taller | `cancelledAt`, motivo, libera capacidad; historial | `appointment.cancelled` |
| T5 | `confirmed → no_show` | Staff con `appointment.update` (MVP) | `now() ≥ scheduledFor + tolerancia`; sin check-in | `noShowAt` (si se aprueba), libera capacidad; historial | `appointment.no_show` |
| T6 | `confirmed → checked_in` | Staff con `care-episode.create` | Ventana de llegada; sucursal activa; sin episodio abierto del turno | Crea/vincula `CareEpisode` en la **misma transacción**; historial | `appointment.checked_in` + `care-episode.created` |
| T7 | `checked_in → completed` | Sistema (listener de cierre) o staff con `appointment.override` | Episodio vinculado cerrado, o decisión administrativa | `completedAt`; historial | `appointment.completed` |
| T8 | `scheduled/confirmed → mismo estado` (**reschedule**) | Staff con `appointment.update` | Nueva franja disponible; motivo si el contrato lo exige | Actualiza `scheduledFor`, `endsAt`, `durationMinutes` si cambia; historial antes/después | `appointment.rescheduled` |
| T9 | `checked_in → cancelled` | **Excepcional:** staff con `appointment.override` | Motivo obligatorio; **no** cancela el episodio | Marca turno cancelado; atención sigue | `appointment.cancelled` (`cancelledBy: workshop_override`) |
| T10 | asignar/cambiar empleado | Staff con `appointment.update` | Miembro activo del taller | Actualiza `assignedToMemberId`; historial `assigned` | `appointment.assigned` |

- `no_show` es terminal. Llegada tardía posterior = walk-in.
- Antes de marcar no-show, el check-in tardío es válido con advertencia si la política lo permite.
- Toda transición usa `updateMany({ where: { id, status: expected, version } })` y
  verifica `count === 1`; si es 0 → 409.

### 5.3 Estados que NO son independientes

| Estado propuesto | Veredicto | Razón |
|---|---|---|
| `rescheduled` | No es estado | Es una transición; el turno sigue vigente con otra fecha |
| `in_progress` | No es estado del turno | La ejecución pertenece a `CareEpisode`/`WorkOrder`; ya no se escribe |
| `requested` / `pending_confirmation` | No en MVP | Duplican `scheduled`; no crear dos nombres para lo mismo |
| `checked_in` | Sí, estado materializado | Fuente de verdad: `CareEpisode.checkedInAt`, proyectada en la misma transacción |

---

## 6. Reglas de negocio

### 6.1 Creación
- **BR-01:** fecha futura, ≥ `now() + minLead`, ≤ `now() + maxAdvanceDays`.
- **BR-02 (tenant):** `branchId` debe existir, pertenecer al `workshopId` del contexto y
  estar activa. El `workshopId` sale del contexto, nunca del body.
- **BR-03 (vehículo):** el llamador debe tener acceso según `VehicleAccessService`
  (D-024 A1). Primer turno de vehículo nuevo: decisión pendiente (07).
- **BR-04 (duración):** `durationMinutes > 0`; `endsAt = scheduledFor + duración`;
  defaults y override acotados.
- **BR-05 (horario):** el intervalo completo debe caer dentro de horario + excepción –
  bloqueos (si existen).
- **BR-06 (capacidad):** la concurrencia máxima dentro del intervalo no supera la
  capacidad de la sucursal. Ocupan: `scheduled`, `confirmed`, `checked_in` (hasta
  `endsAt`). No ocupan: `completed`, `cancelled`, `no_show`.
- **BR-07 (miembro):** si se asigna, debe pertenecer al taller y estar activo. En MVP es
  soft: se advierte solapamiento, no se bloquea.
- **BR-08 (idempotencia):** `Idempotency-Key` en create/reschedule; misma clave + mismo
  payload = mismo resultado; distinto payload = 409.
- **BR-09 (sucursal inactiva):** no acepta turnos nuevos ni reprogramaciones.

### 6.2 Reprogramación
Solo desde `scheduled`/`confirmed`; revalidar disponibilidad excluyendo el propio turno;
máximo configurable; ventana mínima; conservar estado; registrar antes/después y motivo.

### 6.3 Cancelación
Motivo obligatorio cuando cancela el taller; ventana del cliente configurable (futuro);
idempotente si ya está cancelado; 409 si `checked_in`/`completed`/`no_show` salvo
override; libera capacidad en el mismo commit.

### 6.4 No-show
Solo después de `scheduledFor + tolerancia`; requiere motivo/observación opcional;
terminal en MVP.

### 6.5 Check-in
Delega en el flujo de `CareEpisode`; no duplica odómetro, evidencia ni validaciones. Si
ya existe episodio abierto vinculado, es idempotente y devuelve el existente. Turno
terminal no puede hacer check-in.

### 6.6 Modificación
`PATCH` no puede cambiar `workshopId`, `branchId`, `vehicleId` ni `status`. Editables:
`reason`, `description`, `assignedToMemberId`, `serviceTypeId`, `durationMinutes`
(revalidando disponibilidad). `scheduledFor` solo vía `reschedule`.

---

## 7. APIs

### 7.1 Camino interno (panel taller)

**Canónico:** `/scheduling/...`. **Compatibilidad:** `/maintenance/appointments/...`
delega durante la transición, sin duplicar lógica.

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/scheduling/appointments` | `appointment.create` | Crear. Header `Idempotency-Key` |
| GET | `/scheduling/appointments` | `appointment.list` | Filtros: rango, sucursal, estado, empleado, vehículo, texto; paginación |
| GET | `/scheduling/appointments/summary` | `appointment.list` | Contadores del día/rango por sucursal |
| GET | `/scheduling/appointments/:id` | `appointment.read` | Detalle + historial resumido + atenciones |
| PATCH | `/scheduling/appointments/:id` | `appointment.update` | Editar campos permitidos; `If-Match: version` |
| POST | `/scheduling/appointments/:id/confirm` | `appointment.update` | T3 |
| POST | `/scheduling/appointments/:id/reschedule` | `appointment.update` | T8; motivo |
| POST | `/scheduling/appointments/:id/cancel` | `appointment.cancel` | T4; motivo |
| POST | `/scheduling/appointments/:id/check-in` | `care-episode.create` | T6; compone el check-in existente |
| POST | `/scheduling/appointments/:id/no-show` | `appointment.update` | T5 |
| POST | `/scheduling/appointments/:id/assign` | `appointment.update` | T10 |
| POST | `/scheduling/appointments/:id/override-cancel` | `appointment.override` | T9; owner |
| GET | `/scheduling/appointments/:id/history` | `appointment.read` | Historial append-only |
| GET | `/scheduling/availability` | `appointment.list` | Slots + estado del día |
| GET/PATCH | `/scheduling/branches/:branchId/settings` | `appointment.list` / `workshop.update` | Configuración de agenda |
| GET/POST/DELETE | `/scheduling/branches/:branchId/blocks` | `appointment.list` / `workshop.hours.set` | Bloqueos (post-MVP si no se aprueba) |

Los horarios semanales y excepciones se exponen vía Workshops (`workshop.hours.set`).

### 7.2 API pública (post-MVP, no implementar sin decisión)

`GET /public/workshops/:slug/availability`, `POST /public/workshops/:slug/appointment-requests`,
`GET /public/appointment-requests/:token`, cancel/reschedule por token. Throttle, token
firmado de corta vida, sin PII de terceros, sin enumeración.

### 7.3 DTOs de alto nivel

**CreateAppointmentDto:** `branchId`; `vehicleId` (o placa según decisión); `scheduledFor`
ISO con offset; `serviceTypeId?`; `customServiceLabel?`; `durationMinutes?` (acotado);
`assignedToMemberId?`; `reason` (≤200); `description?`; `customerId?` (semántica a
decidir); `Idempotency-Key`.

**AppointmentResponseDto:** `id`, `status`, `version`, `scheduledFor`, `endsAt`,
`timezone`, `workshopId`, `branchId`, `vehicle { id, licensePlate }`,
`customer { id, firstName, lastName }` (proyección), `assignedToMemberId`, `service`,
`careEpisodes[] { id, status, checkedInAt, closedAt }`, `confirmedAt`, `checkedInAt`,
`completedAt`, `cancelledAt`, `cancellationReason`, `noShowAt?`, `createdAt`, `updatedAt`.

**RescheduleAppointmentDto:** `scheduledFor`, `reason` (según contrato),
`assignedToMemberId?`.
**CancelAppointmentDto:** `reason` (obligatorio staff), `lateCancellation?` derivado.
**AvailabilityQueryDto:** `branchId`, `from`, `to`, `serviceTypeId?`,
`durationMinutes?`, `memberId?`, `ignoreAppointmentId?`, `granularityMinutes?`.

### 7.4 Errores de dominio

Se mantiene el envelope existente (D-025); se agregan códigos estables solo donde la UI
los necesita distinguir:

`APPOINTMENT_SLOT_UNAVAILABLE` (409, con alternativas) ·
`APPOINTMENT_INVALID_TRANSITION` (409, `currentStatus`) ·
`APPOINTMENT_VERSION_CONFLICT` (409, `currentVersion`) ·
`APPOINTMENT_OUTSIDE_SCHEDULE` (422) ·
`APPOINTMENT_BRANCH_INACTIVE` (422) ·
`APPOINTMENT_CANCELLATION_WINDOW_CLOSED` (409) ·
`IDEMPOTENCY_KEY_REUSED` (409).

Se reutilizan `PERMISSION_DENIED`, `INVALID_CONTEXT`, `NOT_FOUND`, `VALIDATION_ERROR`,
`CONFLICT`, `RATE_LIMITED`.

---

## 8. Integraciones

| Contexto | Relación | Regla |
|---|---|---|
| Workshop | Tenant dueño | `workshopId` desde el contexto |
| WorkshopBranch | Sucursal del turno | Validar pertenencia y `isActive`; consumir horarios; timezone |
| WorkshopMember | Asignado/actor | Validar pertenencia y estado; `defaultBranchId` no es autorización |
| User | Cliente/actor | Semántica del cliente a decidir (07) |
| Vehicle | Vehículo del turno | `VehicleAccessService` |
| CareEpisode | Atención | Vínculo N histórico, 1 abierto; nunca destruir |
| WorkOrder/Estimate/ServiceRecord | Ejecución | No acoplar estados |
| ServiceType | Catálogo | Leer; snapshot de duración si se adopta |
| Plan/Subscription | Features | Entitlement en el caso de uso, no en el guard de permisos (ADR-003 separa feature de permission) |

**Eventos:** se emiten después del commit, desde el handler, nunca desde el repositorio.
`EventEmitter2` es in-process y sin outbox: no es fuente de verdad ni entrega garantizada.

---

## 9. Seguridad y autorización

### 9.1 Guards
`JwtAuthGuard` + `ContextGuard` a nivel controller; `WorkshopOnlyGuard` antes de
`PermissionsGuard` en rutas WORKSHOP-only; `PermissionsGuard` con `@Permissions(...)`;
`ConditionalPermissionsGuard` solo si una ruta es compartida PERSONAL/WORKSHOP;
`VehicleAccessService` para el vehículo; `@ActiveContext()` en todos los handlers.

### 9.2 Permisos

**Existentes:** `appointment.create`, `.update`, `.cancel`, `.list`, `.read`.

**Recomendación MVP:** mantener los 5 y agregar `appointment.override` (solo owner) para
T9/sobreturno. Check-in se gatea con `care-episode.create` (no duplicar permisos).
No-show y asignación se gatean con `appointment.update` en MVP.
Granularidad futura (`confirm`, `reschedule`, `assign`, `no-show`) solo si aparece una
restricción real entre roles.

### 9.3 Matriz de roles MVP

| Acción | Owner | Mechanic | Employee (recepción) |
|---|---|---|---|
| Ver agenda/detalle | ✅ | ✅ | ✅ |
| Crear turno | ✅ | ❌ | ✅ |
| Confirmar/reprogramar/asignar/no-show | ✅ | ❌ | ✅ |
| Cancelar | ✅ | ❌ | ✅ |
| Check-in | ✅ | ✅ (`care-episode.create`) | ✅ |
| Override | ✅ | ❌ | ❌ |
| Configurar agenda | ✅ (`workshop.*`) | ❌ | ❌ |

La matriz debe reflejarse en `workshops.constants.ts`, el seed y los tests, no solo en la UI.

### 9.4 Scoping
- **Tenant:** `appointment.workshopId === ctx.workshopId` en toda lectura/escritura.
  Preferir 404 a 403 para no filtrar existencia; documentar la política.
- **Sucursal:** `branchId` debe pertenecer al taller. En MVP la autorización es
  workshop-wide; `defaultBranchId` es un default operativo de UI, no un límite de
  seguridad. Si el producto quiere scope por sucursal, modelarlo explícitamente.
- **Vehículo:** `VehicleAccessService`.
- **PII:** proyección explícita; enmascarar teléfono/email para roles sin necesidad; no
  loggear patentes, teléfonos ni notas internas.

### 9.5 Riesgos a cubrir
IDOR por `branchId`/`vehicleId`; escalada por `PATCH`; enumeración pública; fuga de PII en
slots; reutilización de idempotency key de otro tenant; rate limiting; logs sin secretos.

---

## 10. Concurrencia e integridad (resumen)

Detalle en `05-AVAILABILITY-ENGINE.md`.

- Verificación de capacidad y escritura en **la misma transacción**.
- Advisory lock transaccional por `(sucursal, fecha local)` como control primario.
- `updateMany` condicional por estado + `version` en toda transición.
- Idempotencia con unique `(workshopId, idempotencyKey)` en MVP.
- Check-in: máximo un episodio abierto por turno (índice único parcial).
- Reprogramación: lock de fila + locks de días viejo/nuevo ordenados para evitar deadlocks.
- Timeout de lock y reintento acotado ante `40001`/`40P01`.
- No confiar en el reloj del cliente.

**Carreras típicas:** dos recepcionistas reservan el último slot; reintento de red crea
dos turnos; dos check-in del mismo turno; cancelar vs. reprogramar; hold que expira.

---

## 11. Auditoría e historial

`AppointmentHistory` append-only, con columnas tipadas (ver `03-DATABASE-DESIGN.md`):
`eventType`, `fromStatus?`, `toStatus?`, `previousScheduledFor?`, `newScheduledFor?`,
`actorUserId?`, `actorMemberId?`, `actorContext`, `reason?`, `occurredAt`.

- Se escribe en la misma transacción que el cambio.
- Sin update/delete desde la aplicación.
- No guarda secretos ni tokens.
- No reemplaza `WorkshopAuditLog` (auditoría administrativa/seguridad); si una acción
  merece auditoría de seguridad (override post check-in), se registra explícitamente, sin
  duplicar por accidente.
- Retención: mientras exista el taller; el turno con historia no se borra físicamente.

---

## 12. Eventos de dominio

| Evento | Cuándo | Payload mínimo |
|---|---|---|
| `appointment.created` | T1/T2 | `appointmentId`, `workshopId`, `branchId`, `vehicleId`, `scheduledFor` |
| `appointment.confirmation_requested` | T2 pendiente | `appointmentId`, `confirmationExpiresAt?` |
| `appointment.confirmed` | T3 | `appointmentId`, `confirmedAt` |
| `appointment.rescheduled` | T8 | `appointmentId`, `previousScheduledFor`, `scheduledFor`, `actor` |
| `appointment.cancelled` | T4/T9 | `appointmentId`, `cancelledBy`, `reason` |
| `appointment.no_show` | T5 | `appointmentId`, `scheduledFor` |
| `appointment.checked_in` | T6 | `appointmentId`, `careEpisodeId`, `checkedInAt` |
| `appointment.completed` | T7 | `appointmentId`, `careEpisodeId` |
| `appointment.assigned` | T10 | `appointmentId`, `memberId` |
| `appointment.reminder_due` | Job futuro | `appointmentId`, `scheduledFor` |

Las notificaciones derivan de estos eventos (ver `06-NOTIFICATIONS-DESIGN.md`).

---

## 13. Riesgos técnicos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Solapamiento por carrera | Doble reserva | Lock + conteo en tx |
| `PATCH` cambia tenant/vehículo | IDOR | Campos inmutables + revalidación |
| `customerId` mal semantizado | Datos de cliente incorrectos | Decisión de producto + corrección/backfill |
| Sin timezone de sucursal | Slots corridos en DST | `WorkshopBranch.timezone` + tests |
| `ServiceType` sin duración | No se reserva franja | Snapshot de duración + default |
| `BusinessHour` único por día | Sin mediodía | Multi-intervalo o limitación explícita |
| Eventos in-process | Notificación perdida | Reconciliación; no depender del evento |
| Backfill de `scheduled` | Historia inventada | Migración explícita y reversible; decisión humana |
| Cambio de horario con turnos | Turnos fuera de horario | Validar conflictos antes de guardar |
| Superficie pública | Enumeración/abuso | Token, throttle, sin PII |

---

## 14. Definition of Ready

- [ ] Ciclo de estados aprobado y backfill decidido (H-01).
- [ ] Modelo de cliente decidido (H-02).
- [ ] Capacidad y duración aprobadas (H-03/H-04).
- [ ] Permisos y matriz de roles congelados (H-05).
- [ ] Timezone y multi-intervalo aprobados (H-07/H-10).
- [ ] Estrategia de concurrencia aprobada (05).
- [ ] Plan de migración y tests de aceptación definidos (08).

Las decisiones pendientes y sus recomendaciones están en `07-DECISION-LOG.md`.
