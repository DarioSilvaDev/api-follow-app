# Aislamiento multi-tenant defense-in-depth: evaluación de RLS

> **Autor:** DB-TL (HCDV) · **Fecha:** 2026-12-21 · **Tarea:** P1-01 (hallazgo F-05) del plan `docs/plans/08-mvp-pilot-hardening-plan.md`.
> **Estado:** spike de diseño. **No implementa** RLS, roles, middleware, schema ni migraciones.
> **Base verificada:** rama `development`, HEAD `69dbc0c`; `prisma/schema.prisma` sin drift en HEAD; Prisma 6.19.3.

---

## 0. Resumen ejecutivo

**Recomendación:** no habilitar RLS en producción durante el piloto. En el piloto, el aislamiento defense-in-depth se logra con **scoping de tenant en la aplicación** (contexto + helpers de repositorio + tests E2E multi-tenant), y con los fixes P0 ya planificados (F-01/F-02/F-04) más los constraints compuestos de **P1-06**. RLS queda como **fase 2 post-piloto**, acotada a tablas privadas de `Workshop`/`Dealership`, con rol de runtime separado y `SET LOCAL` por transacción.

Razones principales:

1. **RLS por `workshop_id` rompería el historial cross-tenant legítimo.** `CareEpisode`, `WorkOrder`, `ServiceRecord`, `Estimate`, `Appointment`, `VehicleOwnership`, `VehicleAccess` y `VehicleMileage` están centradas en el vehículo: el dueño, otro taller y una concesionaria acceden al mismo vehículo por caminos distintos. Una política `workshop_id = current_tenant` dejaría invisible el historial del dueño y el de otros talleres.
2. **El costo operativo es alto para el piloto:** TODA consulta debería correr dentro de una transacción con `SET LOCAL`, el rol de runtime no puede ser owner de las tablas, y endpoints públicos por token, webhooks y el contexto `PLATFORM` necesitan bypass explícito. Hoy hay un solo `DATABASE_URL` contra el endpoint pooled de Neon y un único `PrismaService` global.
3. **RLS no reemplaza lo que falta:** no valida que `branchId`/`appointmentId`/`workOrderId` pertenezcan al taller ni al vehículo (eso son FKs compuestas, P1-06), ni la autorización de vehículos por ownership/share/permiso.

**Lo que sí conviene hacer ya:** cerrar los gaps de índice/columna de tenant detectados (§2), definir los invariantes por módulo (§6) y no dar por hecho que "el guard filtró".

---

## 1. Contexto verificado

| Aspecto | Estado actual (evidencia) |
|---|---|
| ORM / DB | Prisma 6.19.3 + PostgreSQL (`package.json`; `prisma/schema.prisma`) |
| Conexión | Un único `DATABASE_URL` (`src/config/envs.ts:118`); sin `directUrl`; el runtime usa el endpoint pooled de Neon (ver `docs/runbooks/db-backup-restore.md:60-62`) |
| Pool | Sin `connection_limit`/`pool_timeout` explícitos (`src/common/database/prisma.service.ts`; auditado como P-8 del plan 07) |
| Tenancy en DB | **No hay RLS, roles de app separados ni middleware de tenant** (grep de `withTenant`, `SET LOCAL`, `set_config`, `app.tenant`, `current_setting`: sin resultados) |
| Request context | `ContextResolver` resuelve `PERSONAL` / `WORKSHOP` / `DEALERSHIP` / `PLATFORM` desde headers (`src/common/context/services/context-resolver.service.ts`) |
| Async context | No hay `AsyncLocalStorage` ni CLS en `src/` |
| Raw SQL | 12 call sites de producción en `src/`; un `$queryRawUnsafe` en `src/common/authorization/vehicle-access.service.ts:624`; varios `$queryRaw` dentro de `$transaction` (locks `FOR UPDATE`) y cuatro fuera de transacción (healthcheck `app.service.ts:103`, `vehicle-access.service.ts:624`, `list-care-episodes.handler.ts:152`, `get-vehicle-history.handler.ts:153`) |
| Modelo de tenancy | Dos tenants reales (`Workshop` y `Dealership`, 1:1 vía `Workshop.dealershipId @unique`) + identidad global (`User`) + historial centrado en `Vehicle` |

**Conclusión de contexto:** "tenant" no es un concepto único en HCDV. Antes de RLS hay que decidir si el tenant es el taller, la concesionaria, ambos o una futura `Organization` (§8, D-A).

