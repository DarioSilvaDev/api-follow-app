# Plan 08 — Hardening multi-tenant y cierre de hallazgos P0/P1 para el piloto

> **Fecha:** 2026-12-20
> **Origen:** auditoría arquitectónica de Autentia Workshop (lectura estática del schema, guards, handlers, seeds y migraciones) + `docs/plans/07-pilot-readiness-assessment.md`.
> **Alcance:** Autentia Workshop MVP. **No** incluye Fleet, Organization ni funcionalidades empresariales.
> **Naturaleza:** plan de trabajo. No implementa cambios por sí mismo.
> **Owners:** TL Backend 1 (aislamiento), TL Backend 2 (autorización de vehículos y dominio), TL Frontend, TL Datos/DB, PM.
> **Estimaciones:** `S` ≤ 0,5 día · `M` 1–2 días · `L` 3–5 días (por persona, incluyendo tests).
> **Regla de oro:** un PR = una tarea = un hallazgo. No mezclar refactors, formato ni cambios de contrato con el fix.

---

## 1. Objetivo

Dejar el backend y el entorno del piloto en condiciones de invitar talleres reales:

- **P0:** cero hallazgos CRÍTICOS abiertos y cero ALTO abiertos sin decisión firmada. Todo P0 debe tener test de regresión.
- **P1:** los ALTO/MEDIO que no bloquean el día 1 quedan con dueño, alcance y fecha dentro de las primeras 2–4 semanas del piloto.
- **Fuera de alcance:** F-15 (administración organizacional de vehículos), `Organization`, `Fleet`, migración a la Alternativa B. Se documentan como P3.

**Veredicto de entrada:** el MVP es funcionalmente completo, pero no está listo para exponerse a datos de múltiples tenants sin cerrar F-01, F-02 y F-03. El plan asume 2 semanas de hardening antes de invitar talleres.

---

## 2. Estado de partida y supuestos

- Rama actual: `feat/subscriptions-foundation`. `prisma/schema.prisma` tiene drift sin migración (`git status` → `M prisma/schema.prisma`). **No migrar con ese drift.**
- Última migración aplicada en el repo: `20261211120000_add_email_delivery_observability`.
- No se ejecutó la suite en esta auditoría. El documento 07 registra 202 suites / 1873 tests verdes y build OK al 2026-12-20.
- El aislamiento es **solo de aplicación**: no hay RLS ni middleware de tenant. Por eso cada fix debe incluir su test de regresión.
- No hay acceso a la base real desde este plan. Los pasos de DB se ejecutan en staging con backup verificado.

---

## 3. Cómo leer este plan

- **Severidad:** CRÍTICO → bloquea el piloto; ALTO → bloquea si no hay decisión/fix; MEDIO → P1; BAJO → P1/P2.
- **Disposiciones:** `FIX_P0`, `FIX_P1`, `DECISION_P0` (requiere decisión antes de implementar), `ACCEPTED_P0` (riesgo aceptado por escrito), `DESIGN_ONLY_P1`, `OUT_OF_SCOPE_FLEET`.
- **Definition of Done por tarea:** implementación + tests nuevos + suite completa verde + `tsc` + sin cambio de contrato público no documentado + revisión de TL.
- **Criterio de ejecución de tests:** primero el test que falla (rojo), después el fix (verde), después el resto de la suite.

---

## 4. Resumen de hallazgos y disposición

