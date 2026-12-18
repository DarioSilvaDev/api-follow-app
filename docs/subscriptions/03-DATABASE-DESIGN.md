# 03 — Diseño de base de datos: planes, suscripciones y cobro

> **Proyecto:** Autentia (HCDV) · **Autor:** Database Architect · **Estado:** FINAL · **Fecha:** 2026-12-18
> **Contrato vinculante:** `06-DECISION-LOG.md`. Este documento traduce D-01…D-28 y O-01…O-20 a persistencia; no reabre decisiones.
> **Alcance:** diseño únicamente. No se modificó schema, migraciones, código ni datos.
> **Fuentes inspeccionadas:** `prisma/schema.prisma`, `prisma/migrations/`, `prisma/seed.ts`, `src/modules/administration/commands/delete-permission/`, borrador 03 y revisiones cruzadas 01–04.

---

## 0. Resumen ejecutivo

El diseño **conserva y extiende** `Plan` y `Subscription`; no reemplaza el núcleo existente. Separa tres conceptos que antes se confundían: **capacidad del producto** (`Feature`/`PlanFeature`), **contrato comercial** (`Subscription` + `SubscriptionEvent`) y **cobro** (`Invoice` → `Payment` → `BillingWebhookEvent`).

**Conjunto final de tablas (9):**

| Tabla | Dueño | Propósito | Mutabilidad |
|---|---|---|---|
| `features` | Plataforma | Catálogo de capacidades y límites | Mutable (catálogo) |
| `plan_features` | Plataforma | Plan ↔ feature con `limit_value` | Mutable (catálogo) |
| `plans` | Plataforma | Producto comercial (precio, periodicidad) | Mutable (catálogo) |
| `subscriptions` | Taller | Contrato vigente del taller | Estado actual mutable |
| `subscription_events` | Taller | Historial append-only de la suscripción | Inmutable |
| `invoices` | Taller | Intención de cobro por período + comprobante interno | Estado/checkout mutable; importes inmutables |
| `payments` | Taller | Hecho financiero reportado por el proveedor | Inmutable salvo estado monotónico y correlación |
| `billing_webhook_events` | Plataforma | Inbox idempotente de webhooks | `outcome`/`processed_at` mutables |
| `billing_audit_logs` | Plataforma | Auditoría de acciones administrativas de billing | Inmutable |

`plan_permissions` queda como tabla legada hasta la fase M3 (contract), cuando se elimina. `billing_profiles` se posterga (§3.11).

**Invariantes que la base garantiza:**

1. Como máximo **una suscripción corriente por taller**: índice único parcial `WHERE status IN ('trial','active','past_due','suspended')` (D-14).
2. **Una factura vigente por período de suscripción**: único parcial `(subscription_id, period_start) WHERE status <> 'void'`.
3. **Un pago aprobado por factura**: único parcial `(invoice_id) WHERE kind='payment' AND status='approved'`.
4. **Idempotencia de webhooks y pagos**: `UNIQUE(provider, provider_event_id)` y `UNIQUE(provider, provider_payment_id)`.
5. **La historia de cobro no se borra**: FKs `RESTRICT` en toda la cadena financiera (D-20).
6. **Una sola fuente de límites**: `PlanFeature.limitValue`; `Plan.max*` queda deprecada (D-17/O-19).

**Convenciones de valor:** dinero `Decimal(12,2)` + `CHAR(3)` ISO-4217; instantes `timestamptz(6)`; períodos semiabiertos `[start, end)`; cálculo calendario en `America/Argentina/Buenos_Aires`; enums Prisma para máquinas de estado y strings catalogados para tipos de evento y proveedor (D-19, D-26).

---

## 1. Auditoría del esquema actual y mapeo

### 1.1 Evidencia verificada en el repo

- `Plan`, `Subscription` y `PlanPermission` viven en `prisma/schema.prisma:626-669`.
- `SubscriptionStatus` = `trial | active | suspended | cancelled | expired` (`schema.prisma:1298-1304`). **No existe `past_due`.**
- `Subscription` tiene `starts_at`/`ends_at` como `DATE`, `created_at` como `TIMESTAMP(3)` sin zona horaria, índices por `status` y `workshop_id`, y **no** tiene unicidad por taller, período, snapshot de plan, historial ni `updated_at`.
- FKs actuales (`20260725040000_add_ondelete_strategies/migration.sql:34-39`): `subscriptions.workshop_id → workshops` **`ON DELETE CASCADE`**; `subscriptions.plan_id → plans` **`RESTRICT`**.
- `Plan` no tiene `createdAt/updatedAt`, moneda ni periodicidad; sus columnas en PostgreSQL son camelCase (`"maxMembers"`, `"monthlyPrice"`, `"isActive"`) porque se crearon sin `@map` (`20260708192754_init/migration.sql:356-369`).
- `PlanPermission` ata `Plan` con `Permission`, que es un permiso de seguridad (`schema.prisma:377-394, 659-669`).
- `prisma/seed.ts` no siembra planes ni suscripciones; sólo define el permiso `subscription.manage` (`seed.ts:477-481`), sin asignarlo a ningún rol de taller.
- `src/` no usa `Plan`, `Subscription` ni precios. La única referencia a `PlanPermission` está en `delete-permission.handler.ts:31,47` (`_count.planPermissions` y mensaje de conflicto).
- `Workshop` tiene `legalName`, `taxId @unique`, `email`, `isActive`, `deletedAt` (`schema.prisma:214-249`); su borrado es **soft-delete** (baja lógica), no `DELETE`.
- Precedentes reutilizados: índice único parcial `vehicle_ownerships_one_active_primary` (`20261007140000_vehicle_ownerships_unique_active_primary`) y auditoría con `actor_user_id` `SET NULL` + JSONB (`20261208150000_workshop_audit_log`).

### 1.2 Supuesto sobre datos existentes

El repo no tiene datos, pero **un entorno desplegado podría tener filas manuales**. No se asume vacío: la migración mide, respalda y se diseña para datos preexistentes (M0).

### 1.3 Mapeo elemento actual → destino

| Elemento actual | Destino | Detalle |
|---|---|---|
| `Plan` | **Conservar y extender** | `currency`, `trial_days`, `is_sellable`, `sort_order`, timestamps; `max*` deprecadas (D-17) y eliminadas en M3. |
| `Plan.maxMembers/maxBranches/maxVehicles` | **Deprecar** | Se backfillean a `PlanFeature.limitValue`; únicas fuentes nuevas son `limit.branches/members/vehicles`. |
| `PlanPermission` | **Deprecar y eliminar en M3** | Se backfillea a `Feature`/`PlanFeature`; el handler de administración se actualiza en M2 (D-12). |
| `Permission` | **Conservar** | Sigue siendo RBAC (rol → permiso). No se mezcla con features. |
| `Subscription` | **Conservar y rediseñar** | Snapshot de plan/precio, intervalo, período, trial, gracia, cancelación, estado `past_due`. |
| `Subscription.starts_at/ends_at` (`DATE`) | **Reemplazar y eliminar en M3** | Nuevas columnas `started_at`, `current_period_start/end` (`timestamptz(6)`); las viejas se conservan hasta M3. |
| `Subscription.created_at` (`TIMESTAMP(3)`) | **Migrar tipo** | A `timestamptz(6)` interpretando el valor existente como UTC (`USING created_at AT TIME ZONE 'UTC'`). |
| `SubscriptionStatus` | **Extender** | `ALTER TYPE ... ADD VALUE 'past_due'` en migración separada (D-13). |
| FK `Subscription.workshop` | **Cambiar `CASCADE` → `RESTRICT`** | La historia de cobro no desaparece al borrar un taller; el soft-delete sigue funcionando (D-20). |
| FK `Subscription.plan` | **Conservar `RESTRICT`** | Un plan contratado no se borra; se desactiva con `is_active=false`. |
| Índices `subscriptions_status_idx`, `subscriptions_workshop_id_idx` | **Reemplazar** | Cubiertos por índices compuestos; se eliminan en M3. |

---

## 2. Modelo entidad-relación final

### 2.1 Diagrama

```mermaid
erDiagram
    WORKSHOP ||--o{ SUBSCRIPTION : "contrata (máx. 1 vigente)"
    PLAN ||--o{ SUBSCRIPTION : "define"
    PLAN ||--o{ PLAN_FEATURE : "incluye"
    FEATURE ||--o{ PLAN_FEATURE : "habilitada en"
    PLAN ||--o{ INVOICE : "factura de"
    SUBSCRIPTION |o--o{ INVOICE : "período de"
    INVOICE |o--o{ PAYMENT : "cobrada por"
    PAYMENT |o--o{ PAYMENT : "reversa de"
    PAYMENT |o--o{ BILLING_WEBHOOK_EVENT : "correlaciona"
    SUBSCRIPTION ||--o{ SUBSCRIPTION_EVENT : "historial"
    WORKSHOP ||--o{ SUBSCRIPTION_EVENT : "tenant"
    WORKSHOP ||--o{ INVOICE : "tenant"
    WORKSHOP |o--o{ PAYMENT : "tenant (nullable)"
    USER |o--o{ SUBSCRIPTION_EVENT : "actor"
    USER |o--o{ BILLING_AUDIT_LOG : "actor"
    WORKSHOP |o--o{ BILLING_AUDIT_LOG : "tenant"
```

`PLAN_PERMISSION` no se dibuja: es legado hasta M3. `BILLING_PROFILE` no se dibuja: postergada (§3.11).

### 2.2 Relaciones que se agregan a modelos existentes

```prisma
// Workshop (además de "subscriptions Subscription[]" existente)
subscriptionEvents SubscriptionEvent[]
invoices           Invoice[]
payments           Payment[]
billingAuditLogs   BillingAuditLog[]

// User
subscriptionEvents SubscriptionEvent[]
billingAuditLogs   BillingAuditLog[]
```

### 2.3 Catálogo de relaciones (FKs)

| FK | Cardinalidad | onDelete | onUpdate | Justificación |
|---|---|---|---|---|
| `Subscription.workshopId → Workshop.id` | N:1 (histórico; máx. 1 corriente) | **Restrict** | Cascade | El taller se borra lógicamente (`deletedAt`); la historia de cobro no se borra (D-20) |
| `Subscription.planId → Plan.id` | N:1 | **Restrict** | Cascade | Un plan contratado no se borra; se desactiva |
| `SubscriptionEvent.subscriptionId → Subscription.id` | N:1 | **Restrict** | Cascade | Evento de auditoría: no desaparece con la suscripción |
| `SubscriptionEvent.workshopId → Workshop.id` | N:1 | **Restrict** | Cascade | Clave de tenant para consultas y aislamiento |
| `SubscriptionEvent.actorUserId → User.id` | N:1 (opcional) | **SetNull** | Cascade | La historia sobrevive al borrado del usuario |
| `Invoice.workshopId → Workshop.id` | N:1 | **Restrict** | Cascade | Aislamiento por tenant |
| `Invoice.subscriptionId → Subscription.id` | N:1 (opcional) | **Restrict** | Cascade | La factura no se borra con la suscripción |
| `Invoice.planId → Plan.id` | N:1 | **Restrict** | Cascade | El plan facturado permanece |
| `Payment.workshopId → Workshop.id` | N:1 (opcional) | **Restrict** | Cascade | Tenant; `NULL` sólo hasta correlación |
| `Payment.invoiceId → Invoice.id` | N:1 (opcional) | **Restrict** | Cascade | El hecho financiero no se borra |
| `Payment.parentPaymentId → Payment.id` | N:1 (opcional, self) | **Restrict** | Cascade | Una reversa no existe sin su pago original |
| `BillingWebhookEvent.paymentId → Payment.id` | N:1 (opcional) | **SetNull** | Cascade | El inbox sobrevive a una purga explícita del pago |
| `BillingAuditLog.actorUserId → User.id` | N:1 (opcional) | **SetNull** | Cascade | La auditoría sobrevive al usuario |
| `BillingAuditLog.workshopId → Workshop.id` | N:1 (opcional) | **Restrict** | Cascade | Evidencia de tenant; purga explícita |
| `PlanFeature.planId → Plan.id` | N:1 | **Cascade** | Cascade | Vínculo de catálogo sin valor propio |
| `PlanFeature.featureId → Feature.id` | N:1 | **Restrict** | Cascade | Feature en uso no se borra |