---

## 2. Inventario de tablas multi-tenant

Verificado sobre `prisma/schema.prisma` en HEAD. ✅ = índice que sirve al filtro por tenant; ❌ = sin índice.

### 2.1 Tenant directo: Workshop (`workshop_id`)

| Modelo (tabla) | Columna | Índice |
|---|---|---|
| WorkshopBranch (`workshop_branches`) | `workshop_id` | ✅ `@@index([workshopId])` |
| WorkshopRole (`workshop_roles`) | `workshop_id` | ✅ `@@unique([workshopId, code])` |
| WorkshopMember (`workshop_members`) | `workshop_id` | ✅ `@@unique([workshopId, userId])` |
| WorkshopInvitation (`workshop_invitations`) | `workshop_id` | ✅ `@@index([workshopId])` |
| WorkshopSpecialty (`workshop_specialties`) | `workshop_id` | ✅ `@@unique([workshopId, specialtyId])` |
| WorkshopAuditLog (`workshop_audit_logs`) | `workshop_id` | ✅ `@@index([workshopId, createdAt])` |
| WorkshopProfileChange (`workshop_profile_changes`) | `workshop_id` | ✅ `@@index([workshopId, changedAt])` |
| Subscription (`subscriptions`) | `workshop_id` | ✅ `@@index([workshopId])` |
| Appointment (`appointments`) | `workshop_id` | ✅ `@@index([workshopId])` |
| WorkOrder (`work_orders`) | `workshop_id` | ✅ `@@index([workshopId])` |
| Estimate (`estimates`) | `workshop_id` | ✅ `@@index([workshopId])` |
| ServiceRecord (`service_records`) | `workshop_id` | ✅ `@@index([workshopId])` |
| CareEpisode (`care_episodes`) | `workshop_id` **nullable** | ✅ `@@index([workshopId, createdAt])`, `@@index([workshopId, source, verification])` |
| VehicleClaimInvite (`vehicle_claim_invites`) | `workshop_id` | ✅ `@@index([workshopId, createdAt])` |
| EmailMessage (`email_messages`) | `workshop_id` nullable, solo correlación (sin FK) | ✅ `@@index([workshopId, createdAt])` |

### 2.2 Tenant directo: Dealership (`dealership_id`)

| Modelo (tabla) | Columna | Índice |
|---|---|---|
| DealershipRole (`dealership_roles`) | `dealership_id` | ✅ `@@unique([dealershipId, code])` |
| DealershipMember (`dealership_members`) | `dealership_id` | ✅ `@@unique([dealershipId, userId])` |
| DealershipInvitation (`dealership_invitations`) | `dealership_id` | ✅ `@@index([dealershipId])` |
| VehicleOwnership (`vehicle_ownerships`) | `dealership_id` | ✅ `@@index([dealershipId, endsAt])` |
| VehicleMileage (`vehicle_mileages`) | `recorded_by_dealership_id` / `recorded_by_dealership_member_id` | ✅ ambos indexados |
| VehicleTransfer (`vehicle_transfers`) | `from_dealership_id` / `to_dealership_id` | ✅ ambos indexados |
| VehicleTransferQr (`vehicle_transfer_qrs`) | `created_by_dealership_id` / `consumed_by_dealership_id` | ✅ ambos indexados |
| VehicleAuditLog (`vehicle_audit_logs`) | `dealership_id` | ❌ solo `@@index([vehicleId, createdAt])` |
| EmailMessage (`email_messages`) | `dealership_id` (correlación, sin FK) | ❌ |

`Workshop.dealershipId` es `@unique`: la relación taller↔concesionaria es 1:1 (F-09, P1-02).

### 2.3 Hijas sin columna de tenant propia (tenant vía FK)

| Modelo (tabla) | Padre con tenant | Índice del FK |
|---|---|---|
| BusinessHour / BusinessHourException | `branch_id` → WorkshopBranch | ✅ `@@unique([branchId, weekday])` / `@@unique([branchId, date])` |
| CareEpisodeAttachment | `care_episode_id` | ✅ `@@index([careEpisodeId, phase])` |
| CareEpisodeServiceType | `care_episode_id` | ✅ `@@index([careEpisodeId])` |
| WorkOrderItem | `work_order_id` | ✅ `@@index([workOrderId])` |
| EstimateItem / EstimateDecision | `estimate_id` | ✅ `@@index([estimateId])` / `@@index([estimateId, decidedAt])` |
| VehicleClaimAttempt | `invite_id` | ✅ `@@index([inviteId, createdAt])` |
| WorkshopRolePermission | `role_id` → WorkshopRole | ✅ `@@unique([roleId, permissionId])` |
| DealershipRolePermission | `role_id` → DealershipRole | ✅ `@@unique([roleId, permissionId])` |