| ID | Severidad | Hallazgo | Disposición | Tarea |
|---|---|---|---|---|
| F-01 | CRÍTICO | Lectura cross-tenant en listados de mantenimiento | `FIX_P0` | P0-01 |
| F-02 | CRÍTICO | Escritura cross-tenant en horarios de sucursal | `FIX_P0` | P0-02 |
| F-03 | ALTO | Ciclo de vida del taller no aplicado en contexto/guards | `FIX_P0` | P0-03 |
| F-04 | ALTO | Referencias cross-tenant en registros operativos | `FIX_P0` (app) / `FIX_P1` (DB) | P0-04 / P1-06 |
| F-05 | ALTO | Sin RLS/middleware de tenant | `DESIGN_ONLY_P1` | P1-01 |
| F-06 | ALTO | `VehicleAccessPermission` no enforceado; `VehicleShare` muerto | `DECISION_P0` + `FIX_P0` mínimo | P0-05 |
| F-07 | ALTO | No hay `Customer`; `customerId` = staff | `FIX_P0` mínimo / `FIX_P1` modelo | P0-06 / P1-07 |
| F-08 | ALTO | RBAC duplicado Workshop/Dealership | `DESIGN_ONLY_P1` | P1-02 |
| F-09 | ALTO | Workshop↔Dealership 1:1 no autorizativo | `DESIGN_ONLY_P1` | P1-02 |
| F-10 | MEDIO | Plan/suscripción no integrados; drift de schema | `FIX_P0` (drift) / `FIX_P1` (billing) | P0-07 / P1-08 |
| F-11 | MEDIO | Caché de permisos global/in-process | `FIX_P0` (clear global) / `FIX_P1` (store) | P0-08 / P1-09 |
| F-12 | MEDIO | Sin asignación miembro↔sucursal | `FIX_P1` | P1-10 |
| F-13 | MEDIO | Autorización dispersa y por código de rol | `FIX_P1` | P1-03 |
| F-14 | MEDIO | `CareEpisode` sin proveedor externo estructurado | `OUT_OF_SCOPE_FLEET` | P3 |
| F-15 | MEDIO | Sin administración organizacional de vehículos | `OUT_OF_SCOPE_FLEET` | P3 |
| F-16 | BAJO | Talleres borrados visibles | `FIX_P0` (con F-03) | P0-03 |
| F-17 | BAJO | Atribución/índice de kilometraje | `FIX_P1` | P1-05 |
| F-18 | BAJO | `ARCHITECTURE.md` desactualizado | `FIX_P1` | P1-04 |
| F-19 | MEDIO | Misma persona jurídica en múltiples tablas | `DESIGN_ONLY_P1` | P1-02 |
| F-20 | MEDIO | Auto-asociación de taller a vehículo | `FIX_P1` | P1-11 |

---

## 5. Workstreams y owners

| WS | Nombre | Owner | Alcance |
|---|---|---|---|
| WS-0 | Coordinación y baseline | PM + BE-TL-1 | Congelar rama, baseline de tests, criterios de salida |
| WS-1 | Aislamiento de tenants | BE-TL-1 | F-01, F-02, F-03, F-04 (app), F-16 |
| WS-2 | Autorización de vehículos | BE-TL-2 | F-06, F-13 parcial, F-20 |
| WS-3 | Dominio cliente/servicio | BE-TL-2 | F-07 mínimo, F-12 |
| WS-4 | Datos y DB | DB-TL | F-04 (constraints), F-10 drift, F-17, F-19 |
| WS-5 | Entorno y seguridad operativa | BE-TL-1 + FE-TL | CSRF/cookies, backup/restore, health DB, E2E |
| WS-6 | Frontend | FE-TL | Cambios de contrato: customer, 403/404, permisos de acceso, lifecycle |
| WS-7 | Producto/legal | PM | Runbook, PII, go/no-go, aceptación de riesgos |
| WS-8 | Preparación Fleet | BE-TL-2 + DB-TL | Solo diseño: Organization, RLS, RBAC común |

---

## 6. Plan P0 — obligatorio antes del día 1 del piloto

### Resumen P0

| Tarea | Hallazgo | Owner | Est. | Depende de |
|---|---|---|---|---|
| P0-01 | F-01 | BE-TL-1 | M | — |
| P0-02 | F-02 | BE-TL-1 | S | — |
| P0-03 | F-03/F-16 | BE-TL-1 | M | — |
| P0-04 | F-04 (app) | BE-TL-1 | M | P0-03 (helper de tenant) |
| P0-05 | F-06 | BE-TL-2 + PM | M | Decisión de producto |
| P0-06 | F-07 mínimo | BE-TL-2 | M | P0-05 (comparte `VehicleAccessService`) |
| P0-07 | F-10 drift + gates | DB-TL + BE-TL-1 | M | Backup de staging |
| P0-08 | F-11 global clear | BE-TL-2 | S | — |
| P0-09 | Gates del piloto G0–G4 | PM + FE-TL + BE-TL-1 | M–L | P0-01..P0-08 |

