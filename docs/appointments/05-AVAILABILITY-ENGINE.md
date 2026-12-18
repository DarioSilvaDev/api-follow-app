# 05 — Motor de disponibilidad

> **Roles:** TL Backend + Database · **Fecha:** 2026-12-12 · **Estado:** propuesta consolidada
> **Depende de:** `02-DOMAIN-DESIGN.md`, `03-DATABASE-DESIGN.md`
> **Fuentes auditadas:** `prisma/schema.prisma` (`BusinessHour`, `BusinessHourException`,
> `WorkshopBranch`, `Appointment`, `ServiceType`, `WorkshopMember`),
> `src/modules/workshops/commands/set-business-hours/`,
> `src/modules/dashboard/utils/timezone.ts`, `DECISION-REGISTER.md` (D-024, D-057).
> **Borrador de trabajo:** `drafts/05-availability-engine.draft.md`.

---

## 1. Objetivo y principio rector

Definir cómo se calcula, se ofrece y se reserva una franja horaria para un turno de taller,
de forma consistente ante concurrencia, cambios de horario, feriados, reprogramaciones y
zonas horarias.

**Entradas:** sucursal, rango, servicio o duración, empleado opcional, turno a excluir.
**Salida:** slots con inicio/fin UTC, timezone de sucursal, estado del día y capacidad
restante.

> **Regla de oro:** la disponibilidad consultada es una **estimación**. La reserva
> **siempre** revalida dentro de una transacción. Nunca se reserva porque el endpoint de
> disponibilidad dijo que sí.

---

## 2. Modelo de disponibilidad

### 2.1 Fuentes de datos

| Concepto | Modelo | Estado |
|---|---|---|
| Horario semanal | `BusinessHour[branchId, weekday, opensAt, closesAt]` | Existe; hoy único por día → se propone permitir múltiples intervalos |
| Excepción/feriado | `BusinessHourException[branchId, date, isClosed, opensAt?, closesAt?, reason]` | Existe; único por fecha |
| Timezone | `WorkshopBranch.timezone` (IANA) | **Nuevo** |
| Configuración de agenda | `BranchSchedulingSettings` 1:1 sucursal | **Nuevo** |
| Duración | `Appointment.durationMinutes` snapshot + default de sucursal | **Nuevo** |
| Turnos activos | `Appointment[scheduledFor, endsAt)` | Existe; falta `endsAt` |
| Bloqueos parciales | `ScheduleBlock` | Post-MVP (decisión) |

### 2.2 `BranchSchedulingSettings` (conceptual)

`slotMinutes` (default 30) · `capacity` (default 1) · `defaultDurationMinutes` (default 60) ·
`bufferBeforeMinutes` / `bufferAfterMinutes` (default 0) · `minLeadMinutes` ·
`maxAdvanceDays` · `cancellationWindowMinutes` · `noShowGraceMinutes` ·
`maxReschedules` · `allowOverbooking` (default false; no se usa en MVP).

### 2.3 Horario base
`BusinessHour` es hora local de pared (`Time`) para un `weekday`. Para permitir horario
partido (08–13 / 15–19) se reemplaza `@@unique([branchId, weekday])` por
`@@unique([branchId, weekday, opensAt])` y se valida en el handler que los intervalos del
mismo día no se solapen. `opensAt < closesAt`: no se admiten horarios que cruzan
medianoche en MVP (se modelarían como dos intervalos).

### 2.4 Excepciones
- `isClosed = true` → la sucursal no atiende ese día (feriado/cierre).
- `isClosed = false` con horas → reemplaza el horario semanal.
- `isClosed = false` sin horas → inválido (CHECK).
- `date` es fecha local; se interpreta en el timezone de la sucursal.
- Una fila por fecha en MVP; feriados recurrentes, futuro.

### 2.5 Duración
- `Appointment.durationMinutes` es la fuente autoritativa del bloqueo.
- Default: `BranchSchedulingSettings.defaultDurationMinutes`; override manual acotado.
- Si se adopta un servicio: `serviceTypeId?` + snapshot de duración en el turno.
- Un cambio de catálogo **nunca** modifica turnos ya reservados.
- `endsAt = scheduledFor + duración`; `occupiesUntil = endsAt + buffer` si se habilitan buffers.

### 2.6 Capacidad
`capacity` = vehículos que la sucursal puede atender simultáneamente en cualquier instante.
- Se cuenta por **intervalo efectivo** `[inicio − bufferBefore, fin + bufferAfter)`.
- No es “un turno por franja”: con duraciones variables se cuenta concurrencia máxima.
- Un vehículo que queda días en el taller no bloquea agenda futura: su intervalo de turno termina en `endsAt`. La ocupación física de boxes es ejecución (`WorkOrder`), fuera del motor MVP.
- Sin recursos (boxes/elevadores) en MVP: se asignan al recibir el vehículo.