Una política RLS en estas tablas exige `EXISTS (SELECT 1 FROM padre WHERE padre.id = hija.fk AND padre.tenant = ...)`: más costo y más superficie de error que una columna directa.

### 2.4 Centradas en vehículo (cross-tenant por diseño)

`Vehicle`, `VehiclePhoto`, `VehicleDocument`, `VehicleOwnership`, `VehicleTransfer`, `VehicleTransferQr`, `VehicleTransferEvent`, `VehicleAccess`, `VehicleAccessPermission`, `VehicleShare`, `VehicleSharePermission`, `VehicleMileage`, `VehicleAuditLog`, `VehicleOwnerContact`, `VehicleClaimInvite`, `VehicleClaimAttempt`, `VehicleClaimDispute`, `CareEpisode` (dual vehículo/taller), `Appointment`, `WorkOrder`, `Estimate`, `ServiceRecord` (dual vehículo/taller).

**No tienen un tenant único.** El acceso legítimo se define por ownership, share, acceso vigente, membresía de taller o asociación taller-vehículo (`vehicle-access.service.ts`), no por una columna. `VehicleMileage` ni siquiera tiene `workshop_id`: solo `recorded_by_workshop_member_id`, y ese FK **no está indexado** (lo cubre P1-05).

### 2.5 Globales, por token o de correlación (sin tenant)

- **Identidad global:** `User`, `UserMfa`, `UserCredential`, `UserSession`, `LoginHistory`, `ImpersonationSession`, `EmailVerification`, `PasswordReset`, `ApiKey`, `OauthAccount`, `SystemRole`, `SystemRoleAssignment`, `SystemRolePermission`, `UserInvitation`, `Permission`.
- **Catálogos:** `Plan`, `PlanPermission`, `Specialty`, `ServiceType`, `ServiceTypeSpecialty`, `VehicleBrand`, `VehicleModel`, `VehicleVersion`.
- **Raíces de tenant:** `Workshop`, `Dealership` (no tienen columna de tenant: son el tenant).
- **Públicas por token:** `VehicleShare.token`, `VehicleTransferQr.token`, `VehicleClaimInvite.tokenHash`, `WorkshopInvitation.token`, `DealershipInvitation.token`, `UserInvitation.tokenHash`.
- **Correlación/observabilidad:** `EmailMessage`, `EmailWebhookEvent` (`svixId`, firmado por el proveedor).

### 2.6 Hallazgos del inventario contra el criterio de P1-01

> Criterio del plan: "toda tabla de tenant tiene columna de tenant indexada y un invariante testeado".

1. Todas las columnas **directas** de Workshop ya están indexadas. Faltan índices en dos de Dealership: `vehicle_audit_logs.dealership_id` y `email_messages.dealership_id`.
2. `care_episodes.workshop_id` es **nullable** por diseño (episodios de origen dueño): "tabla de tenant" es una verdad parcial.
3. Las hijas (§2.3) no tienen columna directa: cumplen el criterio solo por join al padre o si se decide denormalizar.
4. `vehicle_mileages.recorded_by_workshop_member_id` sin índice (P1-05) impide cualquier filtro de tenant eficiente por esa vía.

> Nota de alcance: el inventario refleja `HEAD 69dbc0c` al 2026-12-21. El working tree es compartido con otros workstreams (P1-05/P1-06 en curso); sus cambios no se incorporan acá.


---

## 3. Opciones evaluadas

### Opción A — RLS en PostgreSQL con rol de DB separado

Rol `hcdv_app` (NOSUPERUSER, NOBYPASSRLS, sin ownership), `ENABLE` + `FORCE ROW LEVEL SECURITY`, políticas `USING`/`WITH CHECK` por tabla, `SET LOCAL app.*` por transacción.

**Pros**
- Barrera real en la última capa: un handler sin `where` devuelve 0 filas en vez de datos ajenos; cubre también SQL raw que corra en la misma transacción.
- Independiente de que el desarrollador recuerde filtrar; complementa guards y helpers.
- Los índices de tenant existentes hacen que el predicado no deba degradar los planes.

