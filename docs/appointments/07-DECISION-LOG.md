# 07 — Decision Log: Turnos de taller

> **Rol:** agente coordinador (consolidación de PM, TL Backend, TL Frontend y Database)
> **Fecha:** 2026-12-12 · **Estado:** decisiones para revisión y aprobación humana.
> **Regla:** ninguna decisión marcada como “Recomendada” está cerrada. El humano tiene la
> última palabra sobre producto y negocio.
> **Insumos:** `01–06` de esta carpeta, borradores y revisiones cruzadas en `drafts/`.

---

## 1. Decisiones de diseño

### D-01 · Ciclo de vida canónico del turno

- **Problema:** los cuatro especialistas propusieron vocabularios distintos
  (`pending_confirmation`, `requested`, `scheduled`, `in_progress`, `checked_in`). Sin un
  enum único no hay DTO, UI ni tests comunes.
- **Alternativas:**
  - A. Renombrar a `requested → confirmed → checked_in → completed` (PM/TLfront).
  - B. Conservar nombres existentes: `scheduled` (pendiente) → `confirmed` → `checked_in`
    → `completed`; `in_progress` legacy; `cancelled`/`no_show` terminales (TLback/Database).
  - C. Mantener `scheduled/confirmed/in_progress` sin `checked_in` (UX actual).
- **Recomendación:** **B**.
- **Justificación:** evita una migración de tipo completa, conserva datos y API existentes,
  y expresa lo mismo. `scheduled` pasa a significar “Pendiente” (etiqueta UI), no
  “agendado por el taller”. `checked_in` reemplaza a `in_progress`, que nunca se escribe hoy.
  `rescheduled` es evento, no estado. Un turno creado por el taller nace `confirmed`.
- **Impacto:**
  - Frontend: chips Pendiente / Confirmado / En taller / Completado / Cancelado / No-show;
    `in_progress` solo lectura legacy.
  - Backend: transiciones condicionales, sin escribir `in_progress`.
  - Base de datos: agregar `checked_in` al enum en migración separada; sin borrar valores.
  - Funcional: un solo ciclo para agenda, atención y notificaciones.
- **Riesgos:** malinterpretar turnos legacy en `scheduled`; dependencias del payload
  `GET /workshops/:id` que hoy filtra `status: 'scheduled'`.
- **Estado:** **Recomendada. Requiere aprobación humana (H-01).**

### D-02 · Cardinalidad Turno ↔ Atención

- **Problema:** PM/dominio propusieron 0..1; base/UX soportan N.
- **Alternativas:** A. 0..1 total; B. N histórico con máximo un episodio abierto.
- **Recomendación:** **B**, con índice único parcial `(appointment_id) WHERE status='open'`.
- **Justificación:** un turno puede derivar en reingreso o garantía sin permitir dos atenciones
  simultáneas del mismo turno. La API devuelve `careEpisodes[]` y la UI lista.
- **Impacto:** FE lista de atenciones; BE check-in idempotente; DB índice parcial; funcional
  conserva historia.
- **Riesgos:** datos existentes con dos episodios abiertos → preflight antes del índice.
- **Estado:** **Firme técnicamente; validar con producto.**

### D-03 · Ubicación del módulo

- **Problema:** `Appointment` vive en `maintenance/` pero `ARCHITECTURE.md` define `scheduling/`.
- **Alternativas:** A. extender Maintenance; B. mover todo; C. convivir y delegar.
- **Recomendación:** **C con objetivo final B**.
- **Justificación:** evita big-bang, mantiene contrato actual y separa agenda de ejecución.
- **Impacto:** FE sin cambio inmediato; BE nuevo módulo `scheduling/`; DB ninguno; funcional
  módulo dueño claro.
- **Riesgos:** dos caminos de entrada durante la transición → el controller viejo debe delegar,
  no reimplementar.
- **Estado:** **Recomendada.**

### D-04 · Capacidad del MVP

- **Problema:** no existe modelo de cupos; un default 1 invisible bloquearía talleres con varias bahías.
- **Alternativas:** A. capacidad N por sucursal; B. recursos físicos (boxes); C. empleados como recurso; D. híbrido A + asignación informativa.
- **Recomendación:** **D**. `capacity` entero por sucursal (default 1), configurable por owner;
  sin boxes ni exclusión de empleado.