### 2.7 Estados que ocupan capacidad

| Estado | ¿Ocupa? | Nota |
|---|---|---|
| `scheduled` | Sí (conservador) | En MVP solo legacy; post-MVP requiere expiración |
| `confirmed` | Sí | |
| `checked_in` | Sí hasta `endsAt` | Después, la estadía la maneja la atención |
| `in_progress` (legacy) | Sí si existiera | No se escribe |
| `completed` | No | |
| `cancelled` | No | |
| `no_show` | No | |

---

## 3. Algoritmo de slots

### 3.1 Pasos

```text
1. Autorizar: branch pertenece al workshop del contexto y está activa.
2. Resolver timezone de la sucursal.
3. Validar rango: from <= to, rango <= maxAdvanceDays, to >= hoy local.
4. Resolver duración total:
     durationMinutes (servicio o default) + buffers.
5. Prefetch único del rango (no por slot):
     BusinessHour por weekday, BusinessHourException por date,
     Appointment activos con [scheduledFor, occupiesUntil),
     BranchSchedulingSettings.
6. Para cada fecha local:
   a. Resolver intervalos del día:
        excepción cerrada → ninguno
        excepción con override → [opensAt, closesAt]
        si no → todos los BusinessHour del weekday
   b. Para cada intervalo libre:
        startLocal = inicio alineado a slotMinutes
        mientras startLocal + duración <= fin:
            start = toInstant(startLocal, timezone)
            end = start + duración (minutos absolutos)
            si start < now + minLead → continuar
            concurrencia = maxConcurrent(ocupaciones, start, end)
            si concurrencia >= capacity → marcar "full" y continuar
            emitir slot { start, end, status, remainingCapacity }
            startLocal += slotMinutes
7. Ordenar, limitar y devolver timezone + estado por día.
```

### 3.2 Concurrencia máxima (sweep line)

Contar turnos que se solapan con el slot no alcanza: dos turnos pueden tocar el slot en
momentos distintos sin ser simultáneos. Se calcula el máximo solapamiento simultáneo:

```text
eventos = []
para cada ocupación o que se solape con [start, end):
    s = max(o.effectiveStart, start); e = min(o.effectiveEnd, end)
    si s < e: eventos.push((s,+1)), ((e,-1))
ordenar por tiempo (fin antes que inicio en empate)
max = actual = 0
para cada evento: actual += delta; max = max(max, actual)
remainingCapacity = capacity - max
```

### 3.3 Respuesta (staff)

```json
{
  "timezone": "America/Argentina/Buenos_Aires",
  "granularityMinutes": 30,
  "days": [{ "date": "2026-12-15", "status": "open|closed|full|past", "reason": "feriado", "nextOpen": "..." }],
  "slots": [
    { "start": "2026-12-15T12:00:00.000Z", "end": "2026-12-15T13:00:00.000Z",
      "status": "available|full|past|closed|outside_hours|blocked",
      "remainingCapacity": 1, "availableMemberIds": [] }
  ]
}
```

El público (post-MVP) recibe solo slots `available`, sin capacidad exacta ni datos
operativos.

### 3.4 Performance
Rango máximo 31–60 días; slots por día acotados; ocupaciones por día decenas. Costo
`O(días × slots × ocupaciones del día)`: aceptable. No agregar Redis/caché sin medición.
Índices: `(branchId, scheduledFor)`, `(branchId, status, scheduledFor)`,
`(workshopId, scheduledFor)`, `(assignedToMemberId, scheduledFor)`.

---

## 4. Capacidad general vs. recursos

### D-AV-01 · Capacidad general por sucursal + empleado informativo

| Modelo | Pros | Contras |
|---|---|---|
| A. Capacidad N por sucursal | Simple, sin CRUD de recursos, suficiente para MVP | No distingue box ni tipo de servicio |
| B. Recursos físicos (boxes/elevadores) | Realista para talleres grandes | Modelo, asignación, mantenimiento y disponibilidad: mucha complejidad |
| C. Empleados como recurso | Refleja mano de obra | Requiere horarios por empleado, especialidades y ausencias (no existen) |
| D. Híbrido A + asignación informativa | Equilibrio | No reserva box |

**Recomendación MVP: A + D.** Capacidad N por sucursal; `assignedToMemberId` opcional con
advertencia de solapamiento (no bloqueo). Sin boxes hasta tener datos y un caso de uso
concreto. Si el producto vende “reservá el elevador”, se migra a B.

---

## 5. Concurrencia: estrategia

### 5.1 Alternativas