---

### P0-01 — Cerrar la lectura cross-tenant en listados de mantenimiento

- **Hallazgo:** F-01 (CRÍTICO).
- **Owner:** BE-TL-1.
- **Evidencia:** `src/modules/maintenance/controllers/maintenance.controller.ts:204-294`; `src/common/guards/conditional-permissions.guard.ts:54-58`; `src/modules/maintenance/queries/list-appointments/list-appointments.handler.ts:27-31`; `src/modules/maintenance/queries/list-work-orders/list-work-orders.handler.ts:27-31`.
- **Problema:** en contexto `DEALERSHIP`/`PLATFORM`, `ConditionalPermissionsGuard` no exige nada y el controlador no aplica ningún scope. Si no se envía `workshopId`, el handler consulta con `where = {}` y devuelve datos de todos los talleres.
- **Cambio requerido (default-deny):**
  - `PERSONAL`: mantener el flujo actual (exige `vehicleId` + `assertVehicleAccess`).
  - `WORKSHOP`: mantener `effectiveWorkshopId = ctx.workshopId` y el 403 por mismatch.
  - `DEALERSHIP`: permitir solo si viene `vehicleId` y pasa `assertOwnershipOrSharedAccess` (la concesionaria titular ya está soportada ahí); si no, `403`.
  - `PLATFORM`: permitir solo con `super_admin` o permiso admin explícito (`admin.dashboard` no es suficiente: definir `admin.maintenance.list` o reutilizar el permiso existente que corresponda). Si no, `403`.
  - Nunca ejecutar el handler con `workshopId` indefinido en contextos de tenant.
- **Tests requeridos:**
  - Unit/controller: 4 contextos × 2 endpoints (`appointments`, `work-orders`), incluyendo el caso “sin workshopId” en DEALERSHIP → 403.
  - E2E de regresión: taller A + taller B + miembro de concesionaria; el miembro no ve filas de A/B; el owner personal sigue viendo su vehículo.
- **Criterios de aceptación:** ningún request puede llegar al handler con `where` sin scope de tenant; los tests rojos previos al fix reproducen la fuga.
- **Riesgo:** romper el uso legítimo del panel de concesionaria. Mitigación: el camino `vehicleId` + ownership compartido sigue disponible.

---

### P0-02 — Validar la sucursal contra el taller en horarios de sucursal

- **Hallazgo:** F-02 (CRÍTICO).
- **Owner:** BE-TL-1.
- **Evidencia:** `src/modules/workshops/controllers/workshops.controller.ts:257-267`; `src/modules/workshops/commands/set-business-hours/set-business-hours.handler.ts:10-18`.
- **Problema:** el handler busca la sucursal solo por `branchId` y reemplaza sus horarios. El permiso se evalúa sobre `:id`, no sobre la sucursal.
- **Cambio requerido:**
  - Pasar `workshopId` al `SetBusinessHoursCommand` (desde el contexto WORKSHOP si existe; si no, desde `:id`).
  - En el handler: `findFirst({ where: { id: branchId, workshopId } })`; si no existe → `404 WorkshopBranch` (no revelar la existencia de sucursales ajenas).
  - Aplicar el mismo patrón en el handler homónimo de administración si se reutiliza (`src/modules/administration/commands/set-business-hours/`), donde el actor es admin de plataforma y el scope es distinto.
- **Tests requeridos:** unit del handler con sucursal de otro taller → 404 y sin `deleteMany`; test de controlador con contexto WORKSHOP A y `branchId` de B → 404; caso feliz.
- **Criterios de aceptación:** ninguna escritura de horarios puede ocurrir sin que `branch.workshopId === workshopId` (o scope de plataforma explícito).

---

### P0-03 — Aplicar el ciclo de vida del taller en contexto y guards