- **Justificación:** suficiente para talleres chicos, sin CRUD de recursos. La capacidad se
  cuenta por concurrencia máxima en el intervalo (sweep line), no por franja fija.
- **Impacto:** FE campo en configuración de sucursal; BE lock + revalidación; DB
  `branch_scheduling_settings`; funcional evita doble reserva sin sobredimensionar.
- **Riesgos:** si la UI no permite configurar, el default 1 bloquea. Mitigación: campo visible
  desde el día 1 o no enforcear capacidad.
- **Estado:** **Recomendada. Requiere aprobación humana (H-03).**

### D-05 · Duración y servicio en MVP

- **Problema:** `ServiceType` no tiene duración; sin fin no hay solapamiento.
- **Alternativas:** A. duración fija por sucursal; B. duración por servicio global; C. catálogo por taller; D. manual por turno.
- **Recomendación:** **A + override manual**, `durationMinutes` snapshot en el turno y
  `endsAt`. `serviceTypeId?` único opcional. Sin `WorkshopService` ni `AppointmentService`
  en MVP.
- **Justificación:** el turno es una reserva, no una orden de trabajo; los servicios
  realizados se registran en la atención (`CareEpisodeServiceType`). El catálogo rico es
  un subsistema nuevo.
- **Impacto:** FE motivo + servicio opcional + duración informada; BE snapshot; DB
  `durationMinutes`, `endsAt`, `serviceTypeId?`; funcional agenda real.
- **Riesgos:** duración por defecto incorrecta → editable y calibrable con datos.
- **Estado:** **Recomendada. Requiere aprobación humana (H-04).**

### D-06 · Zona horaria

- **Problema:** solo `User.timezone`; la sucursal no tiene zona y el dashboard asume Argentina.
- **Alternativas:** A. `WorkshopBranch.timezone` IANA; B. `Workshop.timezone` heredada; C. zona del usuario/browser.
- **Recomendación:** **A**, default `America/Argentina/Buenos_Aires`, editable por owner.
- **Justificación:** los horarios son de la sucursal; la zona del usuario daría slots distintos a dos personas. Instantes en UTC (`timestamptz`), hora de pared y fecha calendario interpretadas en la zona de la sucursal.
- **Impacto:** FE muestra/edita zona; BE convierte y testea DST; DB columna nueva; funcional multi-país.
- **Riesgos:** DST (hora inexistente/ambigua), cambio de zona con turnos → tests y confirmación.
- **Estado:** **Recomendada. Requiere aprobación humana (H-10).**

### D-07 · Múltiples intervalos de horario por día

- **Problema:** `BusinessHour` es único por `branchId+weekday`: no representa mediodía.
- **Alternativas:** A. mantener uno; B. quitar unique y permitir varios.
- **Recomendación:** **B**, con editor de lista completa en la UI.
- **Justificación:** el horario partido es operación real en talleres; con un solo intervalo la agenda ofrece turnos en el almuerzo. El cambio es aditivo.
- **Impacto:** FE editor de lista; BE valida solapamiento; DB unique triple; funcional agenda realista.
- **Riesgos:** si la UI guarda un solo intervalo, `SetBusinessHoursHandler` borra y recrea y se pierde el segundo → la UI debe editar la lista completa antes de habilitarlo.
- **Estado:** **Recomendada. Requiere aprobación humana (H-07).**

### D-08 · Historial del turno

- **Problema:** el estado se sobrescribe; no hay trazabilidad de reprogramaciones ni actores.
- **Alternativas:** A. solo historial de estados; B. historial de eventos tipado; C. JSON genérico.
- **Recomendación:** **B**: una tabla append-only `AppointmentHistory` con `eventType`,
  `fromStatus?/toStatus?`, `previousScheduledFor?/newScheduledFor?`, actor user/member,
  `actorContext`, `reason?`, `occurredAt`.
- **Justificación:** cubre estados y reprogramación sin un cajón de sastre JSON; se escribe en la misma transacción. `EventEmitter2` no es durable y no sirve como fuente de auditoría.
- **Impacto:** FE muestra historial; BE registra cada transición; DB tabla con `Restrict`; funcional confianza y auditoría.
- **Riesgos:** retención y borrado de actores → `SetNull` conserva el evento; si se exige actor, `Restrict` + soft delete.
- **Estado:** **Firme técnicamente; el formato exacto se valida con producto.**