`onUpdate: Cascade` es el default de Prisma y es inocuo: las PK son UUID inmutables. Se documenta para que la elección sea explícita.

---

## 3. Catálogo de entidades

### 3.1 Convenciones

| Aspecto | Regla |
|---|---|
| PK | `uuid` (`@db.Uuid`), generada por Prisma (`@default(uuid())`), como el resto del esquema. No se cambia la estrategia de IDs. |
| Nombres | Prisma: modelo singular PascalCase, campo camelCase. PostgreSQL: tabla plural snake_case (`@@map`), columna snake_case (`@map`). Enums en lowercase. |
| Timestamps | `timestamptz(6)`, almacenados en UTC. `created_at` con `@default(now())`; `updated_at` con `@updatedAt`. |
| Soft-delete | **No se usa en billing.** Los estados terminales (`cancelled`, `expired`, `void`, `rejected`) reemplazan `deletedAt`. |
| `onUpdate` | Prisma usa `Cascade` por defecto. Es inocuo porque las PK son UUID inmutables; se documenta para que la decisión sea explícita. |
| Nombres de constraints | Índices: `<tabla>_<propósito>` (ej. `subscriptions_one_current_per_workshop`). CHECK: `<tabla>_<regla>`. FKs: default de Prisma. |

### 3.2 Feature

Capacidad del producto (no permiso de seguridad). `kind=boolean` habilita módulos; `kind=limit` representa una cuota cuyo valor vive en `PlanFeature.limit_value`. `core_history` es capacidad base no gateable (D-12): existe en el catálogo pero nunca se resuelve como bloqueo.

```prisma
enum FeatureKind {
  boolean
  limit
}

model Feature {
  id           String        @id @default(uuid()) @db.Uuid
  code         String        @unique @db.VarChar(80)   // work_orders, api_access, limit.branches...
  name         String        @db.VarChar(100)
  description  String?
  kind         FeatureKind   @default(boolean)
  isActive     Boolean       @default(true) @map("is_active")
  createdAt    DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)
  planFeatures PlanFeature[]

  @@map("features")
}
```

**Reglas.** Catálogo global de plataforma. Se desactiva (`is_active=false`), no se borra si algún plan la referencia (FK `RESTRICT`). `code` estable: la UI y los guards dependen de él. Convención: features de cuota con prefijo `limit.` (`limit.branches`, `limit.members`, `limit.vehicles`).

### 3.3 PlanFeature

```prisma
model PlanFeature {
  id         String   @id @default(uuid()) @db.Uuid
  planId     String   @map("plan_id") @db.Uuid
  featureId  String   @map("feature_id") @db.Uuid
  limitValue Int?     @map("limit_value")   // NULL = ilimitado
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  plan       Plan     @relation(fields: [planId], references: [id], onDelete: Cascade)
  feature    Feature  @relation(fields: [featureId], references: [id], onDelete: Restrict)

  @@unique([planId, featureId])
  @@index([featureId])
  @@map("plan_features")
}
```

**Reglas.** `UNIQUE(plan_id, feature_id)` evita duplicados. `limit_value NULL` = sin límite (O-11: `maxVehicles` arranca en `null`). Para `kind=boolean` el valor debe ser `NULL`: lo valida la aplicación (un CHECK cross-table no es posible). `Plan` → `Cascade` porque es una fila de catálogo sin valor propio si el plan desaparece; `Feature` → `Restrict` porque una feature en uso no se borra.

### 3.4 Plan (extendida)

```prisma
model Plan {
  id           String        @id @default(uuid()) @db.Uuid
  code         String        @unique @db.VarChar(50)   // esencial | profesional | red | trial
  name         String        @db.VarChar(100)
  description  String?
  monthlyPrice Decimal       @map("monthly_price") @db.Decimal(10, 2)
  yearlyPrice  Decimal       @map("yearly_price") @db.Decimal(10, 2)
  currency     String        @default("ARS") @db.Char(3)
  trialDays    Int?          @map("trial_days")        // sólo plan trial
  isSellable   Boolean       @default(true) @map("is_sellable")
  isActive     Boolean       @default(true) @map("is_active")
  sortOrder    Int           @default(0) @map("sort_order")
  createdAt    DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)
  planFeatures PlanFeature[]
  subscriptions Subscription[]
  invoices     Invoice[]

  @@map("plans")
}
```

**Reglas.**

- **No se reemplaza**: se agregan columnas. `code` sigue único.
- `is_sellable=false` para `trial` (oculto del comparador, D-11/O-03); `is_active` sigue siendo el switch comercial.
- Precio publicado **con IVA incluido** (O-08/O-20). `monthlyPrice`/`yearlyPrice` son el precio vigente; la suscripción y la factura guardan snapshot.
- `trial_days` es informativo: la fecha autoritativa es `subscriptions.trial_ends_at`.
- `max_members/max_branches/max_vehicles` se conservan en M1–M2 como **DEPRECADAS** y se eliminan en M3 (D-17). Mientras existan, la aplicación no las lee.
- `currency` se agrega en M1 (default `ARS`); los precios existentes no cambian de tipo hasta M3 (se conserva `Decimal(10,2)`).

### 3.5 Subscription (rediseñada)

```prisma
enum SubscriptionStatus {
  trial
  active
  past_due
  suspended
  cancelled
  expired
}

enum BillingInterval {
  monthly
  yearly
}

enum SubscriptionEndedReason {
  voluntary
  non_payment
  trial
  admin
  fraud
}

enum SuspensionSource {
  dunning
  admin
}

model Subscription {
  id                          String                  @id @default(uuid()) @db.Uuid
  workshopId                  String                  @map("workshop_id") @db.Uuid
  planId                      String                  @map("plan_id") @db.Uuid
  status                      SubscriptionStatus
  billingInterval             BillingInterval         @map("billing_interval")
  currency                    String                  @db.Char(3)
  unitAmount                  Decimal                 @map("unit_amount") @db.Decimal(12, 2)
  planCodeSnapshot            String                  @map("plan_code_snapshot") @db.VarChar(50)
  planNameSnapshot            String                  @map("plan_name_snapshot") @db.VarChar(100)
  startedAt                   DateTime                @map("started_at") @db.Timestamptz(6)
  trialEndsAt                 DateTime?               @map("trial_ends_at") @db.Timestamptz(6)
  currentPeriodStart          DateTime                @map("current_period_start") @db.Timestamptz(6)
  currentPeriodEnd            DateTime                @map("current_period_end") @db.Timestamptz(6)
  cancelAtPeriodEnd           Boolean                 @default(false) @map("cancel_at_period_end")
  cancelledAt                 DateTime?               @map("cancelled_at") @db.Timestamptz(6)
  endedAt                     DateTime?               @map("ended_at") @db.Timestamptz(6)
  endedReason                 SubscriptionEndedReason? @map("ended_reason")
  pastDueSince                DateTime?               @map("past_due_since") @db.Timestamptz(6)
  graceEndsAt                 DateTime?               @map("grace_ends_at") @db.Timestamptz(6)
  suspendedAt                 DateTime?               @map("suspended_at") @db.Timestamptz(6)
  suspensionSource            SuspensionSource?       @map("suspension_source")
  scheduledUnitAmount         Decimal?                @map("scheduled_unit_amount") @db.Decimal(12, 2)
  scheduledAmountEffectiveAt  DateTime?               @map("scheduled_amount_effective_at") @db.Timestamptz(6)
  providerSubscriptionId      String?                 @map("provider_subscription_id") @db.VarChar(191)
  providerCustomerId          String?                 @map("provider_customer_id") @db.VarChar(191)
  providerPaymentMethodId     String?                 @map("provider_payment_method_id") @db.VarChar(191)
  createdAt                   DateTime                @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt                   DateTime                @updatedAt @map("updated_at") @db.Timestamptz(6)
  plan                        Plan                    @relation(fields: [planId], references: [id], onDelete: Restrict)
  workshop                    Workshop                @relation(fields: [workshopId], references: [id], onDelete: Restrict)
  events                      SubscriptionEvent[]
  invoices                    Invoice[]

  @@index([workshopId, createdAt(sort: Desc)])
  @@index([planId])
  @@index([status, currentPeriodEnd])
  @@index([status, graceEndsAt])
  @@map("subscriptions")
}
```

**Reglas.**

- **Estado actual mutable**; la historia va en `subscription_events`. `cancelled` y `expired` son terminales: no se reactivan, se crea una fila nueva (D-09).
- `unitAmount`, `currency`, `planCodeSnapshot`, `planNameSnapshot` y `billingInterval` son snapshot del período contratado. La renovación recalcula desde `Plan` (o aplica `scheduledUnitAmount` con aviso de 30 días, O-08).
- `current_period_start/end` son semiabiertos `[start, end)`. `started_at` es el inicio de **esta fila** (no del taller).
- `cancel_at_period_end` es un flag sobre `active`; `cancel_scheduled` **no se persiste** (D-13).
- `cancelled_at` = cuándo se solicitó/aplicó la baja. `ended_at` = cuándo dejó de estar vigente. `ended_reason` alimenta churn voluntario/involuntario (D-08).
- En `past_due` se persisten `past_due_since` y `grace_ends_at` (10 días, O-01). Al recuperar (`→ active`) se limpian; al suspender se conservan como evidencia y se setean `suspended_at`/`suspension_source`. El guard evalúa la fecha, no sólo `status`.
- `scheduled_unit_amount`/`scheduled_amount_effective_at` son el soporte mínimo del aviso de 30 días; ambos nulos o ambos con valor (CHECK).
- `provider_subscription_id` es opaco y **único sólo entre filas corrientes** (índice parcial en §4.2): un proveedor puede reutilizar el id de una suscripción cancelada.
- `provider_customer_id`/`provider_payment_method_id` son opacos: nunca contienen PAN, CVV ni datos de tarjeta (checkout hospedado, D-25).
- FKs: `workshop` **`Restrict`** (D-20), `plan` **`Restrict`**.

### 3.6 SubscriptionEvent

