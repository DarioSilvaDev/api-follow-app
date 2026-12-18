# 09 — Diseño integral del sistema de turnos

> **Rol:** agente coordinador · **Fecha:** 2026-12-12 · **Estado:** síntesis para revisión
> y aprobación humana. **No implementado.**
> **Documentos fuente:** `01-PRODUCT-MODEL`, `02-DOMAIN-DESIGN`, `03-DATABASE-DESIGN`,
> `04-FRONTEND-UX-DESIGN`, `05-AVAILABILITY-ENGINE`, `06-NOTIFICATIONS-DESIGN`,
> `07-DECISION-LOG`, `08-IMPLEMENTATION-ROADMAP`.

---

## 1. Qué es este sistema

No es un calendario de eventos. Es la capa que conecta la **demanda** del cliente con la
**capacidad** del taller y con la **historia** del vehículo:

```text
        RESERVA              ORGANIZACIÓN             RECEPCIÓN              TRABAJO                 HISTORIAL
   ┌──────────────┐      ┌──────────────────┐     ┌───────────────┐     ┌──────────────┐      ┌──────────────────┐
   │ cliente pide │ ───> │ taller confirma  │ ──> │ vehículo llega│ ──> │ diagnóstico, │ ───> │ atención cerrada │
   │ o taller crea│      │ agenda y dispone│     │ check-in      │     │ trabajos,    │      │ visible en la    │
   └──────────────┘      └──────────────────┘     └───────────────┘     │ evidencias   │      │ historia del     │
                              │                        │                └──────────────┘      │ vehículo         │
                              │                        │                       │              └──────────────────┘
                              ▼                        ▼                       ▼
                        Appointment              Appointment             CareEpisode
                        (reserva)                → checked_in            (atención)
```

**Tres dominios coordinados, responsabilidades separadas:**

| Dominio | Entidad | Responsable de |
|---|---|---|
| **Turnos** | `Appointment` | Reserva, agenda, disponibilidad, estados de la cita, historial de cambios |
| **Atenciones** | `CareEpisode` | Inicio real, check-in, diagnóstico, evidencias, verificación y cierre |
| **Historial vehicular** | Timeline / `CareEpisode` + `ServiceRecord` | Preservar la historia consultable del vehículo |

**Regla fundamental:** un turno es una promesa; una atención es un hecho. La promesa puede
no cumplirse (cancelación, no-show) y el hecho puede existir sin promesa (walk-in). Nunca se
derivan estados de uno a otro de forma silenciosa.

---

## 2. Cómo funcionan los subsistemas

### 2.1 Turnos (`scheduling/`)
- Agregado `Appointment`.
- Estados: `scheduled` (pendiente) → `confirmed` → `checked_in` → `completed`;
  `cancelled`/`no_show` terminales; `in_progress` legacy.
- Transiciones como comandos explícitos, cada una con precondiciones, actor, permiso,
  evento e historial.
- Turno creado por el taller nace `confirmed`; el público (futuro) nace `scheduled`.

### 2.2 Disponibilidad y capacidad
- Se calcula con horario de sucursal (multi-intervalo), excepciones, duración y capacidad N.
- Estados de slot: `available`, `full`, `past`, `closed`, `outside_hours`, `blocked`.
- La consulta es una **estimación**; la reserva **revalida** dentro de una transacción con
  advisory lock por `(sucursal, fecha local)`, conteo de concurrencia máxima y versión
  optimista.
- Sin recursos físicos en MVP: capacidad general por sucursal.

### 2.3 Atenciones (`care-episodes/`)
- El check-in crea el `CareEpisode` y, si viene de un turno, lo vincula y marca el turno
  `checked_in` en la misma transacción.
- Máximo un episodio abierto por turno (índice único parcial).
- Cerrar la atención proyecta el turno a `completed` o deja una tarea de reconciliación.
- Cancelar el turno **no** cancela la atención (D-023), salvo decisión administrativa
  explicitada con override.

### 2.4 Historial vehicular
- Se construye con atenciones y servicios efectivamente realizados, **no** con turnos.
- Un turno sin atención no aparece como servicio.
- Los vínculos históricos (`CareEpisode`, `WorkOrder`, `ServiceRecord`) no se borran en
  cascada; el turno con historia tampoco.

### 2.5 Notificaciones
- Eventos de dominio después del commit: confirmación, reprogramación, cancelación.
- Email en MVP vía infraestructura existente, best-effort, con registro y fallback manual.
- Recordatorios automáticos y WhatsApp: post-MVP (requieren scheduler/terceros).

### 2.6 Autorización y multi-tenancy
- `JwtAuthGuard` + `ContextGuard`; `WorkshopOnlyGuard` + `PermissionsGuard` en writes.
- `workshopId` siempre del contexto, nunca del body.
- `branchId` y `assignedToMemberId` validados contra el taller.
- La sucursal es contexto operativo, no límite de seguridad en MVP (workshop-wide).
- Permisos MVP: los 5 existentes + `appointment.override`; check-in con `care-episode.create`.