### D-09 · Permisos del MVP

- **Problema:** la UI mapea todo a `update/cancel`, el backend propuso 5 permisos nuevos.
- **Alternativas:** A. mantener los 5; B. agregar `override` solo; C. agregar confirm/reschedule/assign/no-show/override.
- **Recomendación:** **B**: mantener `create/update/cancel/list/read`, agregar
  `appointment.override` (owner) para cancelar post check-in/sobreturno. Check-in se gatea con
  `care-episode.create`. No-show y asignación bajo `update` en MVP.
- **Justificación:** no crear restricciones antes de que existan diferencias reales entre roles; se evita multiplicar seed, tests y matriz.
- **Impacto:** FE `can()` por acción; BE guards; DB/seed fila nueva; funcional sin bloqueo de recepción.
- **Riesgos:** `override` sin UI → o se diseña diálogo de peligro o no se incluye.
- **Estado:** **Recomendada. Requiere aprobación humana (H-05).**

### D-10 · Reserva pública y holds

- **Problema:** tres modelos (solicitud, turno pendiente, hold) y `customerId` obligatorio `User`.
- **Alternativas:** A. reserva pública en MVP; B. postergar; C. solicitud/lead; D. hold + pendiente.
- **Recomendación:** **B en MVP**. Post-MVP, primera iteración **C** (solicitud sin slot, convertida por recepción); segunda iteración **D** (hold + pendiente) cuando exista identidad y capacidad pública.
- **Justificación:** sin identidad ni capacidad publicada, la reserva pública ensucia la agenda y promete disponibilidad que no existe. La solicitud no consume cupo y no requiere hold.
- **Impacto:** FE sin pantalla pública en MVP; BE sin holds; DB sin tablas nuevas; funcional taller primero.
- **Riesgos:** expectativa del propietario → comunicar “el taller te contacta”; si se exige reserva confirmada, cambia el contrato.
- **Estado:** **Recomendada. Requiere aprobación humana (H-06).**

### D-11 · Transferencia entre sucursales

- **Problema:** el PM describe mover un turno entre sucursales; `PATCH` no puede cambiar `branchId`.
- **Alternativas:** A. editar `branchId`; B. cancelar en origen + crear en destino; C. reprogramación con sucursal nueva.
- **Recomendación:** **B en MVP**, con wizard precargado. Post-MVP evaluar C con revalidación y auditoría.
- **Justificación:** no mezclar agendas/horarios ni mutar tenant/sucursal; deja historia en ambas puntas.
- **Impacto:** FE wizard “Mover”; BE cancel+create; DB ninguno; funcional caso de uso multi-sucursal resuelto.
- **Riesgos:** doble turno si falla la segunda mitad → transacción compensatoria o creación primero con confirmación; nunca dejar ambos activos.
- **Estado:** **Recomendada.**

### D-12 · Vista consolidada multi-sucursal

- **Problema:** PM la quiere semana consolidada; UX recomienda listado.
- **Alternativas:** A. grilla semanal consolidada; B. listado “Hoy en todas” con contadores.
- **Recomendación:** **B en MVP**; grilla semanal consolidada solo después.
- **Justificación:** evita mezclar zonas horarias y densidades; el owner necesita ver, no operar.
- **Impacto:** FE listado agrupado; BE `workshopId + scheduledFor` y resumen; DB índice compuesto; funcional claridad.
- **Riesgos:** expectativa de semana → copy explícito y evolución.
- **Estado:** **Recomendada.**

### D-13 · Notificaciones

- **Problema:** `EventEmitter2` no es durable; se prometió “siempre” en algunas propuestas.
- **Alternativas:** A. best-effort con registro; B. outbox durable; C. cola externa.
- **Recomendación:** **A en MVP**: email transaccional (confirmación, cancelación, reprogramación), registro en `EmailMessage`, fallback manual. Sin recordatorios automáticos hasta tener scheduler durable.
- **Justificación:** no sumar infraestructura sin justificación; la operación no debe bloquearse por un email.
- **Impacto:** FE estado de envío + reenvío manual; BE listener idempotente; DB `EmailMessage.appointmentId` (sin FK); funcional confianza sin prometer de más.
- **Riesgos:** email perdido → visible en detalle y la recepción puede llamar; `bounced` no se reintenta.
- **Estado:** **Recomendada.**