- **Hallazgos:** F-03 (ALTO) + F-16 (BAJO).
- **Owner:** BE-TL-1.
- **Evidencia:** `src/common/context/services/context-resolver.service.ts:89-113`; `src/common/guards/workshop.guard.ts:40-51`; `src/common/guards/workshop-only.guard.ts:26-37`; contraste con `src/common/guards/dealership-only.guard.ts:42-49`; `src/modules/administration/commands/delete-workshop/delete-workshop.handler.ts:17-23`; `src/modules/workshops/queries/list-workshops/list-workshops.handler.ts:62-74`; `src/modules/workshops/queries/get-workshop/get-workshop.handler.ts:33-47`.
- **Problema:** un taller `isActive=false` o con `deletedAt` sigue resolviendo contexto WORKSHOP y operando.
- **Cambio requerido:**
  - Definir la semántica (PM + BE-TL): `deletedAt != null` → contexto inválido siempre; `isActive=false` → contexto inválido para operar; `status=pending_claim` → contexto inválido salvo onboarding/claim.
  - `ContextResolver.resolveWorkshopContext`: incluir `isActive`, `deletedAt`, `status` del workshop y rechazar con `InvalidContextException`.
  - `WorkshopGuard`: mismo chequeo para rutas sin `ContextGuard` (por ejemplo `workshops.controller.ts`).
  - `WorkshopOnlyGuard`: si no se quiere meter Prisma en el guard, garantizar que siempre corre después de `ContextGuard` y documentarlo. Si hay rutas sin ContextGuard, agregar el chequeo.
  - `list-workshops` y `get-workshop`: filtrar `deletedAt: null` (y decidir si mostrar inactivos solo a admin/super_admin).
- **Tests requeridos:** resolver con taller activo → OK; inactivo → 403 `INVALID_CONTEXT`; soft-deleted → 403; lista no incluye borrados; e2e de un endpoint operativo con taller inactivo → 403.
- **Criterios de aceptación:** no existe camino de request que opere en un taller borrado/inactivo sin un permiso de plataforma explícito.

---

### P0-04 — Validar pertenencia de ids anidados en operaciones de mantenimiento

- **Hallazgo:** F-04 (ALTO, capa aplicación).
- **Owner:** BE-TL-1.
- **Evidencia:** `src/modules/maintenance/controllers/maintenance.controller.ts:117-198`; `src/modules/maintenance/dto/create-appointment.dto.ts:17-18`; `create-work-order.dto.ts:18-23`; `create-estimate.dto.ts:45-50`; `create-service-record.dto.ts:15-24`; `src/modules/maintenance/repositories/prisma-maintenance.repository.ts:79-91`.
- **Problema:** se valida `workshopId` del body contra el contexto, pero no que `branchId`, `appointmentId`, `workOrderId` ni `performedByMemberId` pertenezcan al mismo taller/vehículo.
- **Cambio requerido:**
  - Helper compartido (por ejemplo `src/modules/maintenance/utils/tenant-references.ts`) con:
    - `assertBranchOfWorkshop(branchId, workshopId)`
    - `assertAppointmentOfWorkshop(appointmentId, workshopId, vehicleId?)`
    - `assertWorkOrderOfWorkshop(workOrderId, workshopId, vehicleId?)`
    - `assertMemberOfWorkshop(memberId, workshopId)`
  - Invocar en los handlers de create appointment/work order/estimate/service record, y en update/cancel/status/items cuando reciban ids relacionados.
  - Responder `404` para recursos de otro tenant (no revelar existencia), consistente con el patrón de `care-episodes`.
  - No confiar solo en el controlador: el handler es la última barrera.
- **Tests requeridos:** por cada referencia cruzada → 404 y sin escritura; casos felices; test de que el `workOrderId` pertenece al mismo vehículo y taller.
- **Criterios de aceptación:** todos los comandos de mantenimiento fallan cerrado ante ids de otro tenant.
- **Seguimiento:** P1-06 para constraints compuestos en DB.

---

### P0-05 — Definir y enforcear el contrato de `VehicleAccess`