**Contras (contexto HCDV)**
- Exige un cambio de rol/credenciales en Neon y que las migraciones sigan corriendo como owner; policies en SQL manual (patrón D-079), invisibles al schema de Prisma.
- Obliga a que todo request corra dentro de una transacción (para `SET LOCAL`), con impacto en pool, latencia y en los `$transaction` anidados que ya existen en handlers (`close-care-episode`, `check-in`, `convert-estimate`, `record-mileage`, `correct-vin`, etc.).
- Modelar el historial cross-tenant exige políticas por ownership/access que duplican en SQL la lógica de `VehicleAccessService`; un RLS solo-workshop rompe lecturas legítimas.
- Endpoints públicos por token, webhooks, `PLATFORM` y jobs necesitan bypass explícito (rol aparte o setting), con auditoría.
- No valida FKs cruzadas entre tenants: un `appointment.branch_id` de otro taller puede seguir existiendo.
- Debugging: consultas que "misteriosamente" devuelven vacío si el tenant no se setea.
- `prisma migrate reset/dev` y seed requieren setup local del rol y policies (shadow DB).

### Opción B — Middleware de tenant en la aplicación (ALS + scoping)

Interceptor/guard que toma el `CurrentContext`, lo guarda en `AsyncLocalStorage`, y el acceso a datos pasa por un helper (`TenantScope`) o extensión de Prisma que: (a) exige tenant en modelos tenant-private; (b) agrega `workshopId`/`dealershipId` al `where`; (c) deja pasar modelos globales/vehicle-centric solo por servicios de autorización explícitos.

**Pros**
- Sin cambios de DB, roles, pooling ni transacciones: funciona hoy con Neon pooled y Prisma 6.19.3.
- Puede modelar el dominio real (taller, concesionaria, personal, plataforma, vehículo compartido) sin meterlo en SQL.
- Rollback y testeo simples; se puede aplicar módulo por módulo y medir.
- Prisma documenta el patrón de extensión por request para RLS-like scoping (client extensions con `$allOperations` y cliente extendido por request).

**Contras**
- Sigue siendo aplicación: raw SQL y código nuevo pueden saltearlo si no hay gates.
- Inyectar filtros automáticamente puede romper queries legítimas (historial del dueño, panel concesionaria) si no hay allowlist por modelo/operación.
- `findUnique({ where: { id } })` no se puede scopear sin reescribir a `findFirst({ where: { id, workshopId } })`.
- No protege ante un bug en el propio middleware; requiere tests de la capa.

### Opción C — Ambas (RLS acotada + scoping de app)

**Pros**
- Defensa en profundidad real: la app da mensajes/404 correctos y RLS es la red final para tablas privadas.
- Permite empezar por B y agregar A después sin rehacer lo de B.

**Contras**
- Suma la complejidad de A a la de B; requiere resolver antes las decisiones de §8.
- Dos lugares donde definir el tenant; puede haber divergencia si no hay un único helper.

### Comparación

| Criterio | A (RLS) | B (App) | C (Ambas) |
|---|---|---|---|
| Barrera última | Alta | Media | Alta |
| Esfuerzo en el piloto | Alto | Medio | Alto |
| Compatible con pooling actual | Requiere verificación | Sí | Requiere verificación |
| Historial cross-tenant | Requiere políticas complejas | Natural | Complejas por tabla |
| Endpoints públicos/webhooks | Bypass explícito | Explícito | Bypass explícito |
| Riesgo de romper producto | Alto | Medio | Alto |
| Testeable en CI | Sí (DB) | Sí (e2e/unit) | Sí |

---

## 4. Cómo se setearía el tenant con Prisma

### 4.1 Regla de oro: `SET LOCAL`, nunca `SET` de sesión

Con el endpoint pooled de Neon, una conexión se reutiliza entre requests. Un `SET app.workshop_id = ...` de sesión se filtra al siguiente request que use esa conexión. `SET LOCAL` (o `set_config(..., true)`) vive solo hasta el final de la transacción y es la única forma segura.

```ts
// Patrón de base: el tenant se setea dentro de la misma transacción que usa las queries.
await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT set_config('app.workshop_id', ${workshopId}, true)`;
  // todas las queries del request usan tx, no this.prisma
  return tx.branch.findMany({ where: { workshopId } });
}, { timeout: 10_000 });
```

Política SQL correspondiente (ejemplo, `workshop_branches`):

```sql
ALTER TABLE workshop_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE workshop_branches FORCE ROW LEVEL SECURITY; -- el owner también queda sujeto

