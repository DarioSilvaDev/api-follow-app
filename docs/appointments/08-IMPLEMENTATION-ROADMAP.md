# 08 — Roadmap de implementación

> **Roles:** todos los agentes · **Fecha:** 2026-12-12 · **Estado:** propuesta.
> **Nada de esto se implementa hasta que el diseño integral sea aprobado por el humano.**
> Depende de `07-DECISION-LOG.md`.

---

## 0. Principios del roadmap

1. **Decisión antes que código:** ningún slice arranca con una decisión P0 abierta.
2. **Aditivo y reversible:** schema primero nullable, backfill explícito, constraints después.
3. **Un camino de verdad:** durante la transición, los endpoints viejos delegan; no se duplica lógica.
4. **Cada fase es desplegable y testeable** por separado.
5. **MVP chico:** el objetivo es una agenda confiable, no un ERP de talleres.

---

## 1. Fases

### Fase 0 · Decisiones y preflight (sin código de producto)
**Depende de:** nada.
**Incluye:**
- Aprobar H-01 a H-11 (o diferir explícitamente).
- Preflight SQL de solo lectura: turnos por estado, solapamientos por vehículo, `business_hours` inválidos, excepciones ambiguas, episodios abiertos duplicados por turno, datos de timezone, índices existentes.
- Confirmar disponibilidad de `btree_gist` solo si se decide adopción futura.
- Definir contrato de estados congelado y matriz permiso→acción.

**Criterio de aceptación:** decisiones P0 firmadas; reporte de preflight con datos reales; cero supuestos sobre datos existentes.

**Riesgo:** preflight descubre solapamientos o episodios duplicados que obligan a una limpieza de datos previa.

---

### Fase 1 · Fundaciones de datos
**Depende de:** Fase 0.
**Incluye:**
- `WorkshopBranch.timezone` (default Argentina).
- `BranchSchedulingSettings` (capacidad, slot, duración default, tolerancia, ventana, máximos).
- `Appointment`: `durationMinutes`, `endsAt`, `version`, `source`, `serviceTypeId?`, actores `createdBy/updatedBy`, `checkedInAt`, `completedAt`, `noShowAt`, `noShowReason`, `idempotencyKey`, unique `(workshopId, idempotencyKey)`.
- `AppointmentHistory` append-only.
- `checked_in` en el enum (migración separada si el runner transacciona `ALTER TYPE`).
- Trigger de `endsAt` + CHECKs.
- Índices compuestos de agenda.
- `BusinessHour`: unique triple + CHECKs; `BusinessHourException`: CHECK de consistencia.
- Composite FK sucursal↔taller (si PG/Prisma lo permiten sin riesgo).
- Índice único parcial de `CareEpisode` abierto por turno (preflight previo).

**Criterio de aceptación:** migraciones aditivas aplicadas en staging; `prisma migrate diff` sin drift inesperado; constraints verificadas con tests SQL; rollback documentado (no destructivo).

**Riesgo:** datos históricos inválidos que impiden `SET NOT NULL` o los índices parciales.

---

### Fase 2 · Backend: ciclo de vida del turno
**Depende de:** Fase 1.
**Incluye:**
- Módulo `scheduling/` con command/query handlers del turno.
- Endpoints canónicos `/scheduling/appointments` y delegación desde `/maintenance/appointments`.
- Transiciones: crear (`confirmed` por defecto), confirmar, reprogramar, cancelar, no-show, asignar, override-cancel.
- `AppointmentHistory` en cada transición.
- `version` + `updateMany` condicional; `Idempotency-Key`.
- Validaciones de tenant: `branchId` del taller, `assignedToMemberId` del taller, `customerId` resuelto del vehículo (según H-02).
- `PATCH` con campos inmutables; DTO de respuesta con `careEpisodes[]`.
- Corrección de bugs verificados: `customerId`, `branchId`, `PATCH`, cancel sin estado.

**Criterio de aceptación:**
- Test de transiciones válidas e inválidas por estado.
- Test de IDOR: sucursal/miembro/vehículo de otro taller → 403/404.
- Test de idempotencia (mismo key/payload y distinto).
- Test de conflicto de versión.
- Los endpoints viejos devuelven el mismo resultado que los nuevos.