### D-14 · Prevención de doble reserva

- **Problema:** no hay constraint anti-solapamiento ni duración.
- **Alternativas:** A. unique parcial por inicio; B. advisory lock + revalidación; C. `SERIALIZABLE` + retry; D. exclusion constraint `btree_gist`.
- **Recomendación:** **B** como control primario, + `version` optimista + idempotencia. **D** solo si la asignación de empleado se vuelve recurso exclusivo. Sin `SERIALIZABLE` en MVP.
- **Justificación:** D no expresa capacidad N; B es simple y suficiente si todos los escritores pasan por el mismo servicio. La base aporta la última palabra con locks y unique de idempotencia.
- **Impacto:** FE 409 con alternativas; BE transacción por sucursal-día; DB sin extensión en MVP; funcional sin doble reserva.
- **Riesgos:** lock cooperativo (algún camino que no lo tome) → tests de concurrencia y un único servicio de reserva; timeout → 409/503 con reintento.
- **Estado:** **Firme técnicamente.**

### D-15 · Check-in desde turno

- **Problema:** el check-in unificado no acepta `appointmentId`; el endpoint viejo sí pero no hace el check-in completo.
- **Alternativas:** A. extender `CheckInDto`; B. comando nuevo que componga; C. usar el endpoint viejo.
- **Recomendación:** **A**: agregar `appointmentId?` validado (mismo taller y vehículo) al check-in existente; unique de episodio abierto por turno; transición del turno en la misma transacción.
- **Justificación:** no duplicar flujos de odómetro, evidencia y carrera de placa.
- **Impacto:** FE un solo flujo; BE check-in + turno atómicos; DB índice parcial; funcional conversión real.
- **Riesgos:** episodio duplicado por doble submit → transición condicional e idempotencia.
- **Estado:** **Firme técnicamente.**

### D-16 · Cliente del turno

- **Problema:** `customerId` es `User` obligatorio y hoy guarda al recepcionista autenticado.
- **Alternativas:** A. propietario activo del vehículo; B. usuario que reserva + `vehicleOwnerId`; C. `customerId` nullable + contacto ligero; D. entidad `Customer`.
- **Recomendación provisional:** **A para el MVP del panel** (resolver en servidor desde `VehicleOwnership`, nunca aceptar UUID arbitrario). **C** cuando se defina la reserva pública/contacto ligero. **D** solo si producto modela clientes recurrentes.
- **Justificación:** evita cambiar identidad antes de tiempo y corrige el dato actual; el mostrador puede operar con el propietario registrado o derivar a walk-in si el vehículo no existe.
- **Impacto:** FE no envía `customerId`; BE resuelve y valida; DB sin cambio de nulabilidad en MVP; funcional notificaciones/historial correctos.
- **Riesgos:** cliente sin cuenta o diferente del propietario → limitación documentada; si se aprueba C, migración aditiva con CHECK.
- **Estado:** **Recomendada. Requiere aprobación humana (H-02).**

### D-17 · Backfill de turnos legacy

- **Problema:** todos los turnos existentes están en `scheduled`, hoy ambiguo.
- **Alternativas:** A. backfill masivo a `confirmed`; B. dejar `scheduled` como pendiente; C. revisión manual.
- **Recomendación:** **B + C**: no inventar historia; documentar que los legacy quedan pendientes y permitir confirmarlos desde la UI. Si producto prueba que fueron aceptados, hacer una migración de datos explícita y reversible.
- **Justificación:** no hay evidencia de confirmación; convertir masivamente altera `confirmedAt` y métricas.
- **Impacto:** FE muestra “Pendiente” en legacy; BE sin cambio; DB sin migración de datos; funcional honesto.
- **Riesgos:** pendientes que nunca expiran y ocupan cupo → política de expiración post-MVP o confirmación operativa.
- **Estado:** **Recomendada. Requiere aprobación humana (H-01).**

---

## 2. Decisiones que requieren al humano