---

## 3. El recorrido de punta a punta

1. **Recepción busca el vehículo** por placa. Si existe, aparecen vehículo y cliente; si no,
   se ofrece atención directa (walk-in), no un alta simulada.
2. **Elige sucursal, motivo/servicio, fecha y slot.** El motor muestra disponibilidad por
   sucursal, con timezone, feriados y capacidad.
3. **Crea el turno.** Recepción: `confirmed`. El sistema revalida bajo lock, guarda duración
   y fin, escribe historial y emite evento.
4. **La agenda del día** muestra el turno con estado, cliente, vehículo, asignado y acción
   primaria. La vista consolidada del owner solo agrega contadores por sucursal.
5. **Llega el vehículo.** Recepción hace check-in: odómetro, motivo real y atención. El
   `CareEpisode` nace `open`; el turno pasa a `checked_in` en la misma transacción.
6. **El equipo trabaja** en la atención: diagnóstico, trabajos, repuestos, evidencias,
   kilometraje. El turno no duplica nada de eso.
7. **Se cierra la atención.** El turno se proyecta a `completed` (o queda para
   reconciliación). El vehículo recibe la historia.
8. **Si no llega:** no-show con tolerancia; si llega tarde después: walk-in. **Si cancela:**
   motivo e historial; el turno no se reabre. **Si reprograma:** mismo ID, antes/después.
9. **El cliente recibe email** de confirmación/cancelación/reprogramación si tiene email;
   si falla, el detalle lo muestra y la recepción puede llamar.

---

## 4. Reglas fundamentales (invariantes)

1. **Turno ≠ Atención.** No se fusionan ni se derivan estados silenciosamente.
2. **Un turno activo no excede la capacidad de la sucursal** en su intervalo.
3. **La reserva se revalida en transacción**; la disponibilidad consultada no es una promesa.
4. **`workshopId` sale del contexto**, nunca del body. Sucursal y miembro deben pertenecer al taller.
5. **El intervalo es semiabierto** `[inicio, fin)`: uno que termina 10:00 y otro que empieza 10:00 no se solapan.
6. **Instantes en UTC**, hora de pared y fecha calendario en la zona IANA de la sucursal.
7. **El turno nunca se borra si tiene historia.** Las transiciones se registran, no se pisan.
8. **Una atención abierta como máximo por turno**; N históricas permitidas.
9. **El check-in es el único punto de unión** entre turno y atención.
10. **Cancelar el turno no destruye la atención** ya iniciada (D-023).
11. **La capacidad del turno es de reserva**, no de ocupación física del taller: el vehículo puede quedarse días sin bloquear agenda futura.
12. **Sin recursos físicos, holds ni reserva pública en MVP.** Complejidad solo cuando el producto la pida.
13. **La UI no promete lo que el backend no soporta**; tampoco es autoridad de permisos.
14. **Eventos después del commit**, best-effort; no son fuente de verdad.

---

## 5. Multi-sucursal y zonas horarias

- Cada sucursal tiene su agenda, horarios, excepciones, capacidad, duración default y zona
  horaria.
- El turno pertenece a **una** sucursal; no se mueve editando `branchId`: se cancela en
  origen y se crea en destino (MVP).
- El owner ve la consolidada de lectura; las acciones se ejecutan en la sucursal del turno.
- Un taller puede tener sucursales en husos distintos: nada asume Argentina; el default es
  `America/Argentina/Buenos_Aires` y es editable.
- DST: se descartan horas inexistentes y se desambiguan las repetidas, con tests.

---

## 6. Trazabilidad y propiedad de los datos

| Dato | Dueño |
|---|---|
| Vehículo, taller, sucursal | Referencia compartida |
| Cliente/contacto del turno | Turno (semántica a decidir, H-02) |
| Fecha/hora reservada | Turno (`checkedInAt` es de la atención) |
| Motivo de la reserva | Turno; precarga editable de la queja del cliente |
| Odómetro estimado | Turno; `mileageIn/Out` autoritativo en atención |
| Empleado asignado | Turno |
| Servicios realizados | Atención |
| Estado de la atención | Atención |
| Estado de la cita | Turno |
| Historia vehicular | Atención + servicios + historial |

Cada cambio de turno escribe `AppointmentHistory` con actor, contexto, motivo y
antes/después de horario. Los datos mutables no se copian entre dominios.

---

## 7. Frontera del MVP

**Entra:** agenda por sucursal, capacidad simple, duración, timezone, multi-intervalo,
historial, ciclo canónico, check-in vinculado, walk-in, no-show/cancelación/reprogramación,
email transaccional, vistas Día/Listado/Detalle/Wizard, configuración mínima.