| Estrategia | Pros | Contras | Veredicto |
|---|---|---|---|
| Advisory lock por `(sucursal, fecha)` + conteo en tx | Simple; soporta capacidad N, duraciones, buffers; sin extensiones | Cooperativo; serializa por sucursal-día; requiere timeout y orden de locks | **Primario MVP** |
| Exclusion constraint `tstzrange` + `btree_gist` | Invariante en la base; inmune a carreras; ideal para recurso exclusivo | No expresa capacidad N; SQL manual; `23P01`; no cubre holds | Complemento solo si se decide recurso exclusivo |
| `SERIALIZABLE` + retry | Correcto sin locks explícitos | Abortos y reintentos; más difícil de depurar | Fallback |
| Tabla de ocupación por slot | Unique simple y atómico | Se fragmenta con duraciones variables y buffers | Fase 2 si se modelan recursos |
| Unique parcial por inicio exacto | Trivial | **No evita solapamientos parciales** | Descartado como control |

### 5.2 Recomendación

```text
BEGIN
  SET LOCAL lock_timeout = '3s';
  SELECT pg_advisory_xact_lock(key1, key2)  -- por cada día afectado, ordenados
  -- releer settings y capacidad
  -- contar concurrencia máxima (turnos activos, excluyendo self)
  -- validar horario/excepciones
  -- INSERT/UPDATE Appointment + AppointmentHistory
COMMIT
```

- `key1` = hash estable de `branchId`; `key2` = fecha local `YYYYMMDD`.
- Colisiones de hash solo serializan de más; no generan incorrectitud.
- Bloquear todos los días que toque el intervalo, en orden ascendente.
- Reprogramación: `SELECT ... FOR UPDATE` del turno, luego locks de días viejo/nuevo ordenados.
- Timeout → 409 `APPOINTMENT_SLOT_UNAVAILABLE` (o 503 con `Retry-After`; definir contrato).
- Todos los escritores deben pasar por el mismo servicio de reserva.

**Exclusion constraint:** se difiere. Si más adelante la asignación de empleado se vuelve
recurso exclusivo, se agrega por `assignedToMemberId` con predicado positivo de estados
activos y rango precomputado (`blockedFrom`, `blockedUntil`). Nunca sobre una expresión
`timestamptz ± interval` (no es inmutable y la constraint falla).

### 5.3 Idempotencia
MVP: unique `(workshopId, idempotencyKey)` en `Appointment` para creación. Misma clave +
mismo payload → mismo resultado; distinto payload → 409. Post-MVP: tabla
`AppointmentRequestKey (workshopId, operation, key, requestHash, appointmentId?)` si se
extiende a reprogramación/holds.

### 5.4 Holds
**Post-MVP.** La reserva pública no está en MVP y el panel interno no los necesita. Si se
implementan: tabla propia, TTL 10–15 min, cuentan capacidad mientras `expiresAt > now()`,
conversión en la misma transacción y lock que los turnos. Un hold no es una “solicitud”:
la solicitud sin slot no consume cupo.

### 5.5 Transiciones
`updateMany({ where: { id, status: expected, version }, data: { status: next, version: { increment: 1 } } })`.
Si `count === 0`: releer; si ya está en destino, idempotente o 409 según la transición; si
está en otro estado, 409 `APPOINTMENT_INVALID_TRANSITION`.

---

## 6. Zona horaria

### D-AV-02 · `WorkshopBranch.timezone` IANA

| Opción | Veredicto |
|---|---|
| `WorkshopBranch.timezone` (default `America/Argentina/Buenos_Aires`) | **Recomendada** |
| `Workshop.timezone` heredada | Alternativa si se simplifica la administración |
| `User.timezone` del que consulta | **Incorrecta**: dos usuarios verían slots distintos |

**Reglas:**
1. Nunca usar el timezone del servidor para interpretar horarios.
2. Instantes (`scheduledFor`, `endsAt`) en `timestamptz` UTC; hora de pared (`BusinessHour`) y fecha calendario (`BusinessHourException.date`) se interpretan en la zona de la sucursal.
3. Duración en minutos absolutos: `end = start + duration` aunque cruce un cambio de hora.
4. Comparar el fin contra el cierre convertido a instante.
5. **Spring forward** (hora inexistente): descartar candidatos en el hueco.
6. **Fall back** (hora ambigua): documentar desambiguación (inicio: primera ocurrencia; cierre: última) y testear.
7. Validar IANA al escribir; no aceptar strings libres.
8. API: escrituras ISO-8601 con offset o UTC; rechazar fecha local sin offset. Lecturas: UTC + timezone de sucursal. Filtros `from/to`: documentar si son fecha local o instante.

