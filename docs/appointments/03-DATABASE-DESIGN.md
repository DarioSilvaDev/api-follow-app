# 03 — Diseño de base de datos: Turnos (Appointments)

> **Rol:** Database Architect · **Fecha:** 2026-12-12 · **Estado:** propuesta consolidada
> **Solo diseño.** No implica cambios de schema, migraciones ni código.
> **Repo auditado:** `api-follow-app` · PostgreSQL + Prisma 6 · NestJS.
> **Borrador de trabajo:** `drafts/03-database-design.draft.md` y revisión
> `drafts/review-database.md`.

---

## 0. Resumen ejecutivo

El modelo actual de `Appointment` es un **CRUD mínimo de turno**: identifica vehículo,
taller, sucursal, cliente, empleado opcional y un instante de inicio. Sirve como registro
operativo, pero **no alcanza para una agenda real**: no tiene duración ni fin (no se puede
detectar doble reserva), no vincula servicio, no registra origen/actores, no conserva
historial, la sucursal no tiene zona horaria y los índices no responden a las consultas de
agenda.

**Recomendación:** evolucionar la tabla existente de forma **aditiva** (no reemplazarla) y
agregar un conjunto pequeño de satélites: historial append-only, configuración de agenda
por sucursal y (si se aprueba) servicios del turno. La doble reserva se controla en el
MVP con **advisory lock transaccional + revalidación + versión optimista**; la
**exclusion constraint** queda como defensa futura solo si la asignación de empleado se
vuelve un recurso exclusivo.

---

## 1. Límites y categorías de datos

### 1.1 Lo que ya existe (auditado)

| Área | Modelo | Observación |
|---|---|---|
| Turno | `Appointment` | Operativo; sin duración/fin |
| Estado | `AppointmentStatus` | `scheduled, confirmed, in_progress, completed, cancelled, no_show` |
| Horario | `BusinessHour` | `branchId + weekday` único; `Time(0)` |
| Excepción | `BusinessHourException` | `branchId + date` único |
| Catálogo | `ServiceType` | Global, sin duración ni oferta por taller |
| Especialidad | `Specialty`, `ServiceTypeSpecialty`, `WorkshopSpecialty` | Ya relaciona servicios |
| Atención | `CareEpisode` | `appointmentId` opcional; FKs históricas `Restrict` |
| Orden | `WorkOrder` | `appointmentId` opcional; FK `SET NULL` |
| Sucursal | `WorkshopBranch` | Sin zona horaria |
| Personal | `WorkshopMember` | `defaultBranchId`; sin membresía por sucursal |
| Usuario | `User` | Tiene `timezone` (IANA) |

### 1.2 Categorías ADR-005
- **Histórica (no borrar):** `CareEpisode`, `ServiceRecord`, `VehicleOwnership`,
  `VehicleTransfer`, `WorkOrder` completado, `Estimate` convertido.
- **Operacional:** `Appointment` en borrador, `Estimate`/`WorkOrder` sin historia.
- **Retiro (soft delete):** `Vehicle`, `Workshop`, `User` con `deletedAt`.

El turno es operacional **mientras es borrador**. Cuando origina `CareEpisode`,
`WorkOrder` o historial, deja de ser descartable en la práctica. **No se propone soft
delete.**

### 1.3 Fuera de alcance
No se modifican archivos ni migraciones. No se introducen RLS, particionado, outbox, Kafka
ni otra infraestructura. No se redefine `CareEpisode` ni el modelo de identidad.

---

## 2. Auditoría del esquema actual

### 2.1 `Appointment` hoy

```prisma
model Appointment {
  id                   String            @id @default(uuid()) @db.Uuid
  vehicleId            String            @map("vehicle_id") @db.Uuid
  workshopId           String            @map("workshop_id") @db.Uuid
  branchId             String            @map("branch_id") @db.Uuid
  customerId           String            @map("customer_id") @db.Uuid
  assignedToMemberId   String?           @map("assigned_to_member_id") @db.Uuid
  scheduledFor         DateTime          @map("scheduled_for") @db.Timestamptz(6)
  mileageAtAppointment Int?              @map("mileage_at_appointment")
  reason               String            @db.VarChar(200)
  description          String?
  status               AppointmentStatus @default(scheduled)
  confirmedAt          DateTime?         @map("confirmed_at") @db.Timestamptz(6)
  cancelledAt          DateTime?         @map("cancelled_at") @db.Timestamptz(6)
  cancellationReason   String?           @map("cancellation_reason")
  createdAt            DateTime          @default(now()) @map("created_at")
  updatedAt            DateTime          @updatedAt @map("updated_at")
  // relaciones ...
  @@index([vehicleId]) @@index([workshopId]) @@index([branchId])
  @@index([customerId]) @@index([scheduledFor]) @@index([status])
  @@map("appointments")
}
```