- **Hallazgo:** F-06 (ALTO).
- **Owner:** BE-TL-2 + PM (decisión).
- **Evidencia:** `src/modules/vehicles/commands/grant-access/grant-access.handler.ts:33-41`; `src/common/authorization/vehicle-access.service.ts:72-81,127-136`; `prisma/schema.prisma:1142-1195`; `docs/ADR/ADR-002--Active Context.md:424-425`.
- **Problema:** se guardan `VehicleAccessPermission` y `VehicleSharePermission`, pero nadie los evalúa. Cualquier `VehicleAccess` vigente habilita todas las rutas que solo piden “acceso”.
- **Decisión P0 (PM + BE-TL-2), una de dos:**
  - **Opción A (recomendada):** enforcear un mínimo de 2 capacidades: `vehicle.read` y `vehicle.manage` (escritura de fotos/documentos). Mapear los códigos existentes del seed; sin permiso → 403. No implementar permisos finos por ahora.
  - **Opción B:** declarar el acceso binario como contrato, eliminar la UI/columnas de permisos muertas y documentarlo. Requiere aceptación de riesgo por escrito.
- **Cambio requerido si A:**
  - `VehicleAccessService.hasVehiclePermission(vehicleId, userId, code)`.
  - Aplicar en rutas de lectura (detalle/historial/fotos/documentos) y escritura (subida/borrado/primary).
  - `grant-access` valida que los `permissionIds` existan y pertenezcan al catálogo correcto.
  - `VehicleShare` se marca como fuera de alcance o se elimina en P1 (no dejar código muerto prometiendo permisos).
- **Tests requeridos:** acceso sin permiso → 403; con `read` no puede escribir; con `manage` puede; owner no se ve afectado; super_admin bypass.
- **Criterios de aceptación:** no existe una fila de permiso que el sistema ignore silenciosamente.

---

### P0-06 — Corregir la semántica de `customerId` (mínimo) y planificar `Customer`

- **Hallazgo:** F-07 (ALTO).
- **Owner:** BE-TL-2.
- **Evidencia:** `src/modules/maintenance/controllers/maintenance.controller.ts:120-135,141-156,182-197`; `create-appointment.command.ts`; `create-work-order.command.ts`; `create-estimate.command.ts`; `src/modules/maintenance/repositories/prisma-maintenance.repository.ts:18-22`.
- **Problema:** `customerId` se llena con `user.id` del miembro del taller. La entidad `Customer` no existe y el campo promete algo que no es.
- **Cambio mínimo P0 (sin migración):**
  - Al crear appointment/work order/estimate, resolver el titular actual del vehículo (`VehicleOwnership` activo primario) y usarlo como `customerId`; si no hay titular, usar el usuario del contexto pero **documentar el fallback**.
  - Agregar un comentario de contrato y un test que fije la semántica.
  - No cambiar el DTO público en P0.
- **P1-07** diseña e implementa `Customer` (tenant-scoped) con relación a vehículo y a `User`, y migra `customerId` con backfill.
- **Tests requeridos:** vehículo con owner → `customerId` = owner; sin owner → fallback documentado; no se acepta `customerId` arbitrario desde el body.
- **Criterios de aceptación:** ningún registro nuevo atribuye al staff como cliente sin que sea un fallback explícito y testeado.

---

### P0-07 — Resolver el drift de schema y los gates de base de datos

- **Hallazgo:** F-10 (parte P0) + `docs/plans/07-pilot-readiness-assessment.md` G2.
- **Owner:** DB-TL + BE-TL-1.
- **Evidencia:** `git status` → `M prisma/schema.prisma`; última migración `20261211120000_add_email_delivery_observability`; `docs/plans/07-pilot-readiness-assessment.md:106-108`.
- **Cambio requerido:**
  1. Mover el trabajo de subscriptions (`PlanFeature`, `Feature`, `Invoice`, campos nuevos de `Subscription`) a una rama/worktree separado. El piloto no lo necesita.
  2. `prisma migrate status` en staging: debe estar “up to date”.
  3. `prisma migrate deploy` debe ser no-op.
  4. Verificar índices parciales existentes en `pg_indexes` (`vehicle_ownerships_one_active_primary`, QR activo).
  5. Backup/PITR verificado con un restore real en base nueva.
  6. Readiness del healthcheck: `SELECT 1` cuando la DB no responde (hoy `app.service.ts` solo reporta configuración de mail).
- **Criterios de aceptación:** staging sin drift; restore probado; health degradado correctamente con la DB caída.
- **Riesgo:** migrar con drift puede generar una migración destructiva. **No ejecutar `db:migrate` hasta separar el trabajo.**

---