```prisma
model SubscriptionEvent {
  id             String              @id @default(uuid()) @db.Uuid
  subscriptionId String              @map("subscription_id") @db.Uuid
  workshopId     String              @map("workshop_id") @db.Uuid
  type           String              @db.VarChar(50)
  fromStatus     SubscriptionStatus? @map("from_status")
  toStatus       SubscriptionStatus? @map("to_status")
  fromPlanId     String?             @map("from_plan_id") @db.Uuid
  toPlanId       String?             @map("to_plan_id") @db.Uuid
  fromPeriodEnd  DateTime?           @map("from_period_end") @db.Timestamptz(6)
  toPeriodEnd    DateTime?           @map("to_period_end") @db.Timestamptz(6)
  actorUserId    String?             @map("actor_user_id") @db.Uuid
  reason         String?             @db.VarChar(500)
  metadata       Json?
  createdAt      DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  subscription   Subscription        @relation(fields: [subscriptionId], references: [id], onDelete: Restrict)
  workshop       Workshop            @relation(fields: [workshopId], references: [id], onDelete: Restrict)
  actorUser      User?               @relation(fields: [actorUserId], references: [id], onDelete: SetNull)

  @@index([subscriptionId, createdAt(sort: Desc)])
  @@index([workshopId, createdAt(sort: Desc)])
  @@map("subscription_events")
}
```

**Reglas.**

- **Append-only**. No hay `UPDATE` ni `DELETE` en el flujo de aplicación.
- `type` es un string catalogado en constantes TypeScript (no enum): `created`, `activated`, `renewed`, `plan_changed`, `price_changed`, `interval_changed`, `payment_failed`, `past_due_entered`, `grace_extended`, `suspended`, `reactivated`, `cancel_scheduled`, `cancel_reverted`, `cancelled`, `expired`, `trial_extended`, `imported`, `admin_override`.
- `from_plan_id`/`to_plan_id` son referencias históricas opacas (UUID), **sin FK**: un event log conserva el identificador aunque el catálogo cambie de estado; agregar dos relaciones a `Plan` sólo para esto no aporta integridad práctica porque los planes se desactivan, no se borran.
- `metadata` documentado (shape estable): `{ "source": "webhook|admin|job|migration", "invoiceId"?: uuid, "paymentId"?: uuid, "previousPrice"?: "1234.56", "newPrice"?: "1234.56", "note"?: string }`. No guarda payloads del proveedor ni PII.
- FKs: `subscription` `Restrict`, `workshop` `Restrict` (tenant), `actor_user` `SetNull` (la historia sobrevive al borrado del usuario, mismo patrón que `WorkshopAuditLog`).

### 3.7 Invoice

`Invoice` es la **obligación/intención de cobro del período** y el comprobante interno. No es una factura fiscal (D-16). Absorbe el rol que el backend llamaba `PaymentOrder`: el `orderId` del contrato de UI es el `invoiceId`; **no** se crea una entidad Order.

```prisma
enum InvoiceStatus {
  draft
  open
  paid
  void
  uncollectible
}

model Invoice {
  id                  String        @id @default(uuid()) @db.Uuid
  workshopId          String        @map("workshop_id") @db.Uuid
  subscriptionId      String?       @map("subscription_id") @db.Uuid
  planId              String        @map("plan_id") @db.Uuid
  number              String?       @unique @db.VarChar(40)   // secuencia interna, no fiscal
  status              InvoiceStatus @default(draft)
  currency            String        @db.Char(3)
  subtotal            Decimal       @db.Decimal(12, 2)        // neto
  taxAmount           Decimal       @default(0) @map("tax_amount") @db.Decimal(12, 2)
  total               Decimal       @db.Decimal(12, 2)        // importe cobrado (IVA incluido)
  periodStart         DateTime      @map("period_start") @db.Timestamptz(6)
  periodEnd           DateTime      @map("period_end") @db.Timestamptz(6)
  issuedAt            DateTime?     @map("issued_at") @db.Timestamptz(6)
  dueAt               DateTime      @map("due_at") @db.Timestamptz(6)
  paidAt              DateTime?     @map("paid_at") @db.Timestamptz(6)
  providerPreferenceId String?      @unique @map("provider_preference_id") @db.VarChar(191)
  checkoutUrl         String?       @map("checkout_url") @db.Text
  checkoutExpiresAt   DateTime?     @map("checkout_expires_at") @db.Timestamptz(6)
  idempotencyKey      String        @map("idempotency_key") @db.VarChar(191)
  receiptUrl          String?       @map("receipt_url") @db.Text
  fiscalInvoiceNumber String?       @map("fiscal_invoice_number") @db.VarChar(50)
  createdAt           DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt           DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)
  workshop            Workshop      @relation(fields: [workshopId], references: [id], onDelete: Restrict)
  subscription        Subscription? @relation(fields: [subscriptionId], references: [id], onDelete: Restrict)
  plan                Plan          @relation(fields: [planId], references: [id], onDelete: Restrict)
  payments            Payment[]

  @@unique([workshopId, idempotencyKey])
  @@index([workshopId, status, dueAt])
  @@index([status, dueAt])
  @@index([subscriptionId, periodStart])
  @@map("invoices")
}
```

**Reglas.**

- `total` es lo que se cobra; `subtotal` es el neto y `tax_amount` la porción de IVA discriminada (O-20). `subtotal + tax_amount = total` (CHECK).
- `number` es interno y nullable (se asigna al emitir), con formato de aplicación `C-{yyyy}-{seq}` respaldado por una secuencia PostgreSQL (`invoice_number_seq`), nunca `max(number)+1`.
- `idempotency_key`: obligatoria, `UNIQUE(workshop_id, idempotency_key)`. Para renovación, clave determinística `renewal:{subscriptionId}:{periodEndISO}`; para checkout manual, UUID generado en servidor.
- `status`: `draft` (intención/checkout en preparación) → `open` (emitida, exigible) → `paid | void | uncollectible`. `void` libera el período para reemitir.
- Importes, período, plan y moneda son **inmutables** una vez que la factura sale de `draft`; sólo cambian estado, `paid_at`, datos de checkout y comprobante.
- `receipt_url`/`fiscal_invoice_number` cubren la Factura A/B manual emitida fuera del sistema (O-09/D-16).
- `subscription_id` es nullable según D-15; el flujo normal lo setea. FK `Restrict`.
- `provider_preference_id` único; si aparece multi-proveedor se migra a `(provider, provider_preference_id)`.

### 3.8 Payment

Hecho financiero reportado por el proveedor. **Inmutable**: un refund o chargeback es una fila nueva (`kind`, `parent_payment_id`), nunca una mutación de la fila aprobada (D-15, D-27).

```prisma
enum PaymentStatus {
  pending
  approved
  rejected
  refunded
  charged_back
}

enum PaymentKind {
  payment
  refund
  chargeback
}

model Payment {
  id                String        @id @default(uuid()) @db.Uuid
  workshopId        String?       @map("workshop_id") @db.Uuid
  invoiceId         String?       @map("invoice_id") @db.Uuid
  parentPaymentId   String?       @map("parent_payment_id") @db.Uuid
  provider          String        @db.VarChar(30)   // mercadopago | manual_transfer | ...
  providerPaymentId String        @map("provider_payment_id") @db.VarChar(191)
  kind              PaymentKind   @default(payment)
  status            PaymentStatus @default(pending)
  amount            Decimal       @db.Decimal(12, 2)   // siempre positivo; el signo lo da kind
  currency          String        @db.Char(3)
  feeAmount         Decimal?      @map("fee_amount") @db.Decimal(12, 2)
  netAmount         Decimal?      @map("net_amount") @db.Decimal(12, 2)
  providerCreatedAt DateTime      @map("provider_created_at") @db.Timestamptz(6)
  paidAt            DateTime?     @map("paid_at") @db.Timestamptz(6)
  createdAt         DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt         DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)
  invoice           Invoice?      @relation(fields: [invoiceId], references: [id], onDelete: Restrict)
  workshop          Workshop?     @relation(fields: [workshopId], references: [id], onDelete: Restrict)
  parentPayment     Payment?      @relation("PaymentReversal", fields: [parentPaymentId], references: [id], onDelete: Restrict)
  reversals         Payment[]     @relation("PaymentReversal")
  billingEvents     BillingWebhookEvent[]

  @@unique([provider, providerPaymentId])
  @@index([invoiceId, status])
  @@index([workshopId, providerCreatedAt(sort: Desc)])
  @@index([parentPaymentId])
  @@map("payments")
}
```

**Reglas.**

- `UNIQUE(provider, provider_payment_id)` es la idempotencia del hecho: el mismo pago del proveedor no se inserta dos veces.
- `invoice_id` y `workshop_id` son **nullables hasta la correlación**. Se completan en un `UPDATE ... WHERE invoice_id IS NULL` / `WHERE workshop_id IS NULL`; nunca se cambia un valor ya seteado.
- `kind=payment`: `pending → approved | rejected`. `kind=refund`: `pending → refunded | rejected`. `kind=chargeback`: `pending → charged_back | rejected`. Fila original aprobada permanece `approved` para siempre. Esta lectura usa los cinco valores de estado del contrato D-15 sin mutar el hecho original.
- `amount` siempre positivo; la dirección la da `kind`. `fee/net` son opcionales (conciliación del proveedor).
- `provider_created_at` ordena eventos: una actualización de estado sólo aplica si el evento entrante es más nuevo.
- `paid_at` = momento de efectivización reportado (para reversas, momento de la reversa).
- Reversas: `parent_payment_id` obligatorio para `kind <> 'payment'` (CHECK) y FK `Restrict`: no se borra un pago con reversas.
- `provider` es string opaco catalogado en la app (D-26), no enum: agregar un proveedor no requiere migración de tipo.

### 3.9 BillingWebhookEvent

Inbox idempotente de webhooks: la verdad de lo que llegó del proveedor, antes de interpretarlo.

```prisma
enum BillingWebhookOutcome {
  received
  processed
  ignored
  orphan
  failed
}

model BillingWebhookEvent {
  id                String                @id @default(uuid()) @db.Uuid
  provider          String                @db.VarChar(30)
  providerEventId   String                @map("provider_event_id") @db.VarChar(191)
  type              String                @db.VarChar(100)
  payload           Json
  providerCreatedAt DateTime              @map("provider_created_at") @db.Timestamptz(6)
  providerObjectId  String?               @map("provider_object_id") @db.VarChar(191)
  externalReference String?               @map("external_reference") @db.VarChar(191)
  outcome           BillingWebhookOutcome @default(received)
  paymentId         String?               @map("payment_id") @db.Uuid
  processedAt       DateTime?             @map("processed_at") @db.Timestamptz(6)
  error             String?
  createdAt         DateTime              @default(now()) @map("created_at") @db.Timestamptz(6)
  payment           Payment?              @relation(fields: [paymentId], references: [id], onDelete: SetNull)

  @@unique([provider, providerEventId])
  @@index([outcome, createdAt])
  @@map("billing_webhook_events")
}
```

**Reglas.**

- `UNIQUE(provider, provider_event_id)` es la defensa contra replay. La firma se verifica **antes** de insertar.
- `provider_created_at` permite descartar eventos viejos; `provider_object_id`/`external_reference` permiten correlación tardía.
- `outcome`: `received` (en cola), `processed` (aplicado), `ignored` (duplicado/no aplicable), `orphan` (no se pudo correlacionar), `failed` (error; reintentable). `payload` es inmutable; `outcome`/`processed_at`/`error` son mutables.
- `payment_id` `SetNull`: el inbox sobrevive a una purga explícita del pago.