`createdAt`/`updatedAt` son `TIMESTAMP(3)` sin zona mientras `scheduledFor` es
`TIMESTAMPTZ`: inconsistencia preexistente que las columnas nuevas no repiten.

### 2.2 Sirve tal cual
Identidad UUID · `scheduledFor TIMESTAMPTZ` · `vehicleId/workshopId/branchId/customerId` ·
`assignedToMemberId` opcional · `mileageAtAppointment` · `reason/description` ·
`confirmedAt/cancelledAt/cancellationReason` · `BusinessHour` como concepto semanal ·
`BusinessHourException` por fecha · `ServiceType` · `CareEpisode.appointmentId` ·
`WorkOrder.appointmentId` · `User.timezone`.

### 2.3 Falta
Duración y fin · servicio tipado · origen · creador/modificador · historial ·
timezone de sucursal · configuración de agenda (capacidad, slot, ventanas) ·
anti-solapamiento · idempotencia · campos de no-show · versión optimista.

### 2.4 Problemático
| Problema | Consecuencia | Recomendación |
|---|---|---|
| Sin duración/fin | No hay agenda ni solapamiento | `durationMinutes` + `endsAt` con CHECK |
| Índices sueltos | La agenda por sucursal+rango no tiene índice útil | Compuestos por patrón real |
| FKs `CASCADE` desde vehículo/taller/sucursal/cliente | Borrar una sucursal o usuario borra turnos | No cambiar a ciegas; los hijos históricos deben bloquear |
| `CareEpisode.appointmentId` `SET NULL` | El episodio pierde su origen | Evaluar `Restrict`/snapshot |
| `WorkOrder.appointmentId` `SET NULL` | La orden pierde el turno | Evaluar preservar |
| `in_progress` duplica atención | Dos ciclos de vida | Legacy sin escritura; usar `checked_in` |
| `BusinessHour` único por día | Sin mediodía ni doble turno | Unique triple `(branchId, weekday, opensAt)` |
| Sin CHECKs en horarios | Datos inválidos | CHECK en migración SQL |
| Sucursal sin timezone | Agenda corrida y DST imposible | `WorkshopBranch.timezone` |
| `branchId` sin validar tenant; `PATCH` mutable | IDOR / escape de tenant | Validación + campos inmutables + composite FK |
| Timestamps mixtos | Confusión al comparar | Columnas nuevas en `TIMESTAMPTZ` |

---

## 3. Principios

1. **Aditivo y reversible:** no renombrar ni borrar columnas; nuevas nullable → backfill →
   `NOT NULL`/constraints.
2. **Integridad en la base, reglas en la aplicación:** FKs, CHECK, únicos y rangos en
   PostgreSQL; transiciones y autorización en NestJS.
3. **Historial inmutable:** append-only, protegido con `onDelete: Restrict` hacia el padre.
4. **Sin abstracciones especulativas:** no crear tablas de recursos, holds o eventos
   genéricos hasta que el producto lo pida.
5. **Evidencia antes que optimización:** índices atados a consultas reales.
6. **Un solo reloj:** instantes UTC (`TIMESTAMPTZ`), interpretación local con IANA en la
   sucursal.
7. **No romper la historia vehicular:** el vínculo con `CareEpisode`/`WorkOrder` no se
   pierde silenciosamente.

---

## 4. Modelo entidad-relación