### P0-08 — Invalidación de caché de permisos por rol, no global

- **Hallazgo:** F-11 (parte P0).
- **Owner:** BE-TL-2.
- **Evidencia:** `src/modules/workshops/commands/create-role/create-role.handler.ts:100`; `src/common/cache/permission-cache.ts:15-19`; `src/common/authorization/role-cache-invalidator.service.ts:19-30`.
- **Problema:** crear un rol limpia toda la caché de permisos de todos los tenants; el patrón correcto (invalidar solo los miembros del rol) ya existe para update/delete.
- **Cambio requerido:** reemplazar `permissionCache.clear()` por `roleCacheInvalidator.invalidateWorkshopRole(role.id, workshopId)` y testear que no se invalida a un usuario ajeno.
- **Tests requeridos:** unit con spy de `invalidateWorkshopRole`; no se llama `clear()`; miembro de otro taller conserva su caché.
- **Criterios de aceptación:** ningún handler de tenant limpia la caché global.

---

### P0-09 — Gates operativos del piloto (G0–G4)

- **Owner:** PM (G0/G4) + BE-TL-1/FE-TL (G1/G3) + DB-TL (G2).
- **Fuente:** `docs/plans/07-pilot-readiness-assessment.md:121-136`.
- **G0 (PM):** alcance congelado, aceptación escrita de PR-8 (disputa fuera del piloto), runbook de soporte, SLA de disputas < 48 h, revisión legal/PII, kickoff con talleres.
- **G1 (BE/FE):** `CSRF_ORIGIN_ENFORCE=true` en staging, cookies/proxy verificados, checklist `docs/csrf-cors-rollout.md` §9, smoke de login/refresh/logout/mutación.
- **G2 (DB):** P0-07.
- **G3 (FE/BE):** E2E del journey real en navegador contra staging: login → check-in → cierre → invite → reclamo → historial. Playwright mínimo o guion manual firmado.
- **G4 (PM):** métricas SQL, planilla semanal, criterios go/no-go aprobados, dueño de soporte designado.
- **Criterios de aceptación:** acta de ejecución con resultados por paso y capturas.

---

## 7. Plan P1 — primeras 2–4 semanas del piloto

| Tarea | Hallazgo | Owner | Est. | Descripción y criterio de aceptación |
|---|---|---|---|---|
| P1-01 | F-05 | BE-TL-1 + DB-TL | M | **Spike de aislamiento defense-in-depth.** Probar RLS con rol de DB separado en una base de staging o documentar por qué no. Entregable: `docs/designs/tenant-isolation-rls.md` + decisión. Criterio: toda tabla de tenant tiene columna de tenant indexada y un invariante testeado. |
| P1-02 | F-08/F-09/F-19 | BE-TL-2 + DB-TL | M | **Diseño de preparación Organization (solo diseño).** Responsabilidades, cardinalidades, dedupe por CUIT entre Workshop/Dealership, y camino C+ → B. Entregable: `docs/designs/organization-readiness.md`. Criterio: ningún código de producción cambia; decisiones y triggers documentados. |
| P1-03 | F-13 | BE-TL-2 | M | **Consolidar autorización dispersa.** Extraer `isSuperAdmin` a un servicio, mover checks por `role.code` (`workshop-stats.handler.ts:24`, `vehicle-access.service.ts:337-342`) a permisos, y eliminar la réplica de cache key en `get-claim.handler.ts:153`. Criterio: un solo lugar define `super_admin` y la clave de caché. |
| P1-04 | F-18 | BE-TL-1 | S | Actualizar `ARCHITECTURE.md` a los módulos reales de `src/app.module.ts`. Criterio: no menciona módulos inexistentes. |
| P1-05 | F-17 | DB-TL | S | Agregar índice en `vehicle_mileages(recorded_by_workshop_member_id)` y evaluar `workshopId` denormalizado o vista de atribución. Criterio: migración aditiva, sin locks sobre tablas grandes. |
| P1-06 | F-04 (DB) | DB-TL | M | **Constraints compuestos** donde sea posible: `(id, workshop_id)` único en `appointments/work_orders/estimates/service_records/care_episodes` y FKs compuestas para `branch_id`, `appointment_id`, `work_order_id`. Si Prisma 6 no lo modela, documentar el SQL manual (patrón D-079). Criterio: la DB rechaza una referencia cruzada aunque el código la deje pasar. |
| P1-07 | F-07 completo | BE-TL-2 + DB-TL | L | **Modelo `Customer`.** Entidad tenant-scoped, relación con `User` y `Vehicle`, backfill de `customerId`, endpoints mínimos. Criterio: un cliente de un taller no es un usuario global ni un miembro del staff. |
| P1-08 | F-10 (billing) | DB-TL + BE-TL-2 | M | **Integración de plan/suscripción en autorización o decisión de no hacerlo.** Documentar si el plan gatea features. Criterio: si no se implementa, ADR-003 se actualiza para decir que el Nivel 3 no existe aún. |
| P1-09 | F-11 (store) | BE-TL-1 | S | **Caché de permisos compartida** si hay más de una instancia (Redis/Key Value). Criterio: una revocación se ve en todas las instancias dentro del TTL acordado. |
| P1-10 | F-12 | BE-TL-2 | M | **Asignación miembro↔sucursal.** Implementar `WorkshopMemberBranch` o eliminar `defaultBranchId` si no se usará. Criterio: no queda una columna sin write path. |
| P1-11 | F-20 | BE-TL-1 | S | **Auditoría y límite de la auto-asociación.** Auditar lookups y creación de episodios, mantener el throttle, y documentar que el claim exige verificación del dueño. Criterio: trazabilidad por `workshopId`/`userId` sin PII. |