### 3.10 BillingAuditLog

Auditoría de acciones de plataforma sobre catálogo, precios, overrides manuales y reversas (D-23). No se expone al taller.

```prisma
model BillingAuditLog {
  id          String   @id @default(uuid()) @db.Uuid
  actorUserId String?  @map("actor_user_id") @db.Uuid
  workshopId  String?  @map("workshop_id") @db.Uuid
  action      String   @db.VarChar(100)   // plan.update | price.change | subscription.override | payment.refund...
  entityType  String   @map("entity_type") @db.VarChar(50)
  entityId    String?  @map("entity_id") @db.Uuid
  before      Json?
  after       Json?
  reason      String?  @db.VarChar(500)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  actorUser   User?    @relation(fields: [actorUserId], references: [id], onDelete: SetNull)
  workshop    Workshop? @relation(fields: [workshopId], references: [id], onDelete: Restrict)

  @@index([createdAt(sort: Desc)])
  @@index([entityType, entityId])
  @@index([workshopId, createdAt(sort: Desc)])
  @@map("billing_audit_logs")
}
```

**Reglas.** Append-only. `entity_id` es polimórfico (sin FK). `before/after` JSONB con el diff mínimo; nunca PII del pagador ni payload del proveedor. `actor_user_id` `SetNull` para que la auditoría sobreviva al borrado del usuario; `workshop_id` `Restrict` (aquí se prioriza la evidencia sobre el precedente `WorkshopAuditLog`, que usa `Cascade`). Un override de suscripción escribe **en la misma transacción** el `SubscriptionEvent` (historia de dominio) y el `BillingAuditLog` (acción de plataforma con diff).

### 3.11 BillingProfile (postergada)

**No se crea en el MVP.** Hoy el taller ya tiene `Workshop.legal_name`, `tax_id @unique` y `email`; el comprobante fiscal es una Factura A/B manual emitida fuera y registrada con `Invoice.fiscal_invoice_number`/`receipt_url`. No hay decisión que exija persistir `tax_condition`, domicilio fiscal ni email de facturación, y crearla ahora sería especulativo.

**Punto de extensión (post-MVP):** `billing_profiles` 1:1 con taller (`workshop_id` único, `legal_name`, `tax_id`, `tax_condition`, `address`, `billing_email`), con defaults desde `Workshop`. Requiere decisión de producto (la revisión 04 la propuso; la 02 la dejó post-MVP).

### 3.12 Entidades descartadas (y por qué)

| Entidad | Decisión | Motivo |
|---|---|---|
| `PaymentOrder` | **Descartada en MVP** | `Invoice` es la intención de cobro por período (D-15). Si el proveedor exige múltiples intenciones simultáneas, se separa después sin romper `Payment`. |
| `PaymentTransaction` | **Descartada en MVP** | `Payment` es el hecho inmutable del proveedor (D-15). |
| `SubscriptionHistory` | **Descartada** | Reemplazada por `SubscriptionEvent`, que no duplica el estado actual. |
| `SubscriptionItem` | **Descartada** | Sin add-ons en el MVP (O-13). |
| `SubscriptionPeriod` | **Descartada** | `Subscription.current_period_*` + `Invoice.period_*` cubren el MVP; se agrega con prorrateo fino. |
| `InvoiceLine` | **Descartada** | Una suscripción = un plan por factura; se agrega con prorrateo, add-ons o desglose fiscal. |
| `PaymentAttempt` | **Descartada** | Cada fila de `Payment` es un intento/hecho; reintentar = nueva fila con nuevo `provider_payment_id`.
| `PaymentMethod` | **Descartada** | Checkout hospedado: no se tokenizan tarjetas. `Subscription.provider_payment_method_id` es opaco; tabla propia post-MVP (D-25). |
| `Customer`/`BillingAccount` | **Diferida** | `provider_customer_id` en `Subscription` alcanza para un taller. Una cuenta de facturación superior sólo si Dealership/grupo factura aparte (hoy fuera, D-01/O-10). |
| `TaxData`/`BillingProfile` | **Postergada** | §3.11. |
| `AdminAdjustment`/`Credit` | **Descartada en MVP** | Se cubre con `SubscriptionEvent` + extensión de período o factura de importe cero; libro de créditos post-MVP. |
| `PlanPrice`/`PlanVersion` | **Descartadas en MVP** | Snapshot en `Subscription`/`Invoice` + aviso de 30 días alcanzan (D-17/O-08). |
| `BillingEvent` (nombre viejo) | **Renombrada** | Pasa a `BillingWebhookEvent` para no confundirla con eventos de dominio. |

---

## 4. Restricciones e integridad

### 4.1 Índices únicos parciales (SQL, no expresables en `schema.prisma`)

```sql
-- Una sola suscripción corriente por taller (D-14).
CREATE UNIQUE INDEX "subscriptions_one_current_per_workshop"
  ON "subscriptions" ("workshop_id")
  WHERE "status" IN ('trial', 'active', 'past_due', 'suspended');

-- Una sola factura vigente por período; permite reemitir una anulada.
CREATE UNIQUE INDEX "invoices_one_per_period"
  ON "invoices" ("subscription_id", "period_start")
  WHERE "status" <> 'void';

-- Un solo pago aprobado por factura; las reversas quedan fuera del predicado.
CREATE UNIQUE INDEX "payments_one_approved_per_invoice"
  ON "payments" ("invoice_id")
  WHERE "kind" = 'payment' AND "status" = 'approved';

-- Un provider_subscription_id vigente; las filas terminales pueden repetirlo.
CREATE UNIQUE INDEX "subscriptions_current_provider_key"
  ON "subscriptions" ("provider_subscription_id")
  WHERE "provider_subscription_id" IS NOT NULL
    AND "status" IN ('trial', 'active', 'past_due', 'suspended');
```

**Cómo se crean:** `prisma migrate dev --create-only` + SQL manual. Prisma 6 no los expresa en el schema y los ignora en el diff (precedente documentado en `20261007140000_vehicle_ownerships_unique_active_primary`). No intentar “arreglar” el drift desde `schema.prisma`.

**Antes de crear `subscriptions_one_current_per_workshop` hay que deduplicar** (§10, M1). Si hay duplicados, la migración falla: es el comportamiento correcto.

### 4.2 Unicidad de identificadores del proveedor

| Tabla | Restricción | Motivo |
|---|---|---|
| `billing_webhook_events` | `UNIQUE(provider, provider_event_id)` | Un webhook repetido no se procesa dos veces. |
| `payments` | `UNIQUE(provider, provider_payment_id)` | Un hecho del proveedor no se duplica. |
| `invoices` | `UNIQUE(provider_preference_id)` | Una preferencia de checkout apunta a una sola intención. Nullable: varios NULL no chocan. |
| `invoices` | `UNIQUE(number)` | Comprobante interno único. Nullable para borradores. |
| `subscriptions` | índice parcial `provider_subscription_id` | Sólo la fila corriente exige unicidad (evita colisión si el proveedor reutiliza el id). |

`provider` es string opaco: la unicidad es por par `(provider, id)` para soportar más de un proveedor sin migrar datos.

### 4.3 Idempotencia: resumen

| Operación | Clave |
|---|---|
| Webhook | `(provider, provider_event_id)` en el inbox |
| Pago | `(provider, provider_payment_id)` |
| Checkout / renovación | `invoices.idempotency_key` único por taller; renovación determinística `renewal:{subscriptionId}:{periodEndISO}` |
| Factura del período | índice único parcial `(subscription_id, period_start) WHERE status <> 'void'` |
| Activación por pago | `UPDATE invoices ... WHERE status='open'` + `UPDATE payments ... WHERE status='pending'` |

### 4.4 CHECKs

```sql
-- plans: en M1 los precios se llaman "monthlyPrice"/"yearlyPrice" (camelCase).
-- Al renombrar en M3 se dropea y recrea este CHECK con los nombres snake_case.
ALTER TABLE "plans"
  ADD CONSTRAINT "plans_amounts_nonnegative"
    CHECK ("monthlyPrice" >= 0 AND "yearlyPrice" >= 0),
  ADD CONSTRAINT "plans_currency_iso4217"
    CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "subscriptions"
  ADD CONSTRAINT "subscriptions_period_valid"
    CHECK ("current_period_end" > "current_period_start"),
  ADD CONSTRAINT "subscriptions_amount_nonnegative"
    CHECK ("unit_amount" >= 0),
  ADD CONSTRAINT "subscriptions_currency_iso4217"
    CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "subscriptions_past_due_has_grace"
    CHECK ("status" <> 'past_due' OR "grace_ends_at" IS NOT NULL),
  ADD CONSTRAINT "subscriptions_grace_coherent"
    CHECK ("grace_ends_at" IS NULL OR ("past_due_since" IS NOT NULL AND "grace_ends_at" >= "past_due_since")),
  ADD CONSTRAINT "subscriptions_scheduled_amount_pair"
    CHECK (("scheduled_unit_amount" IS NULL) = ("scheduled_amount_effective_at" IS NULL)),
  ADD CONSTRAINT "subscriptions_terminal_has_ended_at"
    CHECK ("status" NOT IN ('cancelled', 'expired') OR "ended_at" IS NOT NULL);

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_amounts_valid"
    CHECK ("subtotal" >= 0 AND "tax_amount" >= 0 AND "total" >= 0
           AND "total" = "subtotal" + "tax_amount"),
  ADD CONSTRAINT "invoices_period_valid"
    CHECK ("period_end" > "period_start"),
  ADD CONSTRAINT "invoices_currency_iso4217"
    CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "invoices_paid_at_coherent"
    CHECK ("status" <> 'paid' OR "paid_at" IS NOT NULL);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive"
    CHECK ("amount" > 0),
  ADD CONSTRAINT "payments_currency_iso4217"
    CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "payments_effective_at_coherent"
    CHECK ("status" NOT IN ('approved', 'refunded', 'charged_back') OR "paid_at" IS NOT NULL),
  ADD CONSTRAINT "payments_kind_parent_coherent"
    CHECK (("kind" = 'payment' AND "parent_payment_id" IS NULL)
        OR ("kind" <> 'payment' AND "parent_payment_id" IS NOT NULL)),
  ADD CONSTRAINT "payments_no_self_parent"
    CHECK ("parent_payment_id" IS NULL OR "parent_payment_id" <> "id"),
  ADD CONSTRAINT "payments_status_matches_kind"
    CHECK (("kind" = 'payment'   AND "status" IN ('pending', 'approved', 'rejected'))
        OR ("kind" = 'refund'    AND "status" IN ('pending', 'refunded', 'rejected'))
        OR ("kind" = 'chargeback' AND "status" IN ('pending', 'charged_back', 'rejected')));

ALTER TABLE "plan_features"
  ADD CONSTRAINT "plan_features_limit_nonnegative"
    CHECK ("limit_value" IS NULL OR "limit_value" >= 0);
```

**Notas.**