```mermaid
erDiagram
  WORKSHOP ||--o{ WORKSHOP_BRANCH : "tiene"
  WORKSHOP ||--o{ APPOINTMENT : "opera"
  WORKSHOP_BRANCH ||--o{ APPOINTMENT : "agenda"
  WORKSHOP_BRANCH ||--o{ BUSINESS_HOUR : "horario semanal"
  WORKSHOP_BRANCH ||--o{ BUSINESS_HOUR_EXCEPTION : "excepciones"
  WORKSHOP_BRANCH ||--o| BRANCH_SCHEDULING_SETTINGS : "configura"
  USER ||--o{ APPOINTMENT : "es cliente"
  USER ||--o{ APPOINTMENT : "crea/modifica"
  WORKSHOP_MEMBER ||--o{ APPOINTMENT : "asignado"
  WORKSHOP_MEMBER ||--o{ APPOINTMENT : "crea/modifica"
  VEHICLE ||--o{ APPOINTMENT : "atiende"
  SERVICE_TYPE ||--o{ APPOINTMENT_SERVICE : "cataloga"
  APPOINTMENT ||--o{ APPOINTMENT_SERVICE : "incluye (opcional)"
  APPOINTMENT ||--o{ APPOINTMENT_HISTORY : "registra"
  APPOINTMENT ||--o{ CARE_EPISODE : "origina (N histórico)"
  APPOINTMENT ||--o{ WORK_ORDER : "genera"
```

---

## 5. Entidades

### 5.1 `Appointment` extendida (evolución, no reemplazo)

Se extiende la tabla existente. No crear `AppointmentV2` ni duplicar el turno.

```prisma
model Appointment {
  // ...campos actuales
  durationMinutes      Int               @map("duration_minutes")
  endsAt               DateTime          @map("ends_at") @db.Timestamptz(6)
  version              Int               @default(0)
  source               AppointmentSource @default(workshop_counter)
  serviceTypeId        String?           @map("service_type_id") @db.Uuid
  createdByUserId      String?           @map("created_by_user_id") @db.Uuid
  createdByMemberId    String?           @map("created_by_member_id") @db.Uuid
  updatedByUserId      String?           @map("updated_by_user_id") @db.Uuid
  updatedByMemberId    String?           @map("updated_by_member_id") @db.Uuid
  checkedInAt          DateTime?         @map("checked_in_at") @db.Timestamptz(6)
  completedAt          DateTime?         @map("completed_at") @db.Timestamptz(6)
  noShowAt             DateTime?         @map("no_show_at") @db.Timestamptz(6)
  noShowReason         String?           @map("no_show_reason") @db.VarChar(500)
  idempotencyKey       String?           @map("idempotency_key") @db.VarChar(100)

  history              AppointmentHistory[]
  @@unique([workshopId, idempotencyKey])
  @@index([branchId, scheduledFor])
  @@index([workshopId, scheduledFor])
  @@index([workshopId, status, scheduledFor])
  @@index([assignedToMemberId, scheduledFor])
  @@index([customerId, scheduledFor(sort: Desc)])
  @@index([vehicleId, scheduledFor(sort: Desc)])
}
```

- `endsAt` se mantiene con un **trigger** `BEFORE INSERT OR UPDATE OF scheduled_for,
  duration_minutes` (`ends_at = scheduled_for + make_interval(mins => duration_minutes)`).
  No usar `timestamptz + interval` dentro de un índice: no es inmutable y la constraint falla.
- Múltiples relaciones a `User`/`WorkshopMember` requieren nombres (`@relation("...")`) y
  back-relations.
- `createdBy*/updatedBy*` siguen el patrón de `CareEpisode`.
- No se migran `createdAt`/`updatedAt` viejos; las columnas nuevas usan `TIMESTAMPTZ`.

**Semántica de `customerId`:** hoy exige `User` y el código guarda al miembro autenticado.
Recomendación provisional para MVP: resolverlo en el servidor como **propietario activo
del vehículo** (o el usuario que lo registró), **nunca** aceptar un UUID arbitrario del
body. La opción de contacto ligero (`customerId` nullable + nombre/teléfono/email) es una
decisión de identidad pendiente (H-02); si se aprueba, se migra con CHECK de al menos una
identidad y no se inventa un `User` placeholder.

### 5.2 `AppointmentHistory` (única tabla de historial)