CREATE POLICY tenant_isolation ON workshop_branches
  USING (workshop_id = nullif(current_setting('app.workshop_id', true), '')::uuid)
  WITH CHECK (workshop_id = nullif(current_setting('app.workshop_id', true), '')::uuid);
```

`current_setting(..., true)` devuelve NULL si no se setea → la política deniega (fail closed).

### 4.2 Alternativas de integración con Prisma

| Mecanismo | Cómo | Riesgo |
|---|---|---|
| **Transacción por request + ALS** | Un interceptor abre `$transaction`, setea tenant, guarda `tx` en `AsyncLocalStorage`; `PrismaService` enruta a `tx` si existe | Los `$transaction` de los handlers deben reusar la tx activa (no abrir otra): `Prisma.TransactionClient` no expone `$transaction`; si el proxy abre una nueva, pierde el `SET LOCAL`. Timeout default de 5 s (configurable) en transacciones interactivas |
| **Extensión por query** | `$extends({ query: { $allOperations(...) { return prisma.$transaction([setTenant, query(args)]) } } })` | Cada query se vuelve una transacción de 2 sentencias; overhead alto; el cliente extendido debe ser por request (documentado por Prisma para RLS) |
| **Extensión con filtro inyectado (Opción B)** | `$allOperations` agrega `where.workshopId` según contexto/modelo | No es barrera de DB; hay que allowlistear modelos y manejar `findUnique` |

Para el piloto, el único mecanismo razonable de RLS sería el primero; el segundo solo como spike.

### 4.3 Pooling

- `SET LOCAL` es seguro con transaction pooling; `SET` de sesión no.
- La transacción por request retiene una conexión durante todo el request: con el pool actual sin `connection_limit` (P-8), puede agotarse bajo carga. Antes de implementar hay que fijar `connection_limit`, timeouts y medir.
- El modo exacto del pooler de Neon debe verificarse en staging (no asumirlo): si no es transaction pooling, cambian los riesgos.
- Migraciones y tareas admin deben usar conexión directa (hoy no hay `directUrl`; ver D-G).

### 4.4 Raw SQL

RLS no protege las queries raw que corran **fuera** de la transacción con tenant: se saltean el `SET LOCAL` y, con el rol de app, fallarían cerradas (denegadas) o abiertas si el rol tiene bypass. Call sites relevantes:

- `vehicle-access.service.ts:624` (`$queryRawUnsafe`, fuera de tx).
- `list-care-episodes.handler.ts:152` y `get-vehicle-history.handler.ts:153` (`$queryRaw`, fuera de tx).
- `$queryRaw` con `FOR UPDATE` dentro de `$transaction` (close/attach/convert/record-mileage/correct-vin/estimate-gate): heredarían el tenant si la tx es la del request.

Gate necesario: ninguna query raw fuera del helper de tenant.

### 4.5 Roles, migraciones y bootstrap

- El rol de app **no debe ser owner** de las tablas ni tener `BYPASSRLS`; si fuera owner, `FORCE ROW LEVEL SECURITY` es obligatorio.
- `CREATE ROLE`/`GRANT` conviene administrarlos fuera de `prisma migrate` (el shadow DB de `migrate dev` no debería crear roles). Las policies sí pueden ir en migraciones SQL manuales (patrón D-079).
- El `ContextResolver` corre **antes** de conocer el tenant (busca membresía del usuario). Sus tablas (`users`, `workshop_members`, `dealership_members`, `system_role_assignments`) deben quedar globales o bajo un modo bootstrap explícito.
- `prisma migrate reset` + seed deben seguir funcionando: el seed corre como owner (bypass) o necesita el rol y políticas creadas en orden.

---

## 5. Tablas donde RLS no aplica (y por qué)

| Grupo | Tablas | Por qué no RLS |
|---|---|---|
| Identidad global | `users` y tablas de auth/sesión/credenciales, `system_roles*`, `permissions`, `user_invitations` | Un usuario pertenece a varios tenants; el login no tiene tenant. Un RLS acá rompe autenticación |
| Catálogos | `plans`, `plan_permissions`, `specialties`, `service_types*`, `vehicle_brands/models/versions` | Datos compartidos de solo lectura; sin dueño de tenant |
| Raíces | `workshops`, `dealerships` | Son el tenant; se acceden por membresía o admin |
| Vehicle-centric | `vehicles`, `vehicle_ownerships`, `vehicle_accesses`, `vehicle_shares`, `vehicle_mileages`, `vehicle_transfers*`, `vehicle_owner_contacts`, `vehicle_audit_logs`, `vehicle_claim*`, y el lado vehículo de `care_episodes`/`appointments`/`work_orders`/`estimates`/`service_records` | El acceso es por ownership/share/permiso/asociación, no por tenant. Una política de taller rompe al dueño y a otros talleres; una de ownership duplica en SQL `VehicleAccessService` (y cambia con cada regla de negocio) |
| Públicas por token | `vehicle_shares`, `vehicle_transfer_qrs`, `vehicle_claim_invites` (lado público), invitaciones | No hay JWT/contexto: el tenant recién se conoce después del lookup del token. RLS exigiría un rol bypass o un setting post-lookup |
| Correlación | `email_messages`, `email_webhook_events` | Sin FK de tenant y con procesamiento de webhooks sin contexto; el tenant es solo un id de correlación |
| Plataforma | Cualquier tabla bajo contexto `PLATFORM` (`super_admin`/`admin`/`support`) | Necesita bypass explícito y auditado, no una política de tenant |

**Límite importante:** aun con RLS, una FK puede apuntar a una fila de otro tenant (`appointments.branch_id` → sucursal de B). RLS no valida el destino de la FK. Eso lo resuelve P1-06 (unique/FK compuestas).

---

## 6. Invariantes testeables por módulo y criterios de aceptación

### 6.1 Invariantes (aplican con o sin RLS)

| Módulo | Invariante | Test mínimo |
|---|---|---|
| maintenance | En contexto WORKSHOP A, ninguna respuesta 2xx de listados/creates/updates contiene ids de B; ids anidados (`branchId`, `appointmentId`, `workOrderId`, `performedByMemberId`) de B → 404 y sin escritura | Controller unit (4 contextos × endpoints) + E2E con talleres A/B, concesionaria C y personal P |
| workshops | `GET/PATCH/DELETE /workshops/:id` y sucursales/roles/miembros/horarios de B desde A → 404; `set-business-hours` con `branchId` de B → 404 y sin `deleteMany` | Unit handler + controller |
| care-episodes | Un taller A no puede cerrar/editar un episodio de B → 404; el dueño P sigue viendo su historial (incluido `workshop_id` null o de otro taller) | Unit + E2E de historial |
| vehicles/vehicle-access | Sin ownership/share/acceso vigente no hay lectura; acceso sin permiso `read`/`manage` → 403; taller B sin asociación al vehículo → 403 | Unit de `VehicleAccessService` + E2E |
| dealerships | Un miembro de C no lista roles/miembros/invitaciones de otra concesionaria; operar sobre vehículo compartido sigue funcionando | E2E |
| administration | Solo `PLATFORM` con permiso explícito puede listar datos de todos; el bypass queda auditado | E2E + spy de audit |
| auth/global | Ningún flujo de login/refresh/contexto depende de un tenant seteado | E2E de auth |

### 6.2 Invariante de DB (si se implementa RLS)

```sql
BEGIN;
SELECT set_config('app.workshop_id', '<taller-A>', true);
SELECT count(*) FROM appointments WHERE workshop_id = '<taller-B>'; -- debe ser 0
INSERT INTO appointments (..., workshop_id) VALUES (..., '<taller-B>'); -- debe fallar por policy
COMMIT;
-- sin set_config: toda consulta a tablas con policy devuelve 0 filas
```

Más un test de concurrencia con dos transacciones intercaladas A/B (100 iteraciones) que verifique que el tenant no se filtra entre conexiones.

### 6.3 Criterios de aceptación para una implementación futura

1. Rol runtime no owner, `NOSUPERUSER`, `NOBYPASSRLS`; verificado con `pg_roles`.
2. `relrowsecurity` y `relforcerowsecurity` en `true` para una lista cerrada de tablas acordada.
3. Toda tabla con policy tiene columna de tenant directa (`NOT NULL` salvo excepción documentada) e índice.
4. Un único helper de tenant (`withTenant`); gate de revisión: ningún `SET` de sesión y ninguna query raw fuera del helper.
5. Bypasses enumerados y testeados: `PLATFORM`, endpoints públicos por token, webhooks. Cada bypass audita quién y por qué.
6. Sin tenant seteado = deny (test explícito).
7. Test de concurrencia A/B sin fuga.
8. Suite completa verde + `tsc`; migración SQL manual idempotente documentada (D-079).
9. Presupuesto de performance acordado y medido en staging con datos representativos (p95).
10. Sin cambio de contrato público no documentado.

---

## 7. Recomendación por fases

**Fase 0 — Piloto (ahora):**
- Completar P0-01/P0-02/P0-03/P0-04 (fixes de aplicación) y P1-06 (constraints compuestos).
- Definir helpers de tenant por módulo y los invariantes de §6.1 con E2E multi-tenant (A/B/C/P).
- Agregar los índices faltantes de §2.6 (aditivos): `vehicle_audit_logs.dealership_id`, `email_messages.dealership_id`; `vehicle_mileages.recorded_by_workshop_member_id` va con P1-05.
- **No habilitar RLS en producción.**

**Fase 1 — Post-piloto (spike en staging):**
- Rol `hcdv_app` + RLS solo en tablas privadas de Workshop/Dealership de una lista cerrada (p. ej. `workshop_branches`, `workshop_roles`, `workshop_members`, `workshop_invitations`, `workshop_audit_logs`, `workshop_profile_changes`, `subscriptions`, `business_hours*`, `dealership_roles`, `dealership_members`, `dealership_invitations`).
- Helper de transacción por request + ALS; medir latencia y pool.
- Dejar fuera `care_episodes`, `appointments`, `work_orders`, `estimates`, `service_records` y todo lo vehicle-centric hasta que exista política de dominio aprobada.

**Fase 2 — Evaluar extensión:**
- Solo con evidencia (test de fuga que RLS habría evitado) y presupuesto de performance.
- Revisar al introducir `Organization`/Fleet: ahí el tenant de RLS sería la organización, no el taller (implica columna nueva y migración).

---

## 8. Decisiones abiertas

| ID | Decisión | Dueño | Bloquea |
|---|---|---|---|
| D-A | Cuál es el tenant de RLS: `Workshop`, `Dealership`, ambos o `Organization` futura | Tech Lead + PM | Todo el diseño |
| D-B | ¿Se acepta el costo de una transacción por request (pool, latencia, timeouts)? | Tech Lead | Opción A/C |
| D-C | ¿RLS sobre tablas vehicle-centric con políticas de ownership/access, o solo app? | Tech Lead + Security | Alcance de A |
| D-D | Mecanismo de bypass (rol separado vs setting `app.bypass`) y su auditoría | Security + Tech Lead | Endpoints públicos, PLATFORM, webhooks |
| D-E | ¿Se denormaliza `workshop_id` en hijas/`vehicle_mileages` para hacer RLS viable? | DB-TL + Tech Lead | Políticas en hijas |
| D-F | Administración de roles/credenciales de DB en Neon (quién, rotación, entornos) | Ops/Security | Implementación A |
| D-G | ¿Agregar `directUrl` para migraciones? | DB-TL | Migraciones con pooler |
| D-H | `connection_limit`, timeouts de transacción y política de requests largos | Tech Lead + DB-TL | Performance |
| D-I | Endpoints públicos por token: ¿rol bypass dedicado o set de tenant post-lookup? | Tech Lead | A |
| D-J | Lista cerrada de tablas para la primera fase de RLS | Tech Lead + DB-TL | Implementación |
| D-K | ¿Se acepta por escrito que el piloto corre sin RLS (riesgo residual)? | PM + Tech Lead | Go/no-go |

---

## 9. Evidencia consultada

- `docs/plans/08-mvp-pilot-hardening-plan.md` §P1-01, §F-05, §14.
- `prisma/schema.prisma` (modelos, índices y FKs citados en §2).
- `src/common/context/services/context-resolver.service.ts` (4 contextos).
- `src/common/authorization/vehicle-access.service.ts:611-643` (asociación taller-vehículo y `$queryRawUnsafe`).
- `src/common/database/prisma.service.ts` (cliente mínimo, sin pool config).
- `src/config/envs.ts:118` (único `DATABASE_URL`).
- `docs/runbooks/db-backup-restore.md:60-62` (endpoint pooled en runtime; conexión directa para dump/restore).
- `prisma/migrations/` (sin `CREATE ROLE`/`POLICY`; convención de SQL manual: D-079).