**Riesgo:** cambio de contrato que rompa el frontend actual → mantener compatibilidad y deprecación gradual.

---

### Fase 3 · Disponibilidad y capacidad
**Depende de:** Fase 2.
**Incluye:**
- `GET /scheduling/availability` con timezone, estado por día y slots.
- Cálculo con horario multi-intervalo, excepciones, duraciones y sweep line de capacidad.
- Advisory lock por `(sucursal, fecha local)` en creación/reprogramación.
- Revalidación dentro de la transacción; mapeo de timeout a error de dominio.
- CRUD de excepciones y lectura de horarios; `GET/PATCH` de settings de sucursal.
- `GET /scheduling/appointments/summary` para contadores.

**Criterio de aceptación:**
- Dos reservas concurrentes del último slot: exactamente una gana.
- Reservas en días distintos no se bloquean entre sí.
- DST: tests en zona con cambio de hora.
- Turno que cruza cierre rechazado; fin en cierre aceptado.
- Reprogramación excluye el propio turno.
- Sucursal inactiva no recibe turnos.

**Riesgo:** el algoritmo y el lock divergen en la definición de “ocupa capacidad” → una sola función compartida y tests.

---

### Fase 4 · Integración con Atención
**Depende de:** Fases 2–3.
**Incluye:**
- `appointmentId?` en el check-in unificado, validado contra taller y vehículo.
- Transición a `checked_in` + creación/vinculación de `CareEpisode` en la misma transacción.
- Idempotencia: si ya hay episodio abierto, devolverlo.
- Proyección `checked_in → completed` al cerrar la atención (listener idempotente) + reconciliación manual.
- Regla D-023: cancelar el turno no cancela la atención; override auditado.

**Criterio de aceptación:**
- Check-in desde turno crea exactamente un episodio.
- Doble submit no duplica.
- Cerrar la atención proyecta el turno o deja una tarea de reconciliación visible.
- Cancelar atención no reabre ni descancela el turno.
- Walk-in sigue funcionando sin turno.

**Riesgo:** evento de cierre perdido → reconciliación por consulta, no dependencia exclusiva del evento.

---

### Fase 5 · Notificaciones
**Depende de:** Fase 2 (eventos) y Fase 4 (frontera con atención).
**Incluye:**
- Listeners de `appointment.created/confirmed/rescheduled/cancelled`.
- Templates email MVP; un solo email cuando created y confirmed son la misma transición.
- `EmailMessage.appointmentId` (sin FK) para trazabilidad.
- Estado de envío en el detalle + reenvío manual.
- Sin recordatorios hasta scheduler durable.

**Criterio de aceptación:**
- Un turno confirmado genera un único email.
- Cancelar/reprogramar reemplaza, no duplica.
- Un fallo de email no revierte el turno.
- Rebote permanente no se reintenta; estado visible.

**Riesgo:** `EventEmitter2` in-process pierde eventos → best-effort documentado y registro de envío.

---

### Fase 6 · Frontend MVP
**Depende de:** Fases 2–5 (contratos estables).
**Incluye:**
- Agenda Día (principal), Listado, Detalle.
- Wizard de creación/reprogramación en 3 pasos.
- Confirmar, cancelar, no-show, check-in.
- Filtros sucursal/empleado/estado y URL como estado.
- Configuración mínima de horarios/excepciones/capacidad (o solo lectura si el backend no expone).
- Consolidada “Hoy en todas” (lectura) si el backend entrega resumen.
- Estados vacíos, errores, loading y accesibilidad AA; mobile-first.

**Criterio de aceptación:**
- Crear turno existente en ≤60 s y ≤4 campos obligatorios.
- Check-in en ≤2 pasos.
- Ninguna acción visible termina en 403 por permisos mal mapeados.
- Ningún formulario guarda contra un contrato inexistente.
- Todo turno del día es visible en Día o “Fuera de horario”.
- Teclado y lector de pantalla operan la agenda.