```prisma
enum AppointmentEventType {
  created confirmed rescheduled cancelled checked_in no_show completed assigned updated override
}

enum AppointmentActorContext { workshop personal platform public_token system }

model AppointmentHistory {
  id                  String                 @id @default(uuid()) @db.Uuid
  appointmentId       String                 @map("appointment_id") @db.Uuid
  eventType           AppointmentEventType   @map("event_type")
  fromStatus          AppointmentStatus?     @map("from_status")
  toStatus            AppointmentStatus?     @map("to_status")
  previousScheduledFor DateTime?              @map("previous_scheduled_for") @db.Timestamptz(6)
  newScheduledFor     DateTime?              @map("new_scheduled_for") @db.Timestamptz(6)
  actorUserId         String?                @map("actor_user_id") @db.Uuid
  actorMemberId       String?                @map("actor_member_id") @db.Uuid
  actorContext        AppointmentActorContext @default(workshop) @map("actor_context")
  reason              String?                @db.VarChar(500)
  occurredAt          DateTime               @default(now()) @map("occurred_at") @db.Timestamptz(6)
  appointment         Appointment            @relation(fields: [appointmentId], references: [id], onDelete: Restrict)
  actorUser           User?                  @relation("AppointmentHistoryActorUser", fields: [actorUserId], references: [id], onDelete: SetNull)
  actorMember         WorkshopMember?        @relation("AppointmentHistoryActorMember", fields: [actorMemberId], references: [id], onDelete: SetNull)

  @@index([appointmentId, occurredAt(sort: Desc)])
  @@index([actorUserId])
  @@index([actorMemberId])
  @@map("appointment_history")
}
```

- Append-only: sin `updatedAt` ni endpoint de edición. Corregir = agregar otro evento.
- `onDelete: Restrict` hacia `Appointment`: con historia, el turno no se borra.
- `fromStatus` nullable solo en creación.
- Columnas tipadas en lugar de JSONB: cubren estado, reprogramación, actor y motivo.
- Se escribe en la **misma transacción** que el cambio.
- Actores con `SetNull` conservan el evento si el usuario/miembro se retira. Si la
  auditoría exige actor siempre, usar `Restrict` + soft delete y snapshot de nombre/rol.
- No reemplaza a `WorkshopAuditLog` (auditoría administrativa/seguridad).

### 5.3 `BranchSchedulingSettings` (configuración 1:1)

```prisma
model BranchSchedulingSettings {
  branchId                  String         @id @map("branch_id") @db.Uuid
  slotMinutes               Int            @default(30) @map("slot_minutes")
  capacity                  Int            @default(1)
  defaultDurationMinutes    Int            @default(60) @map("default_duration_minutes")
  bufferBeforeMinutes       Int            @default(0) @map("buffer_before_minutes")
  bufferAfterMinutes        Int            @default(0) @map("buffer_after_minutes")
  minLeadMinutes            Int            @default(0) @map("min_lead_minutes")
  maxAdvanceDays            Int            @default(90) @map("max_advance_days")
  cancellationWindowMinutes Int            @default(120) @map("cancellation_window_minutes")
  noShowGraceMinutes        Int            @default(15) @map("no_show_grace_minutes")
  maxReschedules            Int            @default(2) @map("max_reschedules")
  allowOverbooking          Boolean        @default(false) @map("allow_overbooking")
  confirmationTtlMinutes    Int?           @map("confirmation_ttl_minutes")
  updatedAt                 DateTime       @updatedAt @map("updated_at")
  branch                    WorkshopBranch @relation(fields: [branchId], references: [id], onDelete: Cascade)

  @@map("branch_scheduling_settings")
}
```

`capacity` = vehículos concurrentes, no “turnos por franja”. `allowOverbooking` queda
`false` y no se expone en MVP. CHECKs: `slot_minutes BETWEEN 5 AND 240`, `capacity >= 1`,
`default_duration_minutes > 0`, `buffer* >= 0`, `min_lead_minutes >= 0`,
`max_advance_days > 0`, `cancellation_window_minutes >= 0`, `no_show_grace_minutes >= 0`,
`max_reschedules >= 0`, `confirmation_ttl_minutes IS NULL OR confirmation_ttl_minutes > 0`.

### 5.4 `WorkshopBranch.timezone`

```prisma
timezone String @default("America/Argentina/Buenos_Aires") @db.VarChar(60)
```