- `invoices_amounts_valid` asume sin descuentos en el MVP; si se agrega `discount_amount`, el CHECK se actualiza.
- Los importes son siempre positivos; la dirección de una reversa la da `kind`, no el signo.
- Los CHECKs de coherencia entre tablas (`Payment.amount = Invoice.total`, `Payment.currency = Invoice.currency`) **no** van en la base: se validan en la transacción y se testean con integración.

### 4.5 Coherencia cross-tenant

| Invariante | Enforcement MVP | Hardening opcional |
|---|---|---|
| `Invoice.workshop_id = Subscription.workshop_id` | Validación en el caso de uso + test de aislamiento | FK compuesta `(subscription_id, workshop_id) → subscriptions(id, workshop_id)` con `@@unique([id, workshop_id])` |
| `Payment.workshop_id = Invoice.workshop_id` | Misma transacción al correlacionar + test | FK compuesta `(invoice_id, workshop_id) → invoices(id, workshop_id)` |
| `SubscriptionEvent.workshop_id = Subscription.workshop_id` | Se toma del aggregate, nunca del request + test | FK compuesta análoga |
| `workshop_id` viene del Active Context | Guards + repositorios con scope obligatorio | — |

Las FKs compuestas son correctas con `MATCH SIMPLE`: si alguna columna es `NULL` (pago huérfano), no se valida hasta correlacionar. Se documentan como hardening post-MVP: agregan índices únicos redundantes y complejidad de relaciones Prisma, y la revisión cruzada las dejó como opcionales si Security las pide.

### 4.6 Factura única por período y pago aprobado único

- `invoices_one_per_period` impide emitir dos facturas vigentes para el mismo `(suscripción, inicio de período)`. Una renovación concurrente hace `INSERT ... ON CONFLICT DO NOTHING`: una gana, la otra lee la existente. Una factura `void` libera el período.
- `payments_one_approved_per_invoice` impide dos pagos aprobados de tipo `payment` para la misma factura, aunque dos webhooks lleguen en paralelo o un reintento se apruebe tarde. Es la última línea de defensa de la activación doble; la primera es `UPDATE invoices ... WHERE status='open'`.
- Reversas no colisionan: `kind <> 'payment'` queda fuera del predicado, y un pago puede tener varias reversas parciales.

### 4.7 FKs restrictivas

Toda la cadena `Workshop → Subscription → Invoice → Payment` (más `SubscriptionEvent`, `BillingAuditLog` y `parentPaymentId`) usa `ON DELETE RESTRICT`. No hay cascadas que puedan borrar historia de cobro. El borrado de taller existente es lógico (`deletedAt`, `isActive=false`), así que `RESTRICT` no lo rompe. Si alguna vez se necesita purgar un taller, será un proceso explícito de anonimización/retención, nunca `DELETE CASCADE` (D-20/D-28).

### 4.8 Lo que NO se enforce en la base

- Prorrateo, upgrades, downgrades y reglas de precios → aplicación.
- Enforcement de cuotas (`limit.branches`, `limit.members`, `limit.vehicles`) → aplicación/guards; la base sólo guarda el límite.
- Transiciones de estado válidas (`trial → active`, nunca `expired → active`) → aplicación con enums y tests. Un trigger sería rígido y difícil de mantener.
- Firma de webhook, validación de monto/moneda contra factura y decisión de activar → aplicación (`ApplyPaymentToSubscription`).
- Cálculo de impuestos y redondeo → aplicación.
- Inmutabilidad de columnas financieras de `Payment`: se garantiza en el repositorio (sin ruta de update) + tests de integración. Trigger `BEFORE UPDATE` opcional si auditoría exige prueba a nivel DB (post-MVP).

---

## 5. Índices y consultas que los justifican

| Índice | Tabla | Consulta que lo usa | Justificación |
|---|---|---|---|
| `subscriptions_one_current_per_workshop` (parcial único) | `subscriptions` | Context guard: suscripción vigente del taller | Unicidad + lookup por `workshop_id` de filas vigentes |
| `subscriptions_current_provider_key` (parcial único) | `subscriptions` | Webhook: ubicar fila por id del proveedor | Evita duplicado corriente sin bloquear historia |
| `(workshop_id, created_at DESC)` | `subscriptions` | Historial del taller | Tenant + orden; reemplaza el índice simple por `workshop_id` |
| `(plan_id)` | `subscriptions` | Admin: suscripciones por plan | PostgreSQL no indexa FKs automáticamente |
| `(status, current_period_end)` | `subscriptions` | Job de renovación: `status IN ('active','past_due') AND current_period_end <= now() + 3d` | Evita scan por estado y fecha |
| `(status, grace_ends_at)` | `subscriptions` | Guard y job de dunning: `status='past_due' AND grace_ends_at < now()` | D-06 lo exige explícitamente |
| `(subscription_id, created_at DESC)` | `subscription_events` | Timeline de una suscripción | Historial ordenado |
| `(workshop_id, created_at DESC)` | `subscription_events` | Auditoría por taller | Tenant + orden |
| `invoices_one_per_period` (parcial único) | `invoices` | Renovación idempotente | Integridad + idempotencia |
| `(workshop_id, status, due_at)` | `invoices` | Panel del taller: facturas abiertas/vencidas | Query multi-tenant típica |
| `(status, due_at)` | `invoices` | Dunning global | Job de plataforma |
| `(workshop_id, idempotency_key)` único | `invoices` | Checkout: reutilizar intención pendiente | Idempotencia por tenant |
| `(subscription_id, period_start)` | `invoices` | Pagos/comprobantes del período | Join factura ↔ suscripción |
| `(provider_preference_id)` único | `invoices` | Webhook: correlación checkout | Idempotencia |
| `(provider, provider_payment_id)` único | `payments` | Webhook: encontrar/insertar pago | Idempotencia |
| `payments_one_approved_per_invoice` (parcial único) | `payments` | Activación: un pago aprobado por factura | Integridad |
| `(invoice_id, status)` | `payments` | Detalle de cobro de una factura | Estado por factura |
| `(workshop_id, provider_created_at DESC)` | `payments` | Historial de pagos del taller | Tenant + orden |
| `(parent_payment_id)` | `payments` | Reversas de un pago | FK de self-relation |
| `(provider, provider_event_id)` único | `billing_webhook_events` | Deduplicación de webhooks | Idempotencia |
| `(outcome, created_at)` | `billing_webhook_events` | Conciliación de `orphan`/`failed` | Cola de reconciliación |
| `(entity_type, entity_id)` | `billing_audit_logs` | Auditoría por entidad | Búsqueda del diff |
| `(workshop_id, created_at DESC)` | `billing_audit_logs` | Auditoría por tenant | Tenant + orden |
| `(plan_id, feature_id)` único | `plan_features` | Features de un plan | Integridad y lectura |
| `(feature_id)` | `plan_features` | Planes que usan una feature | FK |

**Costo/beneficio de los parciales.** Son más chicos y baratos de mantener que un índice completo, pero sólo sirven si la consulta repite el mismo `WHERE`. Los cuatro propuestos (`current subscription`, `provider subscription`, `invoice per period`, `approved payment`) son queries fijas del dominio, no especulativas.

**Consultas representativas:**

```sql
-- 1. Context guard: suscripción corriente del taller.
SELECT id, status, plan_id, current_period_end, grace_ends_at, cancel_at_period_end
FROM subscriptions
WHERE workshop_id = $1
  AND status IN ('trial','active','past_due','suspended');

-- 2. Renovación: próximas a vencer.
SELECT id FROM subscriptions
WHERE status IN ('active','past_due')
  AND current_period_end <= now() + interval '3 days'
ORDER BY current_period_end
LIMIT 100;

-- 3. Dunning: gracia vencida.
SELECT id FROM subscriptions
WHERE status = 'past_due' AND grace_ends_at < now();

-- 4. Historial de pagos del taller (paginado por keyset).
SELECT p.id, p.provider_created_at, p.amount, p.currency, p.status, p.kind,
       i.period_start, i.period_end, i.number
FROM payments p
LEFT JOIN invoices i ON i.id = p.invoice_id
WHERE p.workshop_id = $1
  AND (p.provider_created_at, p.id) < ($2, $3)
ORDER BY p.provider_created_at DESC, p.id DESC
LIMIT 20;

-- 5. Conciliación de eventos huérfanos.
SELECT id, provider, provider_event_id, external_reference, provider_object_id
FROM billing_webhook_events
WHERE outcome IN ('orphan','failed')
ORDER BY created_at
LIMIT 50;
```

**No agregar** índices sobre `payload` JSONB ni `metadata` en el MVP: no hay consulta definida que los use.

---

## 6. Dinero, fechas, enums y JSONB

### 6.1 Dinero

- **Tipo:** `Decimal(12,2)` en `Subscription.unit_amount`, `Invoice.subtotal/tax_amount/total`, `Payment.amount/fee/net`. `Plan` conserva `Decimal(10,2)` hasta M3; luego se unifica a `(12,2)`.
- **Nunca `Float`/`Double`.** El redondeo se hace en la aplicación con `Prisma.Decimal` (decimal.js) y se persiste el resultado final. Regla única: half-up a 2 decimales, testeada.
- **Moneda:** `CHAR(3)` ISO-4217 (`ARS` inicial). No enum: agregar moneda no debe requerir migración de tipo.
- **IVA incluido (O-20):** `total` es el precio publicado cobrado; `subtotal` es el neto; `tax_amount` es la porción de IVA discriminada. `total = subtotal + tax_amount`. La tasa y el desglose los calcula la aplicación.
- **Snapshot:** `Subscription` congela precio/moneda del período; `Invoice` congela importes del período facturado. Un cambio de precio del catálogo no reescribe historia.

### 6.2 Fechas y zona horaria (D-19)

- **Instantes de negocio** (`started_at`, `trial_ends_at`, `current_period_*`, `ended_at`, `issued_at`, `due_at`, `paid_at`, `provider_created_at`, `created_at`): `timestamptz(6)`. Se guarda UTC; PostgreSQL no depende de la zona de la sesión.
- **Fechas calendario** (`date`): sólo conceptos fiscales/calendario. No para períodos de suscripción.
- **Períodos semiabiertos `[start, end)`**: evita la ambigüedad del fin inclusivo.
- **Zona del negocio:** `America/Argentina/Buenos_Aires` para calcular “el período vence el mismo día del mes siguiente a las 00:00” y para mostrar. Clamp de fin de mes (31/01 → 28/02), nunca sumar 30 días. La UI formatea; el backend calcula.
- **Migración de tipos:**
  - `created_at` (`timestamp(3)`, escrito por Prisma) → `timestamptz`: `USING created_at AT TIME ZONE 'UTC'`.
  - `starts_at`/`ends_at` (`date` calendario) → `timestamptz`: medianoche de Argentina.

```sql
ALTER TABLE "subscriptions"
  ALTER COLUMN "created_at" TYPE timestamptz(6)
  USING "created_at" AT TIME ZONE 'UTC';

UPDATE "subscriptions"
SET "current_period_start" =
  "starts_at"::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires';

-- Supuesto: ends_at es fecha inclusiva ⇒ fin exclusivo = día siguiente.
UPDATE "subscriptions"
SET "current_period_end" =
  ("ends_at" + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'
WHERE "ends_at" IS NOT NULL;
```

> Confirmar con PM la semántica de `ends_at` antes del backfill (Anexo B). Si fuera exclusiva, no se suma un día.