---

## 8. Secuencia de PRs y dependencias

```
Semana 1
├─ PR-01  P0-02  Fix horarios de sucursal (S)          [BE-TL-1]
├─ PR-02  P0-01  Fix listados mantenimiento (M)        [BE-TL-1]
├─ PR-03  P0-03  Lifecycle taller (M)                  [BE-TL-1]
├─ PR-04  P0-08  Cache por rol (S)                     [BE-TL-2]
└─ PR-05  P0-07a Separar subscriptions + migrate status [DB-TL]

Semana 2
├─ PR-06  P0-04  Ids anidados en mantenimiento (M)     [BE-TL-1]
├─ PR-07  P0-05  Contrato VehicleAccess (M)            [BE-TL-2 + PM]
├─ PR-08  P0-06  Semántica customerId (M)              [BE-TL-2]
├─ PR-09  P0-07b Backup/restore + health DB (M)        [DB-TL]
└─ PR-10  P0-09  CSRF + E2E + gates (M/L)              [PM/FE/BE]

Semana 3
├─ PR-11..  P1-01..P1-11 según capacidad
└─ Acta go/no-go
```

**Reglas de merge:** cada PR trae su test de regresión; ningún PR P0 depende de un refactor P1; si un fix requiere un cambio de schema, lo revisa DB-TL antes de codificar.

---

## 9. Matriz de trazabilidad

| Hallazgo | Tarea P0 | Tarea P1 | Test de regresión | Documento |
|---|---|---|---|---|
| F-01 | P0-01 | — | Controller + E2E multi-tenant | Este plan |
| F-02 | P0-02 | — | Unit handler + controller | Este plan |
| F-03/F-16 | P0-03 | — | Context resolver + e2e | Este plan |
| F-04 | P0-04 | P1-06 | Unit por referencia + DB constraint | Este plan |
| F-05 | — | P1-01 | Invariantes por módulo | `tenant-isolation-rls.md` |
| F-06 | P0-05 | — | VehicleAccessService | Este plan |
| F-07 | P0-06 | P1-07 | Maintenance handler | `customer-model.md` |
| F-08/F-09/F-19 | — | P1-02 | No aplica (diseño) | `organization-readiness.md` |
| F-10 | P0-07 | P1-08 | `prisma migrate status` + restore | Runbook DB |
| F-11 | P0-08 | P1-09 | Cache invalidator | Este plan |
| F-12 | — | P1-10 | Handler miembro/sucursal | Este plan |
| F-13 | — | P1-03 | Authz helpers | Este plan |
| F-14/F-15 | — | — | Fuera de alcance (Fleet) | Auditoría §13 |
| F-17 | — | P1-05 | Índice en `pg_indexes` | Migración |
| F-18 | — | P1-04 | Revisión de docs | `ARCHITECTURE.md` |
| F-20 | — | P1-11 | Auditoría/throttle | Este plan |