IANA validada en aplicación. `BusinessHour` y `BusinessHourException.date` se interpretan
en esa zona. No usar `User.timezone` para la agenda.

### 5.5 `BusinessHour` / `BusinessHourException`

```prisma
model BusinessHour {
  // ...
  @@unique([branchId, weekday, opensAt])   // reemplaza [branchId, weekday]
}
```

```sql
ALTER TABLE business_hours
  ADD CONSTRAINT business_hours_opens_before_closes CHECK (closes_at > opens_at);

ALTER TABLE business_hour_exceptions
  ADD CONSTRAINT business_hour_exceptions_consistency CHECK (
    (is_closed = true  AND opens_at IS NULL AND closes_at IS NULL)
    OR
    (is_closed = false AND opens_at IS NOT NULL AND closes_at IS NOT NULL AND closes_at > opens_at)
  );
```

Antes de agregar CHECKs, correr consulta de detección sobre datos inválidos existentes.
Validar solapamiento entre intervalos del mismo día en el handler (un CHECK simple no lo
expresa). Una excepción por fecha en MVP.

### 5.6 `AppointmentService` (opcional, post-MVP)
Diferir en MVP: el turno reserva por `durationMinutes` total. Si se adopta: líneas con
`serviceTypeId?` XOR `customLabel`, `durationMinutes`, `sortOrder`; `Appointment.durationMinutes`
es la suma; CHECK XOR y duración positiva. No agregar precios: pertenecen a
`Estimate`/`WorkOrderItem`.

### 5.7 `WorkshopService` (post-MVP)
Catálogo por taller con duración/buffer. No en MVP: `ServiceType` global + duración default
de sucursal alcanza. Si se adopta, `@@unique([workshopId, serviceTypeId])`.

### 5.8 Asignación
MVP: solo `assignedToMemberId` (simple, una fuente de verdad). `AppointmentAssignment`
append-only se difiere hasta que el producto pida reasignación auditable.

### 5.9 Origen
Enum mínimo `AppointmentSource { workshop_counter owner_portal dealership phone api import legacy }`.
`whatsapp` se evalúa: o se agrega al enum o se registra `phone` + nota. `legacy` permite
backfill honesto.

### 5.10 Holds y reservas públicas
**Diferidos.** La reserva pública no está en MVP. Si se implementa: un solo modelo
(tabla `AppointmentHold` con `workshopId`, `branchId`, `scheduledFor`, `endsAt`,
`expiresAt`, `status`, `idempotencyKey`, `convertedAppointmentId @unique`; sin JSON de
servicios), índice parcial `WHERE status='active'`, conteo por `expiresAt > now()`,
conversión en la misma transacción. Un hold no es una solicitud: la solicitud sin slot no
consume cupo.

---

## 6. Restricciones e integridad

### 6.1 CHECKs (SQL manual; Prisma no los modela)

```sql
ALTER TABLE appointments
  ADD CONSTRAINT appointments_duration_positive CHECK (duration_minutes > 0),
  ADD CONSTRAINT appointments_ends_after_start CHECK (ends_at > scheduled_for),
  ADD CONSTRAINT appointments_mileage_non_negative
    CHECK (mileage_at_appointment IS NULL OR mileage_at_appointment >= 0);
```

### 6.2 Integridad taller ↔ sucursal ↔ miembro

Invariantes: `appointment.branch.workshopId = appointment.workshopId`;
`assignedToMember.workshopId = appointment.workshopId`; idealmente el miembro pertenece a
la sucursal (hoy no hay membresía por sucursal).

```sql
ALTER TABLE workshop_branches
  ADD CONSTRAINT workshop_branches_id_workshop_id_key UNIQUE (id, workshop_id);

ALTER TABLE appointments
  ADD CONSTRAINT appointments_branch_workshop_fkey
  FOREIGN KEY (branch_id, workshop_id)
  REFERENCES workshop_branches (id, workshop_id)
  ON DELETE CASCADE ON UPDATE CASCADE;
```

Para el miembro asignado, FK compuesta con `ON DELETE SET NULL (assigned_to_member_id)`
requiere PostgreSQL 15+; si no, validación de aplicación. Recomendación MVP: validación en
handler/repositorio + tests de IDOR, composite FK de sucursal como defensa en profundidad.