**Implementación:** no hacer hand-roll. Reutilizar/extraer un helper probado (`Intl`), o
evaluar Luxon/Temporal según la versión de Node y la política de dependencias.

---

## 7. Reprogramación, cancelación y bloqueos

**Reprogramación:** lock de fila; validar estado; locks de días; revalidar excluyendo
self; actualizar `scheduledFor`, `endsAt`, duración si cambian servicios; historial con
antes/después y motivo.

**Cancelación:** no necesita lock de disponibilidad (libera capacidad); sí lock de
fila/transición condicional. Registrar actor, motivo y `lateCancellation` derivado.
Idempotente si ya está cancelado; 409 si terminal salvo override.

**Bloqueos (post-MVP si no se aprueban):** al crear un bloqueo, lock de días, buscar
turnos solapados; default 409 con lista; `force` + `appointment.override` + motivo crea el
bloqueo y devuelve la lista para resolver manualmente. **Nunca** cancelar turnos
automáticamente. Quitar un bloqueo no reserva nada.

---

## 8. Casos borde

| Caso | Comportamiento |
|---|---|
| Cambio de horario con turnos ya reservados | Validar conflictos; 409 con lista o `force` por owner + motivo + auditoría. Nunca borrar turnos |
| Excepción de cierre con turnos | Igual: conflicto explícito |
| Sucursal desactivada con turnos futuros | Bloquear nuevas reservas; proceso de reubicación/cancelación manual |
| Baja de capacidad por debajo de lo reservado | Permitir con advertencia; no tocar turnos existentes |
| Cambio de duración de servicio | Turnos existentes conservan snapshot |
| Cambio de timezone de sucursal | Los instantes no cambian; cambia la interpretación local. Confirmación de owner + reporte de conflictos |
| DST spring/fall | Descartar inexistentes; desambiguar documentado |
| Turno cruza medianoche | Rechazar en MVP |
| Fin exactamente en cierre | Válido `[open, close)` |
| Inicio exactamente en cierre | Inválido |
| Hold vencido durante la reserva | `now()` fijo en la tx; no cuenta y no se convierte |
| Dos recepcionistas, misma franja | Lock + conteo: uno gana, otro 409 |
| Dos check-in del mismo turno | Unique parcial de episodio abierto + transición condicional |
| Cancelar y reprogramar a la vez | Lock de fila + transición condicional |
| Reprogramar al mismo horario | Excluir self; no-op idempotente |
| No-show y cliente llega tarde | Walk-in: crear atención sin reabrir turno (D-057) |
| Empleado dado de baja con turnos | Listar para reasignar; no desasignar silenciosamente |
| Clock skew | Todo `now()` en servidor |
| Reintento de red | Idempotency key |
| Lock timeout | 409/503 con reintento; nunca doble escritura |

---

## 9. Observabilidad

Logs estructurados con `branchId`, rango, duración del cálculo y cantidad de slots (sin
PII). Métricas: `availability_ms`, `slots_returned`, `booking_conflicts`, `lock_timeouts`,
`reschedule_count`. Sin cache/colas en MVP.

---

## 10. Plan de pruebas

**Unitarias (algoritmo):** horario simple y múltiple; sin horario; excepción cerrada/override;
buffer; capacidad 1 y N; concurrencia no simultánea (sweep); duración que no entra antes del
cierre; granularidad; rango inválido; sucursal inactiva; timezone local→UTC y DST en una zona
con DST; reprogramación excluye self; estados que ocupan/no ocupan.

**Integración (PostgreSQL real):** dos reservas concurrentes del último slot → exactamente
una gana; reservas de días distintos → ambas ganan sin deadlock; reprogramación concurrente
a la misma franja; cancelación vs. reprogramación; idempotencia (mismo key/payload y distinto);
doble check-in → un episodio; cambio de horario con turnos → conflicto; timeout de lock.

**E2E:** tenant/IDOR; permisos por rol; `branchId` ajeno; `PATCH` no cambia tenant/vehículo;
transiciones inválidas.

---

## 11. Decisiones abiertas para el humano

1. **Capacidad:** ¿N por sucursal en MVP? ¿quién la configura? (07 H-03)
2. **Timezone:** ¿`WorkshopBranch.timezone` editable por owner? (07 H-10)
3. **Duración:** default por sucursal + override, o por servicio (07 H-04)
4. **Pendientes:** ¿ocupan cupo? Con expiración si hay reserva pública (post-MVP)
5. **Multi-intervalo:** ¿se aprueba el cambio de unique? (07 H-07)
6. **Exclusion constraint:** ¿se justifica si la asignación de empleado se vuelve dura?
7. **Holds:** solo si se aprueba reserva pública.
8. **Bloqueos parciales:** ¿MVP o post?