---

## 10. Riesgos del plan

| Riesgo | Impacto | Probabilidad | Mitigación |
|---|---|---|---|
| Tocar autorización central durante el piloto | Alto | Media | Cambios P0 acotados a endpoints/servicios concretos; no refactor de `ContextResolver` más allá de lifecycle |
| Drift de schema aplicado por error | Alto | Media | P0-07a primero; `migrate status` en staging antes de cualquier `migrate deploy` |
| Fixes de mantenimiento rompen el panel personal del dueño | Medio | Media | Tests de los 4 contextos; mantener el camino `vehicleId` + access |
| P0-05 (VehicleAccess) se vuelve un rediseño | Medio | Alta | Alcance mínimo read/manage; permisos finos a P1 |
| P0-06 customerId sin modelo Customer | Medio | Alta | Fix mínimo sin migración + P1-07 completo |
| Falta de E2E real | Alto | Alta | G3 antes del día 1; si no hay Playwright, guion manual firmado |
| Backup no verificado | Alto | Media | G2 con restore real |
| Cambios FE por 403/404 nuevos | Bajo | Media | FE-TL define mapeo de errores y copy en el mismo sprint |

---

## 11. Criterios de salida (pilot go/no-go)

**GO técnico requiere todo lo siguiente:**

- [ ] F-01 y F-02 cerrados con test de regresión.
- [ ] F-03/F-16 cerrado: taller inactivo/borrado no opera.
- [ ] F-04 capa aplicación cerrado; P1-06 con dueño y fecha.
- [ ] F-06 con decisión firmada e implementada (o riesgo aceptado por escrito).
- [ ] F-07 con semántica corregida y P1-07 agendado.
- [ ] `prisma migrate status` limpio; `migrate deploy` no-op; backup/restore probado.
- [ ] CSRF/cookies enforceados en staging.
- [ ] E2E del journey ejecutado y firmado.
- [ ] Runbook, go/no-go y dueño de soporte aprobados.
- [ ] Suite completa verde + `tsc` de producción.
- [ ] Cero hallazgos CRÍTICOS abiertos; cero ALTO sin decisión firmada.

**NO-GO si:** hay drift sin resolver, no hay restore probado, CSRF está en log-only en staging, o un fix P0 no tiene test de regresión.

---

## 12. Anexo A — Checklist de PR para TLs

```markdown
## Hallazgo
F-XX (severidad) — referencia al plan 08 / tarea P0-XX

## Qué cambia
- ...

## Qué NO cambia
- Contratos públicos / tablas no relacionadas

## Test de regresión
- [ ] Test que falla sin el fix
- [ ] Test que pasa con el fix
- [ ] Suite completa verde

## Tenant safety
- [ ] Todo query nuevo filtra por tenant del contexto
- [ ] Todo id anidado se valida contra el tenant
- [ ] 404 para recursos de otro tenant (no revelar existencia)

## Riesgos / rollback
- ...
```

## 13. Anexo B — Datos de prueba sugeridos

Para los E2E de aislamiento, crear en staging:

- Taller A (owner A) con sucursal A1 y un turno/OT de un vehículo V.
- Taller B (owner B) con sucursal B1 y otro turno/OT.
- Concesionaria C (miembro sin permisos de taller) con acceso compartido a un vehículo V2.
- Usuario personal P, dueño de V3.
- Casos: A no ve B; C no lista A/B sin `vehicleId`; C ve V2 por access; P ve V3; taller inactivo no opera.

---

## 14. Fuera de alcance explícito (Fleet/P3)

- `Organization`, `OrganizationMember`, `OrganizationRole`.
- `Fleet`, `FleetVehicle`, `MaintenancePlan`.
- Administración organizacional de vehículos.
- Consolidación de RBAC Workshop/Dealership.
- Migración a la Alternativa B.
- RLS en producción (solo spike P1-01).

Estos puntos solo se abordan cuando exista una necesidad comercial validada y un cliente piloto de Fleet.