### 6.3 Índices únicos parciales

```sql
-- Un turno activo por vehículo (estados canónicos; `in_progress` es legacy y no se escribe).
CREATE UNIQUE INDEX appointments_one_active_per_vehicle
  ON appointments (vehicle_id)
  WHERE status IN ('scheduled', 'confirmed', 'checked_in');

-- Máximo un CareEpisode abierto por turno.
CREATE UNIQUE INDEX care_episodes_one_open_per_appointment
  ON care_episodes (appointment_id)
  WHERE appointment_id IS NOT NULL AND status = 'open';
```

Preflight obligatorio: pueden fallar por datos existentes. La primera es una decisión de
producto (un vehículo puede tener dos turnos en sucursales distintas el mismo día?);
revisar antes de crearla.

### 6.4 FKs históricas
Evaluar con el Tech Lead:
```sql
ALTER TABLE care_episodes DROP CONSTRAINT care_episodes_appointment_id_fkey,
  ADD CONSTRAINT care_episodes_appointment_id_fkey
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE RESTRICT ON UPDATE CASCADE;
-- ídem work_orders
```
Puede romper flujos de borrado; requiere aprobación explícita (ADR-005).

### 6.5 Unicidad
| Regla | Implementación |
|---|---|
| Idempotencia de creación | `@@unique([workshopId, idempotencyKey])` |
| Horario semanal | `@@unique([branchId, weekday, opensAt])` (no evita solapamiento) |
| Excepción | `@@unique([branchId, date])` MVP |
| Configuración | `branchId` PK |
| Episodio abierto | Índice parcial |
| Turno activo por vehículo | Índice parcial (si se aprueba) |

---

## 7. Prevención de doble reserva

| Mecanismo | ¿Evita solapamiento parcial? | ¿Concurrencia? | Veredicto |
|---|---|---|---|
| Unique parcial `(branch, scheduledFor)` | No | Solo inicio idéntico | Insuficiente |
| Lock transaccional + conteo | Solo si todos los escritores lo usan | Sí | **Primario MVP** |
| `SERIALIZABLE` + retry | Sí | Sí, con abortos | Fallback |
| `EXCLUDE USING gist` | Sí | Sí | Futuro si hay recurso exclusivo |

**Recomendación:** advisory lock por `(branchId, fecha local)` + revalidación de capacidad en la
transacción (ver `05-AVAILABILITY-ENGINE.md §5`). La exclusion constraint se difiere.
Si se adopta en el futuro:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_overlap_member
  EXCLUDE USING gist (
    assigned_to_member_id WITH =,
    tstzrange(scheduled_for, ends_at, '[)') WITH &&
  )
  WHERE (assigned_to_member_id IS NOT NULL
    AND status IN ('scheduled','confirmed','checked_in'));