### 6.3 Estados y enums

**Enums Prisma** (máquinas de estado que el código ramifica):

| Enum | Valores | Dónde |
|---|---|---|
| `SubscriptionStatus` | `trial, active, past_due, suspended, cancelled, expired` | `subscriptions.status` |
| `BillingInterval` | `monthly, yearly` | `subscriptions.billing_interval` |
| `SubscriptionEndedReason` | `voluntary, non_payment, trial, admin, fraud` | `subscriptions.ended_reason` |
| `SuspensionSource` | `dunning, admin` | `subscriptions.suspension_source` |
| `InvoiceStatus` | `draft, open, paid, void, uncollectible` | `invoices.status` |
| `PaymentStatus` | `pending, approved, rejected, refunded, charged_back` | `payments.status` |
| `PaymentKind` | `payment, refund, chargeback` | `payments.kind` |
| `BillingWebhookOutcome` | `received, processed, ignored, orphan, failed` | `billing_webhook_events.outcome` |
| `FeatureKind` | `boolean, limit` | `features.kind` |

**Strings catalogados en la app** (no enum): `SubscriptionEvent.type`, `BillingWebhookEvent.type`, `Payment.provider` (D-26), `BillingAuditLog.action/entity_type`. Motivo: el proveedor agrega tipos y proveedores sin querer una migración de enum por cada uno.

**Persistidos vs derivados (D-13):**

| Persistido | Derivado (no columna) |
|---|---|
| `trial, active, past_due, suspended, cancelled, expired` | `none` (sin fila), `grace` (`past_due && now < grace_ends_at`), `cancel_scheduled` (`active && cancel_at_period_end`) |

**Transiciones canónicas:**

```
trial     → active | expired
active    → past_due | cancelled
past_due  → active | suspended | cancelled | expired
suspended → active | cancelled | expired
cancelled → terminal
expired   → terminal
```

Un webhook **nunca** saca de un estado terminal. `pending_payment` es estado de `Invoice`/`Payment`, no de `Subscription`.

### 6.4 JSONB

**Usar JSONB para:**

- `billing_webhook_events.payload`: payload crudo del proveedor, semi-estructurado y externo.
- `subscription_events.metadata`: ids, diff de precio/estado, nota de admin (shape documentado en §3.6).
- `billing_audit_logs.before/after`: diff de la acción administrativa.

**No usar JSONB para:**

- Importes, moneda, estado, fechas, `plan_id`, `workshop_id`, período o ids del proveedor que se consultan/uniquean: columnas tipadas e indexadas.
- Features y límites del plan: van en `plan_features` (relacional).
- Datos fiscales estructurados: columnas (cuando `BillingProfile` exista), no JSONB.

---

## 7. Consistencia transaccional, idempotencia y concurrencia

### 7.1 Reglas generales

- Toda transacción de cobro es **corta y sólo de base de datos**.
- **Nunca** llamar al proveedor, enviar emails, subir archivos ni esperar input dentro de la transacción.
- **Orden canónico de locks:** `Subscription → Invoice → Payment`. Los IDs se resuelven con `SELECT` sin lock antes de lockear.
- `SET LOCAL lock_timeout` y `statement_timeout` en webhooks, renovación y dunning.
- Idempotencia en dos capas: constraint único + actualización condicional por estado.
- `EventEmitter2` sólo **después del commit** y sólo para notificaciones; nunca para aplicar cambios financieros (D-21).

### 7.2 Webhook de pago

```
-- Firma verificada ANTES de tocar la base (raw body).
BEGIN;
  SET LOCAL lock_timeout = '5s';
  SET LOCAL statement_timeout = '15s';

  -- 1) Inbox idempotente.
  INSERT INTO billing_webhook_events (id, provider, provider_event_id, type, payload, provider_created_at, outcome)
  VALUES (:evtId, :provider, :eventId, :type, :payload, :providerCreatedAt, 'received')
  ON CONFLICT (provider, provider_event_id) DO NOTHING
  RETURNING id;
  -- Sin fila ⇒ COMMIT; responder 200 (duplicado, no se reprocesa).

  -- 2) Resolver IDs SIN lock (por external_reference / provider ids) y luego
  --    lockear en orden canónico.
  SELECT ... FROM subscriptions WHERE id = :subId FOR UPDATE;
  SELECT ... FROM invoices       WHERE id = :invId FOR UPDATE;

  -- 3) Validar monto/moneda/estado de la factura ANTES de aplicar.
  --    Si no coinciden: marcar outcome='failed', COMMIT, revisión manual.

  -- 4) Insertar el hecho inmutable (idempotente).
  INSERT INTO payments (id, workshop_id, invoice_id, provider, provider_payment_id,
                        kind, status, amount, currency, provider_created_at, paid_at)
  VALUES (:payId, :wsId, :invId, :provider, :ppid, 'payment', :reportedStatus,
          :amount, :currency, :providerCreatedAt, :paidAt)
  ON CONFLICT (provider, provider_payment_id) DO NOTHING
  RETURNING id;

  -- 5) Si ya existía: transición monotónica, nunca retroceder ni tocar importes.
  UPDATE payments
  SET status = :newStatus, paid_at = COALESCE(paid_at, :paidAt)
  WHERE id = :payId
    AND :providerCreatedAt >= provider_created_at
    AND status = 'pending'
    AND :newStatus IN ('approved','rejected');

  -- 6) Regla de negocio (ApplyPaymentToSubscription), NO efecto del webhook:
  UPDATE invoices
  SET status = 'paid', paid_at = :paidAt
  WHERE id = :invId AND status = 'open'
    AND total = :amount AND currency = :currency;

  -- 7) Sólo si el paso 6 afectó 1 fila: avanzar la suscripción.
  UPDATE subscriptions
  SET status = 'active', current_period_start = :pStart, current_period_end = :pEnd,
      past_due_since = NULL, grace_ends_at = NULL, updated_at = now()
  WHERE id = :subId
    AND status NOT IN ('cancelled','expired')
    AND current_period_end < :pEnd;   -- monotonía del período

  INSERT INTO subscription_events (...) VALUES ('activated' | 'renewed', ...);

  UPDATE billing_webhook_events
  SET outcome = 'processed', processed_at = now(), payment_id = :payId
  WHERE id = :evtId;
COMMIT;
-- Después: emitir evento in-process para email/notificación.
```

Si la factura ya estaba `paid`, la transacción es no-op salvo marcar el evento (`ignored`). Si el pago llega antes que la factura, el evento queda `orphan` y se reconcilia.

### 7.3 Checkout

```
1. :key = renewal:{subscriptionId}:{periodEndISO} | UUID de servidor.
2. INSERT INTO invoices (..., status 'draft', idempotency_key)
   ON CONFLICT (workshop_id, idempotency_key) DO NOTHING RETURNING id;
   -- Si ya existía: devolver checkout existente (reused = true).
3. Llamar al proveedor FUERA de la transacción.
4. UPDATE invoices
   SET provider_preference_id = :pref, checkout_url = :url,
       checkout_expires_at = :exp, status = 'open', issued_at = now()
   WHERE id = :invId AND provider_preference_id IS NULL;
```

Dos requests concurrentes con la misma clave: una inserta, la otra lee la existente. Nunca se crean dos checkouts para la misma intención.

### 7.4 Renovación y dunning (jobs in-process, D-21)

```
SELECT pg_try_advisory_lock(hashtext('billing.renewals'));
-- Si false: ya hay otra instancia ejecutando.

-- Por suscripción, en SU PROPIA transacción:
INSERT INTO invoices (subscription_id, period_start, period_end, ...)
VALUES (...)
ON CONFLICT DO NOTHING;   -- contra invoices_one_per_period
-- Si insertó: iniciar checkout (fuera de la transacción).

-- Dunning: gracia vencida ⇒ suspender.
SELECT id FROM subscriptions WHERE status='past_due' AND grace_ends_at < now() LIMIT 100;
-- Por cada una: FOR UPDATE; revalidar; status='suspended',
-- suspended_at=now(), suspension_source='dunning'; evento; COMMIT.

-- Trial vencido:
UPDATE subscriptions
SET status='expired', ended_at=now(), ended_reason='trial'
WHERE status='trial' AND trial_ends_at < now();

-- Cancelación programada al vencer:
UPDATE subscriptions
SET status = CASE WHEN ended_reason = 'non_payment' THEN 'expired' ELSE 'cancelled' END,
    ended_at = now()
WHERE status='active' AND cancel_at_period_end AND current_period_end <= now();
```

Regla de acceso: el guard evalúa `grace_ends_at` en el request. Un job demorado no debe seguir dando escritura a un `past_due` con gracia vencida.

### 7.5 Locking

| Caso | Estrategia |
|---|---|
| Transición de estado por webhook o admin | Pesimista: `SELECT ... FOR UPDATE` en orden canónico |
| Job de renovación/dunning | Optimista: `UPDATE ... WHERE status = :expected`; conflicto raro |
| Inbox de webhooks | `INSERT ... ON CONFLICT DO NOTHING`; **no** lockear el evento |
| Consultas de lectura | Sin locks |
| Job singleton | `pg_try_advisory_lock`; se libera al cerrar la conexión |

### 7.6 Qué NO hacer en una transacción

- Llamar a Mercado Pago/Stripe.
- Enviar email o notificación.
- Calcular prorrateos complejos con idas y vueltas.
- Esperar confirmación del usuario.
- Hacer `SELECT *` de tablas grandes.

---

## 8. Inmutabilidad, historial y retención

### 8.1 Mapa de mutabilidad

| Tabla | Campos mutables | Campos inmutables | Retención |
|---|---|---|---|
| `features`, `plan_features`, `plans` | Todo (catálogo) | — | Mientras exista; desactivar, no borrar |
| `subscriptions` | Estado actual, períodos, gracia, flags, snapshots al renovar | `id`, `workshop_id`, `created_at` | Vida del taller + plazo legal |
| `subscription_events` | Ninguno (append-only) | Todo | 10 años [HIPÓTESIS] |
| `invoices` | `status`, `paid_at`, checkout, `receipt/fiscal` datos | Importes, período, `plan_id`, moneda, `created_at` | 10 años [HIPÓTESIS] |
| `payments` | `status` monotónico, correlación (`invoice_id`, `workshop_id`) sólo de `NULL` a valor | `provider`, ids, `kind`, `parent_payment_id`, importe, moneda, `paid_at`, `provider_created_at` | 10 años [HIPÓTESIS] |
| `billing_webhook_events` | `outcome`, `processed_at`, `error`, `payment_id` | `payload`, ids, `provider_created_at` | Payload 90 días; metadatos 1 año |
| `billing_audit_logs` | Ninguno (append-only) | Todo | 10 años [HIPÓTESIS] |

### 8.2 Qué se snapshot-ea

- **`Subscription`:** `plan_code_snapshot`, `plan_name_snapshot`, `unit_amount`, `currency`, `billing_interval`. Es lo que afecta cobro e interpretación histórica.
- **`Invoice`:** período, moneda, neto, IVA, total. El importe facturado no cambia aunque cambie el plan o el precio del catálogo.
- **No se snapshot-ean features ni límites** en el MVP: se resuelven en vivo desde `Plan`/`PlanFeature`. Si el PM pide grandfathering, se agrega `entitlements_snapshot Json?` o `PlanVersion` (post-MVP).