**Riesgo:** UI antes que contrato congelado → se bloquea hasta que D-01/D-09/D-16 estén aprobados.

---

### Fase 7 · Endurecimiento y release
**Depende de:** todo lo anterior.
**Incluye:**
- Tests E2E de tenant/IDOR, permisos y transiciones.
- Observabilidad: logs sin PII, métricas de slots/conflictos/timeouts.
- Revisión de seguridad: PII, rate limits, tokens futuros, logs, enumeración.
- Runbook de locks/timeouts y reconciliación turno–atención.
- Migración de `scheduled` legacy según H-01 (si se aprueba).
- Documentación de operación para talleres (qué configura cada uno).

**Criterio de aceptación:** suite verde en CI; checklist de seguridad firmado; datos de staging válidos; rollback probado; cero P0 abiertos.

---

## 2. Orden recomendado y dependencias

```text
Fase 0 (decisiones + preflight)
   └─> Fase 1 (datos)
         └─> Fase 2 (ciclo de vida)
               ├─> Fase 3 (disponibilidad) ──┐
               └─> Fase 4 (atención) ────────┤
                     └─> Fase 5 (notificaciones)
                           └─> Fase 6 (frontend MVP)
                                 └─> Fase 7 (hardening)
```

- **Fase 3 y 4 pueden ir en paralelo** si Fase 2 está estable, con dos personas.
- **Fase 6 no arranca** hasta que el contrato de estados, permisos y DTOs esté congelado.
- **Fase 5 puede ir después de 6** si el email no es crítico para la primera demo,
  pero el detalle del turno debe mostrar el estado de envío desde el inicio.

---

## 3. Prioridad de alcance

| Prioridad | Incluye |
|---|---|
| **P0 · MVP mínimo** | Estados canónicos, duración/fin, tenant, capacidad N simple, historial, check-in vinculado, no-show/cancelación/reprogramación, agenda Día/Listado/Detalle, email transaccional |
| **P1 · MVP+1** | Vista Semana, consolidada, recordatorios (si hay scheduler), `appointment.override`, bloqueos parciales, exclusion por empleado si se vuelve recurso |
| **P2 · Post** | Reserva pública (solicitud → hold), catálogo por taller, líneas de servicio, agenda por mecánico, recursos/boxes, WhatsApp, métricas dashboard, lista de espera, pagos |

---

## 4. Riesgos del roadmap

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Decisiones P0 llegan tarde | Bloquea Fase 1 y 6 | Fase 0 con fechas y responsables |
| Datos históricos inválidos | Bloquea constraints | Preflight y limpieza acordada |
| Doble camino de endpoints | Divergencia de lógica | Delegación, no reimplementación |
| Adopción de `checked_in` antes de resolver `in_progress` legacy | Chips y reportes confusos | Mapeo de lectura legacy explícito |
| Capacidad default 1 | Falsa indisponibilidad | Config visible o no enforcear |
| UI antes que contrato | Retrabajo | Congelar DTO/estados/permisos |
| Eventos perdidos | Turno/atención desincronizados | Reconciliación y tarea manual |
| Sin scheduler | Recordatorios postergados | Comunicarlo en producto |
| FKs en cascada | Pérdida de historia | Revisión con TL antes de borrados |

---

## 5. Criterios de aceptación del módulo (global)

1. Un turno no puede solaparse más allá de la capacidad de la sucursal bajo concurrencia real.
2. Un turno de otro taller no se puede leer ni modificar (tenant/IDOR).
3. Todo turno del día se ve en la agenda o en “Fuera de horario”.
4. Un turno puede convertirse en atención sin duplicar datos y sin perder el vínculo.
5. Un turno puede cancelarse/reprogramarse con historia completa (actor, motivo, antes/después).
6. Un no-show libera cupo y no crea atención.
7. La agenda respeta horarios, excepciones, capacidad, duración y timezone.
8. La UI no promete nada que el backend no soporte.
9. La operación no se bloquea por un email fallido.
10. Las decisiones de producto pendientes están resueltas o diferidas explícitamente.