```

- `'[)'`: un turno que termina 10:00 y otro que empieza 10:00 no se solapan.
- Predicado **positivo** de estados activos, nunca `NOT IN (...)`.
- `ends_at` debe incluir buffers si se decide bloquearlos (precomputar `blockedFrom/blockedUntil`).
- Verificar opclass GiST para `uuid`; si no existe, `(assigned_to_member_id)::text` o surrogate.
- Prisma no modela `EXCLUDE`: migración SQL manual (`migrate dev --create-only`), comentario en
  schema, test de integración que espere `23P01`, nunca `db push`.

---

## 8. Concurrencia y consistencia

- Transacciones interactivas de Prisma para reserva/reprogramación/cancelación/check-in.
- Advisory lock por sucursal-día (todos los días del intervalo, ordenados).
- `updateMany` condicional por estado + `version`; nunca `findUnique` + `update` suelto.
- Reintento acotado ante `40001`/`40P01`; `lock_timeout` de 3 s.
- Idempotencia con unique por taller.
- `SELECT ... FOR UPDATE` del turno en reprogramación.
- Holds no cubiertos por constraints de `appointments` (si se implementan): mismo lock.
- `now()` siempre del servidor.

---

## 9. Estrategia de migración

Fases aditivas, sin `migrate reset`:

1. **Fase 0 (preflight, solo lectura):** detectar turnos existentes con `scheduled_for`
   nulo/duplicado, solapamientos por vehículo, `business_hours` inválidos, excepciones
   ambiguas, configuración de timezone, y contar turnos por estado.
2. **Fase 1 (columnas nullable):** `durationMinutes?`, `endsAt?`, `version default 0`,
   `source default legacy`, actores, `checkedInAt/completedAt/noShowAt`, `noShowReason`,
   `idempotencyKey`, `serviceTypeId?`, `WorkshopBranch.timezone default`, tabla
   `branch_scheduling_settings`, tabla `appointment_history`.
3. **Fase 2 (backfill explícito y reversible):** duración legacy (marcada como supuesto,
   no 60 inventado sin aviso), `endsAt = scheduledFor + duración`, `source = legacy`.
   No cambiar estados masivamente sin decisión humana.
4. **Fase 3 (constraints):** `SET NOT NULL`, CHECKs, trigger de `endsAt`, índices
   compuestos, unique de idempotencia, composite FK, índices parciales (con preflight).
5. **Fase 4 (código):** nuevo módulo `scheduling/` que delega; doble camino durante la
   transición.
6. **Fase 5 (limpieza):** retirar índices viejos solo con evidencia (`EXPLAIN`), no en la
   misma migración.

**Rollback:** las columnas nuevas nullable y las tablas nuevas se pueden dejar sin uso; no
borrar datos. Cada migración debe ser reversible o no destructiva.

**Enums:** `ALTER TYPE ... ADD VALUE` (`checked_in`) en migración separada si el runner
envuelve en transacción. No quitar valores existentes.

**Prisma y SQL manual:** documentar en `schema.prisma` cada constraint que Prisma no
modela; un `migrate diff` posterior no debe aceptar la eliminación de esos objetos.

---

## 10. Índices

| Índice | Consulta que sirve |
|---|---|
| `(branch_id, scheduled_for)` | Agenda de sucursal en rango |
| `(workshop_id, scheduled_for)` | Consolidada multi-sucursal |
| `(workshop_id, status, scheduled_for)` | Bandeja por estado |
| `(assigned_to_member_id, scheduled_for)` | Filtro/lane por empleado |
| `(customer_id, scheduled_for DESC)` | Turnos del cliente |
| `(vehicle_id, scheduled_for DESC)` | Historial del vehículo |
| `(workshop_id, idempotency_key)` único | Idempotencia |
| GIST de exclusión | Solo si se adopta |

No borrar índices existentes “porque un compuesto los cubre” sin medir. No indexar `status`
solo, `source`, `created_by_*` ni cada FK nueva sin consulta que lo justifique.

---

## 11. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Turnos históricos solapados | La exclusion futura no se puede crear | Preflight y resolución con negocio |
| Backfill de duración inventado | Datos falsos | Marcar legacy; decisión humana |
| `customerId` incorrecto | PII/historial del cliente equivocado | Corregir semántica antes de notificar |
| Enum cambiado con índices parciales | Constraints rotas | Documentar cada predicado; test por estado |
| `ends_at` desincronizado | Solapamientos mal detectados | Trigger + CHECK |
| Extensión `btree_gist` no disponible | Migración falla | Verificar DB y shadow DB antes |
| Timezone mal migrada | Slots corridos | Validar IANA; tests DST |
| Borrado en cascada de turnos con historia | Pérdida de trazabilidad | FKs `Restrict` de hijos + preflight |

---

## 12. Decisiones abiertas para el humano

1. Enum canónico y backfill de `scheduled` (H-01).
2. Identidad del cliente: `User` obligatorio vs contacto ligero (H-02).
3. Capacidad: N por sucursal y configuración (H-03).
4. Duración: default por sucursal + override (H-04).
5. Servicios del turno: `serviceTypeId` simple vs líneas (H-05/H-08).
6. Timezone: sucursal, editable por owner (H-10).
7. Multi-intervalo de `BusinessHour` (H-07).
8. Exclusion constraint: solo si se decide recurso exclusivo.
9. Turnos pendientes: ¿ocupan cupo? ¿con expiración?
10. Cardinalidad Turno–Atención: N histórico, 1 abierto (recomendado).
11. Política de borrado del turno con historia.