### 8.3 Reconstrucción del historial

1. `subscription_events` ordenado por `created_at`: qué pasó y cuándo.
2. `subscriptions`: estado vigente.
3. `invoices` + `payments`: qué se facturó y qué se cobró por período.
4. `billing_webhook_events`: qué dijo el proveedor, para conciliación.

Consulta “¿qué plan tenía el taller el 2026-06-01?”: el último `subscription_event` con `created_at <= fecha` y leer `to_plan_id`/`to_status`; si no hay eventos, la suscripción que solape la fecha.

### 8.4 Datos personales, fiscales y retención

- `billing_webhook_events.payload` puede contener email/nombre del pagador: **minimizar**, restringir acceso por permiso y purgar a los 90 días.
- No se guardan datos de tarjeta (PCI SAQ-A, checkout hospedado).
- `payments` sólo guarda ids opacos, importes, moneda, estado, método descriptivo.
- Facturación fiscal (CUIT, condición IVA, domicilio) queda fuera del MVP; cuando entre, `BillingProfile` + snapshot fiscal en `Invoice`.
- Retención post-cancelación (O-12): 90 días para datos operativos; historial del vehículo permanece; registros financieros por el plazo legal aplicable. **10 años es una asunción** a confirmar con legal (Anexo B).
- No se implementan jobs de purga en este diseño: se documenta la política; la ejecución es un proceso separado con aprobación explícita.

---

## 9. Multi-tenancy y seguridad a nivel de datos

### 9.1 Plataforma vs tenant

| Dato | Dueño | Tablas |
|---|---|---|
| Catálogo de planes/features | Plataforma | `features`, `plan_features`, `plans` |
| Inbox de webhooks y auditoría de plataforma | Plataforma | `billing_webhook_events`, `billing_audit_logs` |
| Suscripción, historial, facturas, pagos | Taller (tenant) | `subscriptions`, `subscription_events`, `invoices`, `payments` |

La suscripción se asocia al **taller como organización** (`workshop_id`), no a una sucursal ni a un usuario. Dealership no se monetiza en el MVP: la vinculada 1:1 opera bajo la suscripción del taller; la no vinculada es un acuerdo enterprise fuera del sistema (D-01/O-10). No hay `tenant_type` ni `billing_account_id`.

### 9.2 Aislamiento

- **Toda** tabla comercial del tenant lleva `workshop_id` con FK (`subscription_events`, `invoices`, `billing_audit_logs`; `payments` nullable sólo hasta correlación).
- El `workshop_id` se toma del **Active Context** (sesión/guard), nunca del body/query.
- Repositorios: toda query de tenant incluye `where: { workshopId }`. Un `findUnique({ id })` sin scope es un bug de seguridad.
- Admin de plataforma: queries cross-tenant explícitas, con contexto `PLATFORM` y auditoría en `billing_audit_logs`.
- **RLS:** no se propone en el MVP (decisión del registro). Es una capa nueva que requiere roles de conexión y no tiene precedente en el repo. Si Security la pide, se evalúa como proyecto aparte.
- Los índices compuestos por `workshop_id` sirven tanto al aislamiento como al rendimiento.

### 9.3 Seguridad del cobro

- Verificar firma/secreto del webhook **antes** de parsear y persistir.
- Idempotencia obligatoria (replay).
- No confiar en `workshop_id` del payload del proveedor: resolverlo por `invoice`/`payment` local.
- Rate limit en endpoints de checkout (throttler existente).
- Logs sin payload completo, email, token ni datos de tarjeta.
- Rol de base de datos de la aplicación con mínimo privilegio (no superuser).
- Permisos: `subscription.read`/`subscription.manage` para el taller; `admin.billing.read/manage/refund/pricing` para plataforma. `manage` implica `read` (D-22). La UI decide por capacidades, nunca por nombre de rol.

---

## 10. Migración por fases M0–M3

Reglas transversales: nunca `prisma migrate reset` ni operaciones destructivas sobre entornos compartidos; toda migración se prueba en copia de staging; `migrate deploy` en CI/CD; los índices parciales se crean con `migrate dev --create-only`; `ALTER TYPE ... ADD VALUE` va en migración separada.

### M0 — Inventario, respaldo y decisiones de datos

**Contenido.**
1. Contar filas: `SELECT count(*) FROM plans;`, `subscriptions;`, `plan_permissions;` y guardar el resultado.
2. `pg_dump` de esquema + datos del entorno afectado; verificar restauración.
3. Reporte de duplicados corrientes por taller (§4.1).
4. Confirmar semántica de `ends_at` (inclusivo/exclusivo) y política para `ends_at NULL`.
5. Revisar `plan_permissions` existentes: qué permisos están atados a planes.

**Rollback:** no aplica (no se cambia nada).
**Aceptación:** conteos documentados, backup verificado, decisiones de datos firmadas.

### M1 — Migración aditiva + backfill (no destructiva)

**M1a. Enum (migración separada).**
```sql
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'past_due';
```
No se puede usar el valor nuevo en la misma transacción: commit antes del backfill que lo menciona. No se puede revertir fácilmente; queda inofensivo si se revierte el resto.

**M1b. Estructura.**
- `subscriptions.created_at`: `timestamp(3) → timestamptz(6)` con `AT TIME ZONE 'UTC'`.
- `Plan`: `currency`, `trial_days`, `is_sellable`, `sort_order`, `created_at`, `updated_at` (nullable al inicio).
- `Subscription`: todas las columnas nuevas nullable (`billing_interval`, `currency`, `unit_amount`, snapshots, `started_at`, `trial_ends_at`, `current_period_*`, flags, gracia, suspensión, provider ids, `scheduled_*`, `updated_at`).
- Tablas nuevas: `features`, `plan_features`, `subscription_events`, `invoices`, `payments`, `billing_webhook_events`, `billing_audit_logs` (+ enums).
- FKs `RESTRICT`; la de `subscriptions.workshop_id` se recrea como `RESTRICT` (§10 nota).
- Secuencia `invoice_number_seq` para numeración interna.

**M1c. Backfill.**

```sql
-- Snapshots y período desde la fila legada.
UPDATE "subscriptions" s
SET
  "billing_interval" = 'monthly',
  "currency" = 'ARS',
  "unit_amount" = p."monthlyPrice",
  "plan_code_snapshot" = p."code",
  "plan_name_snapshot" = p."name",
  "started_at" = s."starts_at"::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires',
  "current_period_start" = s."starts_at"::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires',
  "current_period_end" = COALESCE(
      (s."ends_at" + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires',
      (s."starts_at" + INTERVAL '1 month')::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'
  ),
  "updated_at" = now()
FROM "plans" p
WHERE p."id" = s."plan_id";

-- Heurística documentada para anuales (revisar antes de aplicar):
UPDATE "subscriptions" s
SET "billing_interval" = 'yearly', "unit_amount" = p."yearlyPrice"
FROM "plans" p
WHERE p."id" = s."plan_id"
  AND s."ends_at" IS NOT NULL
  AND (s."ends_at" - s."starts_at") BETWEEN 360 AND 370;

-- Filas terminales legadas: ended_at para satisfacer el CHECK.
UPDATE "subscriptions"
SET "ended_at" = COALESCE(
  ("ends_at" + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires',
  "created_at"
)
WHERE "status" IN ('cancelled','expired') AND "ended_at" IS NULL;

-- Un evento 'imported' por suscripción migrada.
INSERT INTO "subscription_events" (id, subscription_id, workshop_id, type, to_status, to_plan_id, to_period_end, reason, metadata)
SELECT gen_random_uuid(), s."id", s."workshop_id", 'imported', s."status", s."plan_id", s."current_period_end",
       'Migración 03', jsonb_build_object('source', 'legacy_subscription')
FROM "subscriptions" s;

-- PlanPermission → Feature/PlanFeature (puente provisional; el catálogo real llega en M2).
INSERT INTO "features" (id, code, name, kind)
SELECT gen_random_uuid(), p."code", COALESCE(p."description", p."code"), 'boolean'
FROM "permissions" p
WHERE EXISTS (SELECT 1 FROM "plan_permissions" pp WHERE pp."permission_id" = p."id")
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "plan_features" (id, plan_id, feature_id)
SELECT gen_random_uuid(), pp."plan_id", f."id"
FROM "plan_permissions" pp
JOIN "permissions" p ON p."id" = pp."permission_id"
JOIN "features" f ON f."code" = p."code"
ON CONFLICT ("plan_id", "feature_id") DO NOTHING;

-- Límites desde las columnas deprecadas (única vez que se leen).
INSERT INTO "plan_features" (id, plan_id, feature_id, limit_value)
SELECT gen_random_uuid(), pl."id", f."id", pl."maxMembers"
FROM "plans" pl JOIN "features" f ON f."code" = 'limit.members'
ON CONFLICT ("plan_id", "feature_id") DO NOTHING;
-- Idem maxBranches → limit.branches y maxVehicles → limit.vehicles (NULL = ilimitado).
```

**Política de datos abiertos (`ends_at NULL`):** se asume un período de un mes desde `starts_at` y se marca el evento `imported` con `metadata {"backfill":"open_period_assumed_one_month"}` para revisión manual. Sin esta política, `SET NOT NULL` fallaría.

**M1d. Deduplicación (manual, no automática).**
```sql
SELECT workshop_id, count(*)
FROM subscriptions
WHERE status IN ('trial','active','past_due','suspended')
GROUP BY workshop_id HAVING count(*) > 1;
```
Cada grupo se revisa uno por uno (no se descarta automáticamente el más viejo: puede haber una suscripción paga). La fila que no se conserva pasa a `expired` con `ended_at`, `ended_reason='admin'` y un `subscription_event` `imported` que documenta la decisión.

**M1e. Constraints e índices** (después de backfill y dedupe): CHECKs de §4.4, `SET NOT NULL` de columnas backfilleadas, índices únicos parciales de §4.1 y los compuestos de §5.

**Aceptación.**
- `prisma validate` OK; `migrate deploy` en copia de staging OK.
- Conteos de `plans`/`subscriptions` iguales antes y después (no se pierde ninguna fila).
- Cero talleres con más de una suscripción corriente.
- Cero columnas backfilleadas en NULL; índice parcial creado.
- La aplicación actual compila y sus tests pasan (billing todavía no existe).

**Rollback:** dropear tablas/columnas/índices nuevos. El valor de enum `past_due` queda (inofensivo).

### M2 — Aplicación

**Contenido.**
1. Implementar `src/modules/billing/` + `common/entitlements/`: repositorios, casos de uso, webhook, checkout, renovación, dunning y permisos.
2. El código nuevo lee/escribe el modelo nuevo; no escribe columnas legadas.
3. Actualizar `delete-permission.handler.ts`: quitar `planPermissions` del `_count` (línea 31) y del mensaje (línea 47), y su spec.
4. Seed: features y permisos (`subscription.read`, `subscription.manage` a `owner`; `admin.billing.*` a SystemRole). Planes: `trial` oculto (`is_sellable=false`, features de Profesional, `limit.branches=1`, `limit.members=5`, `trial_days=14`). Los planes pagos se cargan con datos comerciales cuando existan (O-14: precio pendiente); no se inventan precios finales.
5. Migrar consumidores de `PlanPermission` antes de cualquier drop.