| ID | Decisión | Alternativas | Recomendación | Bloquea |
|---|---|---|---|---|
| **H-01** | Ciclo canónico y backfill legacy | A `requested`; B mantener `scheduled`; C no backfill | **B + D-17** | Contrato, UI, tests |
| **H-02** | Identidad del cliente | A propietario del vehículo; B usuario que reserva; C contacto ligero; D `Customer` | **A en MVP**, C al abrir público | Creación, notificaciones, privacidad |
| **H-03** | Capacidad: ¿se enforcea? ¿quién configura? | A N configurable; B sin capacidad; C recursos | **A**, campo visible desde el día 1 | Agenda y cupos |
| **H-04** | Duración | A default sucursal + override; B por servicio; C manual | **A** | Slots y solapamiento |
| **H-05** | Permisos | A 5; B 5 + override; C granulares | **B** | Acciones y matriz de roles |
| **H-06** | Reserva pública | A no MVP; B solicitud; C hold + pendiente | **A ahora; B luego; C cuando exista identidad/capacidad** | Pantalla pública y holds |
| **H-07** | Multi-intervalo de horario | A mantener uno; B permitir varios | **B con editor de lista** | Configuración y agenda |
| **H-08** | D-023: cancelar después del check-in | A episodio sobrevive; B se cancela; C prohibido sin override | **A + override auditado** | UI y reglas de cancelación |
| **H-09** | Primer turno de vehículo nuevo | A exigir asociación; B lookup por placa throttle; C sin vehículo hasta check-in | **B** (coherente con D-058) | Wizard y seguridad |
| **H-10** | Zona horaria | A sucursal; B taller; C única plataforma | **A**, editable por owner | Agenda multi-zona |
| **H-11** | Turnos pendientes: ¿ocupan cupo? | A sí con expiración; B no y confirmación revalida | **Post-MVP**: A para holds, B para solicitudes sin slot | Holds y capacidad |

---

## 3. Decisiones descartadas (para no reabrir sin motivo)

| Descartado | Motivo |
|---|---|
| Estado `rescheduled` | Es un evento; duplicaría estados por cada combinación |
| Estado `in_progress` en el turno | La ejecución pertenece a `CareEpisode`/`WorkOrder` |
| `requested` + `pending_confirmation` + `scheduled` conviviendo | Tres nombres para el mismo concepto |
| Exclusion constraint por sucursal como control principal | No expresa capacidad N y bloquea atención paralela legítima |
| `SERIALIZABLE` como estrategia primaria | Advisory lock es suficiente y más fácil de depurar |
| Holds y API pública en MVP | La reserva pública no es MVP; no sumar tablas ni superficie |
| `WorkshopService` y `AppointmentService` multi-línea en MVP | El turno es reserva, no orden de trabajo |
| Backfill masivo `scheduled → confirmed` | Inventa historia sin evidencia |
| Editar `branchId`/`vehicleId`/`workshopId` en `PATCH` | Escape de tenant y contaminación de historial |
| Grilla semanal consolidada multi-sucursal en MVP | Densidad y zonas horarias; listado alcanza |
| Overbooking general en MVP | Sin modelo de capacidad visible es una promesa vacía |
| Penalizaciones automáticas por no-show | Sin datos castiga la adopción |
| WhatsApp en MVP | Costo, templates, opt-in y compliance |
| Agenda por mecánico con disponibilidad propia en MVP | No hay modelo de horario por miembro |

---

## 4. Riesgos abiertos

| Riesgo | Severidad | Mitigación |
|---|---|---|
| Elegir estados y después migrar rompe índices/constraints | Alta | Congelar D-01 antes de la primera migración |
| `customerId` sigue mal y se notifica a la persona equivocada | Alta | Resolver H-02 antes de notificaciones |
| Capacidad default 1 sin UI bloquea talleres | Alta | H-03: campo visible o no enforcear |
| Multi-intervalo habilitado sin editor completo pierde el segundo intervalo | Alta | D-07: UI de lista antes del cambio |
| Recordatorios prometidos sin scheduler durable | Media | D-13: post-MVP |
| Eventos perdidos por `EventEmitter2` | Media | No usar eventos como fuente de verdad; reconciliación |
| Turnos históricos solapados impiden una exclusion futura | Media | Preflight y revisión con negocio |
| FKs `Cascade`/`SetNull` borran o desvinculan historia | Alta | Evaluar `Restrict`/snapshot con TL (ADR-005) |
| Zona horaria mal configurada muestra el día equivocado | Alta | D-06 + tests DST |
| Doble reserva por camino que no toma el lock | Alta | Único servicio de reserva + tests concurrentes |