**No entra:** recursos/boxes, catálogo por taller, líneas de servicio, reserva pública y
holds, recordatorios automáticos, WhatsApp, agenda por mecánico con disponibilidad propia,
métricas dashboard, lista de espera, pagos, concesionarias.

**Fundamento del corte:** todo lo excluido exige un subsistema nuevo (scheduler, identidad
pública, recursos, integraciones externas) sin un usuario real que lo valide. El MVP resuelve
el journey completo del taller y deja la arquitectura preparada para crecer.

---

## 8. Respuestas directas a las 15 preguntas

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | ¿Cómo funciona el sistema de turnos? | El taller crea o recibe una reserva en una sucursal; el motor calcula disponibilidad por horario, excepciones, duración y capacidad; la reserva se valida en transacción; la agenda la muestra; el check-in la convierte en atención; el cierre alimenta el historial del vehículo. |
| 2 | ¿Quién puede crear un turno? | En MVP, staff del taller con `appointment.create` (owner y recepción/employee). El mecánico solo lee. El propietario, post-MVP, vía solicitud pública. |
| 3 | ¿Cómo puede un cliente solicitar una reserva? | Hoy llamando o escribiendo al taller, que la carga. Post-MVP: solicitud pública sin slot (primera iteración) y luego reserva con hold cuando exista identidad y capacidad publicada. |
| 4 | ¿Cómo se administra la agenda? | Vista Día por sucursal (principal) + Listado + Detalle; consolidada de lectura para owner; acciones según estado y permiso. |
| 5 | ¿Cómo se configura la disponibilidad? | Horario semanal por sucursal (multi-intervalo), excepciones/feriados, timezone, capacidad, duración default, tolerancia y ventanas. La sucursal es la unidad; no todas comparten agenda. |
| 6 | ¿Cómo se gestionan múltiples sucursales? | Cada turno pertenece a una sucursal con su agenda. El owner ve consolidado; crear exige sucursal concreta; mover en MVP = cancelar+crear. |
| 7 | ¿Cómo se asignan empleados? | `assignedToMemberId` opcional, validado contra el taller. Informativo en MVP, con advertencia de solapamiento; exclusión dura solo si se decide que el empleado es recurso. |
| 8 | ¿Cómo se evitan conflictos de horarios? | Advisory lock por sucursal-día + revalidación de capacidad/concurrencia en la transacción, versión optimista e idempotencia. La base y el backend son la autoridad, no el frontend. |
| 9 | ¿Cómo se gestionan cancelaciones y reprogramaciones? | Comandos explícitos con motivo, actor e historial; reprogramar conserva el mismo ID y registra antes/después; cancelar libera cupo; post check-in requiere override y no cancela la atención (D-023). |
| 10 | ¿Cómo se notifican los cambios? | Eventos de dominio después del commit → email transaccional en MVP (confirmación, reprogramación, cancelación) con registro y fallback manual. Recordatorios/WhatsApp, después. |
| 11 | ¿Cómo se convierte un turno en una atención? | Check-in unificado con `appointmentId`: crea/vincula `CareEpisode` y marca el turno `checked_in` en la misma transacción; máximo un episodio abierto por turno. |
| 12 | ¿Cómo se integra con el historial vehicular? | La atención (no el turno) es la unidad de historia; el cierre alimenta la timeline y conserva el vínculo al turno. Un turno sin atención no aparece como servicio. |
| 13 | ¿Qué funcionalidades forman parte del MVP? | Agenda por sucursal, ciclo canónico, duración/capacidad, timezone, multi-intervalo, historial, check-in vinculado, walk-in, no-show/cancelación/reprogramación, email transaccional, UI Día/Listado/Detalle/Wizard. |
| 14 | ¿Qué queda para etapas posteriores? | Reserva pública y holds, catálogo por taller, líneas de servicio, recordatorios, WhatsApp, agenda por mecánico, recursos/boxes, métricas, lista de espera, pagos, concesionarias. |
| 15 | ¿Cómo se relaciona con planes y suscripciones? | El dominio no se acopla a planes: los límites (sucursales, usuarios, reserva pública, notificaciones) se consultan como **entitlements** en el caso de uso, separados de permisos y autorización. No se implementan restricciones comerciales en esta etapa. |

---

## 9. Qué falta para aprobar el diseño

1. Resolver las decisiones **H-01 a H-11** de `07-DECISION-LOG.md` (o diferirlas explícitamente).
2. Validar el ciclo canónico con frontend y producto.
3. Confirmar capacidad/duración y su configuración visible.
4. Definir identidad del cliente (H-02) antes de notificaciones e historial.
5. Aprobar el plan de migración aditiva y el preflight de datos.
6. Recién entonces, ejecutar `08-IMPLEMENTATION-ROADMAP.md` fase por fase.

> **Este diseño no modifica código, schema, migraciones, endpoints ni interfaces.**
> La aprobación humana es el paso siguiente.