**Aceptación.**
- Checkout sandbox end-to-end: intención → checkout → webhook → factura pagada → suscripción activa.
- Webhook repetido: no duplica (200 idempotente).
- Dos pagos concurrentes: un solo aprobado; una sola activación.
- Dos renovaciones concurrentes: una factura.
- Tests de aislamiento multi-tenant: taller A no ve facturas/pagos de B.
- `delete-permission` spec verde sin `planPermissions`.
- Job de dunning: `past_due` con gracia vencida bloquea escritura aunque el job no haya corrido.

**Rollback:** feature flag / redeploy de la versión anterior. Las tablas nuevas quedan sin uso.

### M3 — Contract y limpieza (destructiva)

**Contenido.**
1. Dropear `subscriptions.starts_at`, `subscriptions.ends_at` (nadie las lee).
2. Dropear `plan_permissions` (handler y seed ya actualizados) y `Permission.planPermissions` del schema.
3. Normalizar columnas camelCase de `Plan` a snake_case (`maxMembers → max_members`, `monthlyPrice → monthly_price`, etc.) y recrear CHECKs con los nombres nuevos. **Requiere aprobación final del TL**; si no se aprueba, se conservan los nombres.
4. Dropear `Plan.max_members/max_branches/max_vehicles` (fin de la deprecación D-17).
5. Unificar `Plan.monthly_price/yearly_price` a `Decimal(12,2)`.
6. Dropear índices superseded (`subscriptions_status_idx`, `subscriptions_workshop_id_idx`).

**Aceptación:** `rg` sin referencias a `PlanPermission`, `starts_at`/`ends_at` legadas ni `Plan.max*`; `migrate deploy` en staging; backup previo; tests verdes.

**Rollback:** restaurar backup (fase destructiva). Por eso va al final, con ventana y aprobación.

---

## 11. Evolución futura

| Capacidad | Punto de extensión |
|---|---|
| Prorrateo | `subscription_periods` + `invoice_lines`; importes por línea; CHECK de descuento. |
| Add-ons / múltiples ítems | `subscription_items`; `Invoice` con varias líneas. |
| Multi-proveedor / múltiples intenciones | `provider` ya es string; `PaymentOrder` si el checkout lo exige; unicidad `(provider, provider_preference_id)`. |
| Facturación fiscal ARCA | `billing_profiles`, numeración fiscal, snapshot fiscal en `Invoice`; `Invoice` interna se conserva como comprobante. |
| Grandfathering | `entitlements_snapshot Json?` en `Subscription` o `PlanVersion`. |
| Repricing automático | `scheduled_unit_amount` + job + aviso de 30 días; o `PlanVersion`. |
| Medios de pago tokenizados | `payment_methods` (nunca PAN); hoy sólo id opaco. |
| Cuenta de facturación superior (Dealership/grupo) | `billing_accounts` y `tenant_type`; migración de `workshop_id` a la cuenta. |
| RLS | Políticas por rol de conexión; proyecto aparte con Security. |
| Outbox durable | Si se pierden notificaciones post-commit; no para dinero (la transacción ya es durable). |
| Ledger contable | Doble entrada sobre `payments`/`invoices`; post-MVP. |

---

## 12. Riesgos

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | Pasarela no integrada aún (Mercado Pago + transferencia manual, O-16) | Alto | Esquema agnóstico: `provider` string y adaptadores (D-26) |
| R2 | Monto/moneda manipulados en webhook | Alto | Validar contra `Invoice` antes de aplicar; activar sólo por `ApplyPaymentToSubscription` (D-18) |
| R3 | Webhook fuera de orden | Alto | `provider_created_at` + transición monotónica + nunca retroceder terminales |
| R4 | `provider_event_id` inestable en algún proveedor | Medio | El adaptador deriva una clave canónica documentada |
| R5 | Datos preexistentes en entornos desplegados | Alto | M0 obligatorio: contar y respaldar; nunca asumir vacío |
| R6 | `ends_at` inclusivo/exclusivo mal asumido | Medio | Confirmar antes de M1; test con filas de ejemplo |
| R7 | Deduplicación de suscripciones vigentes | Alto | Revisión manual, no descarte automático; migración aborta si queda duplicado |
| R8 | `PlanPermission` acoplada al handler de administración | Medio | Secuencia M1→M2→M3; no dropear antes |
| R9 | Drift de índices parciales con Prisma | Medio | `migrate dev --create-only`; documentado; nunca “corregir” desde el schema |
| R10 | `ALTER TYPE ADD VALUE` en la misma transacción | Medio | Migración separada |
| R11 | Doble fuente de límites durante transición | Medio | D-17: la app no lee `Plan.max*` una vez desplegado billing |
| R12 | Reutilización de `provider_subscription_id` | Bajo | Índice único parcial sólo para filas corrientes |
| R13 | Numeración de factura concurrente | Bajo | Secuencia PostgreSQL, no `max+1` |
| R14 | Discrepancia cross-tenant entre factura y pago | Alto | Validación transaccional + test; FK compuesta opcional (§4.5) |
| R15 | Job caído (in-process) | Medio | Advisory lock + endpoint manual + alertas |
| R16 | PII en payloads/auditoría | Medio | Minimizar, permisos, retención 90 días del payload |
| R17 | Retención legal de 10 años no confirmada | Medio | Asunción documentada; confirmar con legal antes de fijar en código |
| R18 | Abuso de trial por CUIT nulo | Medio | Verificación manual/admin; `Workshop.taxId` único cuando existe |
| R19 | Cache de entitlements multi-instancia | Medio | TTL corto + invalidación post-commit (fuera de DB) |
| R20 | Impersonación con billing | Alto | Mutaciones prohibidas; actor real en auditoría |

---

## 13. Decisiones O resueltas (impacto en persistencia)

Todas resueltas por el dueño del producto el 2026-12-12 (`06-DECISION-LOG.md §3`). No se reabren.

| ID | Resolución | Impacto en el modelo |
|---|---|---|
| O-01 | Gracia 10 días, configurable, persistida | `past_due_since`, `grace_ends_at`, índice `(status, grace_ends_at)` |
| O-02 | Suspensión: cerrar lo abierto, bloquear lo nuevo; billing y exportación permitidos | Sin cambio de schema; guards + eventos |
| O-03 | Trial 14 días, sin tarjeta, plan trial con features Profesional, 1 sucursal/5 miembros | `plans.trial_days`, plan `trial` oculto, `subscriptions.trial_ends_at` |
| O-04 | Sin free tier en MVP | No se siembra plan `free`; `expired` es terminal sin entitlements operativos |
| O-05 | Manager puede leer con `subscription.read` | Permiso `subscription.read` en seed |
| O-06 | Cambio de plan al próximo período; admin inmediato sin dinero; sin prorrateo | Update in-place + `subscription_event`; sin tablas de prorrateo |
| O-07 | Downgrade permitido con aviso, sin borrar; bloquear nuevas altas excedidas | Sin cambio de schema; límites desde `PlanFeature` |
| O-08 | ARS ajustable, IVA incluido, aviso 30 días | `currency`, `scheduled_unit_amount`, `scheduled_amount_effective_at` |
| O-09 | Comprobante interno + Factura A/B manual; ARCA post-MVP | `Invoice.number`, `receipt_url`, `fiscal_invoice_number` |
| O-10 | Dealership fuera del MVP | Sin tablas de billing para Dealership |
| O-11 | `maxVehicles` blando, inicial `null`, medidor informativo | `PlanFeature.limit_value NULL`; sin enforcement |
| O-12 | Retención 90 días operativa; historial permanece; financieros plazo legal | Política documentada; sin tablas de purga |
| O-13 | Sin add-ons | Sin `SubscriptionItem` |
| O-14 | Planes Esencial/Profesional/Red; precio pendiente | Seed de códigos/nombres; precios comerciales cuando existan |
| O-15 | Híbrido: trial self-service, contratación asistida | Checkout en `Invoice`; feature flag para self-service |
| O-16 | Mercado Pago + transferencia manual | `provider` string; adaptadores |
| O-17 | Descuento anual ~2 meses | `billing_interval`, `yearly_price` |
| O-18 | Refunds sólo admin con `admin.billing.refund` | Filas de reversa en `Payment`; permiso en seed |
| O-19 | Fuente única de límites: `PlanFeature.limitValue` | `Plan.max*` deprecadas y eliminadas en M3 |
| O-20 | IVA incluido en el precio, discriminado en comprobante | `subtotal`/`tax_amount`/`total` con CHECK |

---

## Anexo A — Disensos registrados

No reabren decisiones; documentan la posición minoritaria y su resultado.

| Tema | Posición minoritaria | Resolución vigente | Estado |
|---|---|---|---|
| Modelo de pagos | Revisión 03 (DB) recomendó `PaymentOrder + PaymentTransaction` | D-15: `Invoice + Payment inmutable + BillingWebhookEvent` | Cerrada |
| Límites | TL Backend prefería `Plan.max*` en el MVP | D-17/O-19: `PlanFeature.limitValue` | Cerrada (nota en el registro) |
| Gracia | Backend default 5 días | O-01: 10 días | Cerrada |
| Upgrade | PM D-PM-06: inmediato con diferencia | O-06: próximo período; admin inmediato sin dinero | Cerrada |
| Downgrade | Frontend: bloquear hasta regularizar | O-07: permitir con aviso | Cerrada |
| Reactivación | PM CU-05: reutilizar la suscripción | D-09: fila nueva; la UI muestra la corriente | Cerrada |
| Free tier | Backend: fallback a plan `free` | O-04: sin free tier | Cerrada |
| Datos fiscales / medios de pago / comprobantes descargables | Frontend: self-service en MVP | Postergado: `Workshop` en lectura + comprobante por email; `BillingProfile` post-MVP | Diferida |
| Prorrateo | Frontend: monto prorrateado | Sin prorrateo (D-10) | Cerrada |
| `Plan` camelCase | Nadie se opuso; requiere aprobación final | Rename en M3 si el TL lo aprueba | Pendiente de aprobación final |

## Anexo B — Supuestos a confirmar

1. **`ends_at` inclusivo** en el backfill (si es exclusivo, no sumar un día).
2. **Retención legal de 10 años** para registros financieros (asunción, confirmar con legal).
3. **Tasa y redondeo de IVA** (la política IVA incluido está decidida; el cálculo exacto es de aplicación).
4. **Heurística de intervalo anual** (360–370 días) para filas legadas.
5. **Política de períodos abiertos** (`ends_at NULL`): un mes asumido + revisión manual.
6. **Precios comerciales** de Esencial/Profesional/Red (O-14: pendientes de definición comercial).
7. **Clave canónica de evento** por proveedor (Mercado Pago puede no tener id estable).
8. **Semántica de `maxVehicles`** para el medidor (cuál conjunto se cuenta).
9. **`cancelled_at` vs `ended_at`**: aquí se define `cancelled_at` = solicitud/aplicación de baja; `ended_at` = fin de vigencia.
10. **Estados de reversa**: `refunded`/`charged_back` se usan sólo en filas `kind=refund|chargeback`; la fila original permanece `approved` (lectura consistente con D-15).

---

**Fin del documento.**
