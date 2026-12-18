# 02 — Diseño de dominio: planes, suscripciones, pagos y entitlements

> **Proyecto:** Autentia · **Estado:** FINAL (documento reconstruido)
> **Autor:** Technical Lead Backend · **Fecha de diseño:** 2026-12-12 · **Reconstrucción:** 2026-12-18
> **Alcance:** diseño de dominio y técnica. No incluye implementación, migraciones, endpoints ejecutables ni UI.
> **Contrato vinculante:** `06-DECISION-LOG.md`. Ante cualquier contradicción con este documento, rige el 06.
> **Documentos relacionados:** `05-PAYMENT-INTEGRATION.md` (proveedores y facturación), `06-DECISION-LOG.md` (decisiones D-xx / O-xx).

Leyenda de etiquetas usadas en este documento:

| Etiqueta | Significado |
|---|---|
| **[D]** | Decisión cerrada en el 06 (D-xx u O-xx). No se reabre. |
| **[V]** | Verificado hoy contra el repositorio (`schema.prisma`, `app.module.ts`, `src/common`, `src/modules`). |
| **[HIPÓTESIS]** | Valor o comportamiento de trabajo, sujeto a confirmación. |

---

## 0. Resumen ejecutivo

1. El tenant monetizado del MVP es el **Workshop** [D-01]. Personal no paga, Dealership queda fuera del billing y Platform no se monetiza.
2. El dominio comercial se separa en tres contextos dentro de un módulo `billing` (**catálogo**, **suscripciones**, **pagos**) y una proyección de lectura transversal (**entitlements**) en `common/entitlements`.
3. **Feature ≠ Permission** [D-12]. `Permission` queda para RBAC; `Feature`/`PlanFeature` describen capacidades del producto.
4. El modelo financiero del MVP es **`Invoice` (intención por período) + `Payment` (hecho inmutable del proveedor) + `BillingWebhookEvent` (inbox idempotente)** [D-15]. No se crean `PaymentOrder` ni `PaymentTransaction`.
5. **Un pago aprobado no activa una suscripción.** La activación es una decisión de negocio: `ApplyPaymentToSubscription` valida factura, monto, moneda y período antes de extender o activar [D-18].
6. La suscripción tiene seis estados persistidos (`trial`, `active`, `past_due`, `suspended`, `cancelled`, `expired`) y tres derivados (`none`, `grace`, `cancel_scheduled`) [D-13].
7. La gracia es de **10 días**, persistida en `graceEndsAt` al entrar en mora [D-06 / O-01].
8. Suspensión no significa “sin acceso”: siempre hay lectura, exportación y billing; se permite **cerrar** atenciones/OT abiertas y completar pagos [D-07 / O-02].
9. Los límites tienen una sola fuente: `PlanFeature.limitValue` [D-17 / O-19]. Sucursales y miembros son duros; vehículos, blandos [D-05 / O-11].
10. El gating se evalúa en guards (`SubscriptionAccessGuard` + `EntitlementsGuard`) y en el handler (`QuotaService`), nunca dentro del dominio de negocio.

---

## 1. Glosario canónico y vocabulario prohibido

### 1.1 Glosario canónico

Se adopta el glosario del 06 §1. Se reproduce con las precisiones técnicas necesarias para este documento.

| Término | Definición | No es |
|---|---|---|
| **Plan** | Producto comercial: precio, periodicidad, features y límites. | Un permiso, un rol o una suscripción. |
| **Feature / Entitlement** | Capacidad del producto habilitada por un plan (`work_orders`, `api_access`, `limit.members`). | Un permiso de seguridad. |
| **PlanFeature** | Relación plan ↔ feature, con `limitValue` opcional (`null` = ilimitado). | Reemplazo de `Permission`. |
| **Subscription** | Contrato comercial de un `Workshop` con Autentia: plan, estado, período y precio acordado. | El pago o la factura. |
| **Billing period** | Intervalo semiabierto `[start, end)` por el que se cobra. | El mes calendario necesariamente. |
| **Invoice** | Documento **interno** de período: qué se debía pagar, cuándo vencía y en qué estado está. | La factura fiscal AFIP/ARCA en el MVP. |
| **Payment** | Hecho reportado por el proveedor de pagos: una fila **inmutable** por pago/intento identificado. | La intención de cobro ni la suscripción. |
| **BillingWebhookEvent** | Evento crudo recibido del proveedor, en inbox idempotente. | Un evento de dominio. |
| **SubscriptionEvent** | Historial append-only de cambios de la suscripción (estado, plan, período, precio, actor, motivo). | Un log técnico. |
| **BillingAuditLog** | Auditoría de acciones administrativas sobre catálogo, suscripciones y pagos. | Visible al taller. |
| **Grace** | Ventana entre vencimiento impago y suspensión: `past_due && now < graceEndsAt`. | Un estado persistido. |
| **Trial** | Período de prueba con plan oculto `trial`. | Un plan gratuito permanente. |
| **Dunning** | Proceso de reintentos, avisos y suspensión por impago. | Un estado. |
| **Prorrateo** | Ajuste de importe al cambiar de plan a mitad de período. | No se usa en el MVP. |
| **Tenant** | Organización aislada. En billing MVP: `Workshop`. | El usuario. |
| **Entitlements efectivos** | Proyección de lectura: features y límites que aplican a un taller ahora. | Una tabla persistida. |
| **Acceso (access mode)** | Clasificación operativa del estado: `FULL`, `GRACE`, `READ_ONLY`, `NO_SUBSCRIPTION`. | El estado persistido. |

### 1.2 Vocabulario prohibido

Estas expresiones no deben aparecer en código, API, UI ni documentos nuevos:

| Prohibido | Usar en su lugar | Motivo |
|---|---|---|
| “Factura” para `Invoice` interna | **Comprobante** / `Invoice` interna | `Invoice` no es fiscal en el MVP [D-16]. |
| “Plan gratuito” / `free` en MVP | Sin plan; `none`/`expired` sin features operativas | No hay free tier [D-03 / O-04]. |
| `cancel_scheduled` como estado persistido | `cancelAtPeriodEnd = true` | Derivado [D-08 / D-13]. |
| `pending_payment` como estado de suscripción | Estado de `Invoice`/`Payment` | [D-13]. |
| `QUOTA_EXCEEDED` | `PLAN_LIMIT_REACHED` | [D-24]. |
| `SUBSCRIPTION_SUSPENDED` / `SUBSCRIPTION_EXPIRED` como códigos propios | `SUBSCRIPTION_ACCESS_BLOCKED` + `errors.reason` | [D-24]. |
| `PaymentOrder` / `PaymentTransaction` en MVP | `Invoice` / `Payment` | [D-15]. |
| “Payment mutable” o `approved → refunded` sobre la misma fila | Reverso como **fila nueva** (`kind = refund/chargeback`) | [D-15] + inmutabilidad. |
| `grace` como estado persistido | `past_due` + `graceEndsAt` | [D-13]. |
| “El webhook activa la suscripción” | `ApplyPaymentToSubscription` decide | Regla RN-401. |
| `tenantType` / `billingAccountId` | `workshopId` | Sin evidencia de demanda [D-01]. |
| “Prorrateo” / “diferencia prorrateada” | Cambio al próximo período | [D-10]. |
| “Feature = permiso” | Feature habilita capacidad; rol habilita permiso | [D-12]. |
| `Plan.maxMembers` como fuente de límites | `PlanFeature.limitValue` | [D-17]. |
| “Suspender = desactivar taller” | Estado comercial separado de `Workshop.isActive` | [D-07]. |
| “Sin acceso” para suspendidos/vencidos | **Sin escritura**, con lectura y exportación | [D-07]. |

---

## 2. Bounded contexts, módulos y dependencias

### 2.1 Contextos

| Contexto | Tipo | Responsabilidad | No hace |
|---|---|---|---|
| **catalog** | Subcontexto de `billing` | Planes, features, `PlanFeature`, precios y límites. | No decide acceso ni cobra. |
| **subscriptions** | Subcontexto de `billing` | Ciclo de vida, períodos, estado, dunning, cambios de plan, historial. | No conoce SDKs de pago. |
| **payments** | Subcontexto de `billing` | `Invoice`, `Payment`, inbox de webhooks, checkout, refunds, conciliación, puerto/adaptador. | No decide features ni el estado de negocio de la suscripción. |
| **entitlements** | Contrato transversal (`src/common/entitlements`) | Proyección de lectura, guards, decoradores, cuotas, caché. | No escribe datos comerciales. |
| **workshops** | Módulo de dominio existente | Dueño de la identidad del taller y sus miembros/sucursales. | No conoce planes ni precios. |
| **administration** | Superficie de plataforma | Administración de usuarios, talleres, catálogos y menú de plataforma. | No implementa reglas de billing. |

`admin` no es un contexto de dominio: es una superficie de casos de uso de plataforma sobre catálogo, suscripciones y pagos.

### 2.2 Estructura propuesta

```text
src/modules/billing/
├── billing.module.ts
├── tokens.ts
├── catalog/
│   ├── commands/
│   ├── queries/
│   └── repositories/
├── subscriptions/
│   ├── commands/            # start-trial, change-plan, cancel, reactivate,
│   │                        # activate-from-payment, suspend, expire
│   ├── queries/
│   ├── services/            # period-service, state-machine, dunning-service
│   ├── repositories/
│   └── events/
├── payments/
│   ├── commands/            # create-checkout, apply-payment, process-webhook,
│   │                        # refund, reconcile, register-manual-payment
│   ├── queries/
│   ├── providers/           # payment-provider.port.ts, mercadopago.adapter.ts,
│   │                        # manual-transfer.adapter.ts, mock.adapter.ts
│   ├── repositories/
│   └── listeners/
├── controllers/
│   ├── workshop-billing.controller.ts   # /billing/*
│   ├── admin-billing.controller.ts      # /admin/billing/*
│   └── payment-webhook.controller.ts    # /webhooks/payments/:provider
└── jobs/
    ├── trial-expiry.job.ts
    ├── renewal.job.ts
    ├── dunning.job.ts
    ├── scheduled-cancellation.job.ts
    └── reconciliation.job.ts

src/common/entitlements/
├── entitlements.module.ts       # @Global (precedente: CacheModule, PrismaModule)
├── feature.decorator.ts         # @RequiresFeature(...)
├── suspension.decorator.ts      # @AllowsDuringSuspension(...)
├── bypass.decorator.ts          # @BypassSubscriptionAccess()
├── entitlements.guard.ts
├── subscription-access.guard.ts
├── entitlements.resolver.ts
├── entitlements.cache.ts
├── quota.service.ts
└── types.ts                     # FeatureKey, AccessMode, EffectiveEntitlements
```

### 2.3 Reglas de dependencia

```text
módulos de dominio (vehicles, maintenance, workshops, care-episodes, ...)
        └──> common/entitlements        (solo guards/decoradores; NUNCA billing)

billing
        ├──> common                    (prisma, context, authz, mail, cache, events)
        ├──> common/entitlements       (tipos + invalidación de caché)
        ├──> workshops                 PROHIBIDO: usa workshopId del contexto y la FK de DB
        └──> administration            PROHIBIDO: billing expone sus propios endpoints admin

administration ──> billing            solo composición de menú/permisos; sin lógica

common ──> billing                     PROHIBIDO (evita el ciclo)
entitlements ──> billing               PROHIBIDO (lee Prisma directamente)
```

Reglas adicionales:

- **Dentro de `billing`:** `catalog` no importa `payments`; `subscriptions` no importa `providers`; `payments` no decide transiciones de suscripción (las ejecuta a través de un servicio de aplicación de `subscriptions`).
- **El flujo pago → suscripción** vive en `payments/commands/apply-payment` y llama a un servicio de `subscriptions` dentro de la **misma transacción** de Prisma.
- **Los módulos de dominio no reciben `Entitlement` ni `Plan` en sus handlers.** Reciben `CurrentContext`; el guard ya decidió.
- **El trial no se crea desde `workshops`.** Se inicia explícitamente con `POST /billing/trial/start` o por acción de plataforma; así se evita que un módulo de dominio dependa de billing.
- **`common` nunca importa `billing`.** La dirección es billing → common.
- **`entitlements` no importa `billing`.** Lee las tablas comerciales con `PrismaService`, igual que `PermissionResolver` lee roles y permisos.

### 2.4 Separación de capas dentro de un request

```text
Request
  → CsrfOriginGuard (global, ya existe)
  → JwtAuthGuard
  → ContextGuard
  → WorkshopOnlyGuard            (rutas WORKSHOP-only)
  → PermissionsGuard             (RBAC: ¿puede el usuario?)
  → SubscriptionAccessGuard      (cuenta: ¿puede el tenant escribir?)
  → EntitlementsGuard            (plan: ¿incluye esta feature?)
  → Handler
      → QuotaService             (límites numéricos, dentro de transacción)
      → Regla de negocio / repositorio
```

Ningún guard conoce el plan; ningún handler pregunta por el rol.

---

## 3. Modelo de dominio

### 3.1 Agregados y entidades

| Agregado / entidad | Contexto | Raíz | Mutabilidad | Scope de tenant |
|---|---|---|---|---|
| **Plan** (+ `PlanFeature`) | catalog | Plan | Mutable con auditoría | Plataforma |
| **Feature** | catalog | Feature | Mutable con auditoría | Plataforma |
| **Subscription** (+ `SubscriptionEvent`) | subscriptions | Subscription | Estado mutable; historia append-only | `workshopId` |
| **Invoice** | payments | Invoice | Estado controlado; importe inmutable | `workshopId` |
| **Payment** | payments | Payment | **Inmutable** (reversos = filas nuevas) | `workshopId` nullable hasta correlación |
| **BillingWebhookEvent** | payments | BillingWebhookEvent | `outcome`/`processedAt` mutables | Sin tenant (se correlaciona después) |
| **BillingAuditLog** | billing/admin | BillingAuditLog | Append-only | Plataforma |
| **EffectiveEntitlements** | entitlements | — (proyección) | No se persiste | `workshopId` |

### 3.2 Modelo conceptual

No es Prisma final ni una migración; documenta campos y relaciones que el diseño requiere.

```text
Feature(id, code UQ, name, description, kind: BOOLEAN|LIMIT, unit?, isActive,
        createdBy?, updatedBy?, createdAt, updatedAt)

Plan(id, code UQ, name, description, currency CHAR(3),
     monthlyPrice Decimal(12,2), yearlyPrice Decimal(12,2),
     trialDays?, sortOrder?, isActive, createdBy?, updatedBy?, createdAt, updatedAt)
     -- Plan.maxMembers / maxBranches / maxVehicles: DEPRECADAS [D-17]

PlanFeature(id, planId, featureId, limitValue?, UQ(planId, featureId))
     -- limitValue NULL = ilimitado

Subscription(id, workshopId, planId,
             status: trial|active|past_due|suspended|cancelled|expired,
             interval: monthly|yearly,
             priceAmount Decimal(12,2), currency CHAR(3),   -- snapshot del período en curso
             currentPeriodStart timestamptz(6), currentPeriodEnd timestamptz(6),
             trialEndsAt?, cancelAtPeriodEnd Bool,
             pastDueSince?, graceEndsAt?, suspendedAt?,
             suspensionSource: dunning|admin?,
             endedAt?, endedReason: voluntary|non_payment|trial|admin|fraud?,
             pendingPlanId?, pendingInterval?,
             provider?, providerCustomerId?, providerSubscriptionId?,
             providerPaymentMethodId?,
             createdAt, updatedAt)

SubscriptionEvent(id, subscriptionId, type, fromStatus?, toStatus?,
                  fromPlanId?, toPlanId?, fromPeriodEnd?, toPeriodEnd?,
                  sourceInvoiceId?, sourcePaymentId?, actorUserId?,
                  reason?, metadata Json?, createdAt)

Invoice(id, workshopId, subscriptionId?, planId,
        number? BIGINT UQ (secuencia interna), status: draft|open|paid|void|uncollectible,
        periodStart timestamptz(6), periodEnd timestamptz(6),
        amount Decimal(12,2), currency CHAR(3), dueAt timestamptz(6),
        idempotencyKey, UQ(workshopId, idempotencyKey),
        providerPreferenceId?, checkoutUrl?, checkoutExpiresAt?,
        receiptUrl?, fiscalInvoiceNumber?,
        paidAt?, voidedAt?, createdAt, updatedAt)
        -- UQ(subscriptionId, periodStart) WHERE status <> 'void'  (propuesto)

Payment(id, invoiceId?, workshopId?, subscriptionId?,
        provider, providerPaymentId, UQ(provider, providerPaymentId),
        status: pending|approved|rejected|refunded|charged_back,
        kind: payment|refund|chargeback, parentPaymentId?,
        amount Decimal(12,2), currency CHAR(3), feeAmount?, netAmount?,
        providerCreatedAt, paidAt?, rawStatus?, createdAt)

BillingWebhookEvent(id, provider, providerEventId, UQ(provider, providerEventId),
                    type, action?, providerObjectId?, externalReference?,
                    payload Json, providerCreatedAt,
                    outcome: received|processed|ignored|orphan|failed,
                    errorCode?, error?, receivedAt, processedAt?)

BillingAuditLog(id, actorUserId?, action, entityType, entityId,
                before Json?, after Json?, reason, createdAt)
```

### 3.3 Invariantes

| # | Invariante | Dónde se garantiza |
|---|---|---|
| I-1 | Una sola suscripción corriente por taller: `UNIQUE(workshop_id) WHERE status IN ('trial','active','past_due','suspended')`. | Índice único parcial (SQL de migración) [D-14] |
| I-2 | `periodStart < periodEnd` y `graceEndsAt >= pastDueSince` cuando existen. | CHECK de DB + validación de servicio |
| I-3 | `Payment(provider, providerPaymentId)` único. | Constraint de DB |
| I-4 | `BillingWebhookEvent(provider, providerEventId)` único. | Constraint de DB |
| I-5 | Una `Invoice` no puede tener dos `Payment` aprobadas de tipo `payment` (propuesto). | Índice único parcial `(invoice_id) WHERE kind='payment' AND status='approved'` |
| I-6 | `Invoice(workshopId, idempotencyKey)` único. | Constraint de DB |
| I-7 | Importes `>= 0`; moneda ISO-4217 de 3 letras. | CHECK de DB |
| I-8 | FKs financieras `RESTRICT` desde `Workshop`; nunca cascada [D-20]. | Migración |
| I-9 | `Payment` nunca se actualiza en monto, moneda, `providerPaymentId`, `paidAt` ni `kind`. | Repositorio sin métodos de update de esos campos + auditoría |
| I-10 | Un estado terminal (`cancelled`, `expired`) no vuelve a `active` por webhook [D-18]. | Update condicional por estado esperado |

---

## 4. Reglas de negocio

Convención: `RN-xxx`. Son normativas para implementación y tests. Las marcadas [D] provienen del 06; las demás son decisiones de diseño de este documento.

### 4.1 Tenant e identidad

| ID | Regla |
|---|---|
| **RN-101** | El único tenant monetizado del MVP es `Workshop` [D-01]. Personal no se gatea por plan. Una Dealership vinculada 1:1 opera bajo la suscripción de su taller; una Dealership sin taller es un acuerdo enterprise fuera del sistema. |
| **RN-102** | `workshopId` proviene siempre de `CurrentContext` (o del scope resuelto por el guard), nunca de body, query ni path libre. Los repositorios de billing lo exigen como argumento. |
| **RN-103** | Una sola suscripción corriente por taller [D-14]. Un upgrade/downgrade es in-place; una reactivación desde estado terminal crea una fila nueva [D-09]. |
| **RN-104** | El historial del vehículo (`core_history`) nunca se bloquea por plan [D-12]. Es la capacidad base no gateable. |
| **RN-105** | Suspender, cancelar o vencer una suscripción **no** modifica `Workshop.isActive` ni el estado operativo del taller [D-07]. |
| **RN-106** | En contexto `PERSONAL`, `DEALERSHIP` o `PLATFORM` los guards de entitlement no aplican gating de taller; la autorización del handler decide (mismo patrón que `ConditionalPermissionsGuard`). |

### 4.2 Catálogo y planes

| ID | Regla |
|---|---|
| **RN-201** | `Feature` describe capacidades del producto; `Permission` describe acciones de seguridad. No se mezclan [D-12]. |
| **RN-202** | `PlanFeature.limitValue` es la única fuente de límites [D-17]. `null` significa ilimitado. Las columnas `Plan.max*` no se leen una vez desplegado billing. |
| **RN-203** | `PlanPermission` está deprecada. No se usa para resolver entitlements; se backfillea y se elimina en la fase de contract. |
| **RN-204** | Los códigos de feature son estables y no se renombran (`work_orders`, `limit.members`). Renombrar requiere migración de datos y alias. |
| **RN-205** | Una suscripción tiene un solo plan. Sin add-ons, ítems, cupones ni seats en el MVP [D-03 / O-13]. |
| **RN-206** | Cambios de catálogo: features y límites aplican en vivo a las suscripciones (con invalidación de caché); cambios de **precio** aplican a renovaciones nuevas con aviso de 30 días [O-08]. |
| **RN-207** | El plan `trial` es oculto y no vendible; no aparece en el comparador [D-11]. |

### 4.3 Suscripción y ciclo de vida

| ID | Regla |
|---|---|
| **RN-301** | Estados persistidos: `trial`, `active`, `past_due`, `suspended`, `cancelled`, `expired` [D-13]. Derivados: `none` (sin fila), `grace` (`past_due && now < graceEndsAt`), `cancel_scheduled` (`active && cancelAtPeriodEnd`). |
| **RN-302** | Solo se transita por la máquina de estados de §5. Un estado terminal no se reactiva: se crea una suscripción nueva [D-09 / D-13]. |
| **RN-303** | Períodos en `timestamptz(6)`, intervalo semiabierto `[start, end)`, cálculo calendario en `America/Argentina/Buenos_Aires` con clamp de fin de mes (31/01 → 28/02) [D-19]. |
| **RN-304** | Renovación: la `Invoice` del período siguiente se emite antes del vencimiento y vence al inicio del período nuevo. El período se extiende solo cuando el pago se aplica (RN-404). |
| **RN-305** | Cancelación por defecto: `cancelAtPeriodEnd = true`; la suscripción sigue `active` hasta el fin del período y luego pasa a `cancelled` (baja voluntaria) [D-08]. |
| **RN-306** | Reactivación: desde `suspended` por dunning, un pago puede reactivar; desde `suspended` por admin, solo un admin. Desde `cancelled`/`expired` se crea una suscripción nueva [D-09]. |
| **RN-307** | Cambio de plan self-service: programado al próximo período, sin prorrateo. Admin puede aplicarlo inmediato sin movimiento de dinero, auditado [D-10 / O-06]. |
| **RN-308** | Downgrade con exceso: se permite con aviso, no se borra nada y se bloquean **nuevas** altas por encima del tope [D-10 / O-07]. |
| **RN-309** | Trial: 14 días, sin tarjeta, plan `trial` con features de Profesional y límites `branches=1`, `members=5`; uno por taller/CUIT; extensión manual una vez por admin [D-11 / O-03]. |
| **RN-310** | Gracia: 10 días, persistida en `graceEndsAt` al entrar en mora. Se cuenta desde el vencimiento del período, no desde la ejecución del job. No se recalcula retroactivamente [D-06 / O-01]. |
| **RN-311** | Al vencer la gracia se suspende; luego de un período de retención se expira. `endedReason` distingue `voluntary`, `non_payment`, `trial`, `admin`, `fraud` [D-08]. |
| **RN-312** | El importe autoritativo es el de la `Invoice` del período. La suscripción conserva un snapshot del precio del período en curso; la renovación toma el precio vigente del plan con aviso de 30 días, y el plan anual respeta el período contratado (ver anexo A-1). |
| **RN-313** | El descuento anual es equivalente a dos meses (~17%) con cláusula de ajuste [O-17]: `yearlyPrice ≈ monthlyPrice × 10`. |

### 4.4 Pagos

| ID | Regla |
|---|---|
| **RN-401** | **Un pago aprobado no activa una suscripción.** Es un hecho financiero; la activación/renovación la decide `ApplyPaymentToSubscription`, validando que la `Invoice` esté abierta, que el `Payment` esté aprobado, que monto y moneda coincidan y que el período sea aplicable [D-18]. |
| **RN-402** | `Payment` es inmutable. Un refund o chargeback se registra como **fila nueva** (`kind = refund | chargeback`, `parentPaymentId`, id propio del proveedor). Nunca se muta la fila original [D-15 / D-27]. |
| **RN-403** | `Invoice` representa la intención de cobro. Su importe y período no se reescriben; se anula (`void`) y se emite otra si hay error. |
| **RN-404** | Aplicación de pago válida: `Invoice.status = open`; `Payment.status = approved`; `Payment.amount = Invoice.amount` y misma moneda; `Payment.invoiceId` (o correlación) coincide; la suscripción no es terminal. Caso contrario: se registra el pago, **no** se aplica y queda para revisión manual. |
| **RN-405** | La aplicación es idempotente: `UPDATE invoices SET status='paid' WHERE id=:id AND status='open'`. Si no afecta filas, es no-op exitoso. |
| **RN-406** | Un pago no se aplica a una suscripción `cancelled` o `expired`. Se registra y se alerta; la reactivación es una suscripción nueva [D-09]. |
| **RN-407** | La correlación es por `externalReference = invoice.id`. Nunca se confía en un `workshopId` del payload del proveedor. |
| **RN-408** | El monto siempre se calcula en el servidor desde el plan/`Invoice`. El cliente nunca envía precio. |
| **RN-409** | Refund/chargeback no restauran ni revocan acceso automáticamente: el admin decide [D-27 / O-18]. |
| **RN-410** | No hay pagos parciales en el MVP. Un pago con monto distinto se registra como `approved` del proveedor pero no se aplica; revisión manual. |
| **RN-411** | Checkout hospedado. El backend nunca recibe PAN/CVV; solo ids del proveedor y, si los expone, marca y últimos 4 dígitos [D-25]. |
| **RN-412** | Un checkout reutiliza la `Invoice` abierta del mismo plan/intervalo si existe y no expiró; devuelve `reused: true`. |

### 4.5 Webhooks

| ID | Regla |
|---|---|
| **RN-501** | Verificación de firma sobre **raw body**, con secreto por proveedor y tolerancia de timestamp. Firma inválida → 4xx sin procesar. Secreto ausente → 503 (el proveedor reintenta). |
| **RN-502** | Inbox idempotente: insertar `(provider, providerEventId)` con `ON CONFLICT DO NOTHING`. Duplicado → 200. |
| **RN-503** | Transición monotónica: un evento más viejo (`providerCreatedAt` menor) nunca pisa uno más nuevo ni retrocede un estado terminal [D-18]. |
| **RN-504** | Orden de locks en la transacción: **Subscription → Invoice → Payment**. Nunca se lockea el evento del inbox. |
| **RN-505** | Respuestas: 2xx para procesado, ignorado, huérfano o duplicado; 5xx solo ante fallo transitorio de DB/infra. Un error de negocio no se reintenta devolviendo 5xx. |
| **RN-506** | Un evento huérfano no se descarta: `outcome = orphan`, se conserva para conciliación. |
| **RN-507** | Si el proveedor no envía un id de evento estable, el adaptador deriva una clave canónica documentada y testeada. |
| **RN-508** | El webhook no llama al proveedor. Procesa solo datos ya recibidos + DB. |

### 4.6 Entitlements y límites

| ID | Regla |
|---|---|
| **RN-601** | Resolución: suscripción corriente → estado y fechas → plan → `PlanFeature` → `EffectiveEntitlements`. Sin suscripción no se inventa un plan. |
| **RN-602** | No hay fallback a plan `free` [D-03]. `none`/`expired` no tienen features operativas; conservan lectura, exportación y billing. |
| **RN-603** | `suspended`, `cancelled` y `expired`: lectura y exportación siempre; sin nuevas altas ni operación; allowlist para billing, cierre de atenciones/OT abiertas y completar pagos [D-07]. |
| **RN-604** | Los guards de entitlement solo aplican en contexto `WORKSHOP` (RN-106). `super_admin` no bypassea el gating del tenant dentro de un contexto WORKSHOP. |
| **RN-605** | Dos gates separados: `SubscriptionAccessGuard` (estado de cuenta) y `EntitlementsGuard` (`@RequiresFeature`). Un taller suspendido puede tener plan Pro; uno activo puede tener plan Esencial. |
| **RN-606** | Límites duros: `limit.branches`, `limit.members`. Límites blandos: `limit.vehicles`, almacenamiento y mensajería. Las atenciones no tienen límite comercial [D-05 / O-11]. |
| **RN-607** | La cuota dura se valida en el handler de alta, dentro de la transacción; al excederse responde 409 `PLAN_LIMIT_REACHED` con `{ resource, limit, current }`. |
| **RN-608** | Los recursos existentes por encima del límite no se borran ni se desactivan automáticamente: se regularizan al reducirse o al cambiar de plan. |
| **RN-609** | La caché de entitlements es TTL LRU por `workshopId`, invalidable por evento. Nunca se cachea una decisión dependiente del tiempo: se cachean hechos (estado, fechas, features) y el guard evalúa las fechas en cada request. |
| **RN-610** | `core_history` está siempre habilitado para cualquier estado, incluso sin suscripción. |

### 4.7 Errores, seguridad y auditoría

| ID | Regla |
|---|---|
| **RN-701** | Contrato de errores: 403 `PERMISSION_DENIED` (RBAC); 402 `FEATURE_NOT_IN_PLAN`; 409 `PLAN_LIMIT_REACHED`; 403 `SUBSCRIPTION_ACCESS_BLOCKED` con `errors.reason` [D-24]. |
| **RN-702** | Durante impersonación: mutaciones de billing prohibidas; lectura permitida y auditada con el actor real [D-25]. |
| **RN-703** | FKs financieras `RESTRICT`; el borrado de taller es baja lógica (`deletedAt`, `isActive=false`) [D-20]. |
| **RN-704** | Secretos solo en variables de entorno; nunca en DB, logs ni respuestas. |
| **RN-705** | Toda acción manual de plataforma exige `reason` y deja rastro en `BillingAuditLog` (before/after). |
| **RN-706** | `SubscriptionEvent` se escribe en la misma transacción que el cambio que documenta; es append-only. |
| **RN-707** | El webhook no confía en ningún identificador de tenant del payload (RN-407). |
| **RN-708** | `POST /billing/checkout` tiene rate limit por usuario/taller; los webhooks tienen límite de tamaño de body, no throttle agresivo. |

---

## 5. Máquina de estados de la suscripción

### 5.1 Estados persistidos y derivados

| Candidato | Decisión | Motivo |
|---|---|---|
| `none` | **Derivado** | Ausencia de fila corriente. La API lo expone como `NONE`; no se persiste. |
| `trial` | **Persistido** | Tiene período, fin y features del plan `trial`. |
| `pending_payment` | **No es estado de suscripción** | Es estado de `Invoice` (`open`) / `Payment` (`pending`). |
| `active` | **Persistido** | Período pago vigente o por vencer. |
| `grace` | **Derivado** | `past_due && now < graceEndsAt`. |
| `past_due` | **Persistido** | Ancla durable de dunning y de la política de acceso; guarda `pastDueSince` y `graceEndsAt`. |
| `suspended` | **Persistido** | Bloqueo comercial por dunning o admin; permanece en el índice único parcial. |
| `cancelled` | **Persistido** | Terminal. Baja voluntaria/administrativa o inmediata. |
| `expired` | **Persistido** | Terminal. Trial no convertido o fin por impago. |
| `cancel_scheduled` | **Derivado** | `active && cancelAtPeriodEnd`. |

### 5.2 Diagrama

```mermaid
stateDiagram-v2
    direction LR
    [*] --> trial: alta self-service / trial
    [*] --> active: primer pago / alta asistida
    trial --> active: pago aplicado (conversión)
    trial --> expired: fin de trial sin pago
    active --> past_due: período vencido impago
    past_due --> active: pago aplicado
    past_due --> suspended: fin de gracia
    past_due --> cancelled: baja voluntaria/admin
    past_due --> expired: baja por impago (write-off)
    suspended --> active: pago (origen dunning) o admin
    suspended --> cancelled: baja voluntaria/admin
    suspended --> expired: retención agotada
    active --> cancelled: cancelación programada al vencer / inmediata admin
    cancelled --> [*]
    expired --> [*]

    note right of active : Renovación exitosa: active a active (extiende período, no cambia estado)
    note right of past_due : grace = past_due con now menor a graceEndsAt; el guard evalúa fechas aunque el job no haya corrido
```

### 5.3 Tabla normativa de transiciones

Las transiciones marcadas **[D-13]** son las de la máquina canónica. Las de entrada (`∅ →`) son puntos de creación. Las marcadas **anexo** no están en D-13 y requieren confirmación (ver §18).

| # | Desde | Hacia | Disparador | Condición | Efectos | Quién |
|---|---|---|---|---|---|---|
| T-01 | ∅ | `trial` | Alta de trial | No hay suscripción corriente ni trial previo del taller/CUIT; plan `trial` activo | Crea `Subscription(trial)`, período `[now, now+14d)`, `trialEndsAt`; `SubscriptionEvent`; emite `SubscriptionStarted` | Owner (`subscription.manage`) o Admin |
| T-02 | ∅ | `active` | Primer pago aplicado / importación asistida | `Invoice` pagada y validada | Crea `Subscription(active)` con plan, período y snapshot; `SubscriptionEvent` | Sistema (handler de pago) o Admin |
| T-03 | `trial` | `active` | Pago aplicado (conversión) | RN-404; plan pago elegido | Cambia plan, `status=active`, período pago `[max(now,end), +interval)`, limpia `trialEndsAt`; evento | Sistema / Admin |
| T-04 | `trial` | `expired` | Job de fin de trial | `now >= currentPeriodEnd` | `status=expired`, `endedAt`, `endedReason=trial`; evento | Sistema |
| T-05 | `active` | `active` | Renovación | Pago aplicado; RN-404 | Extiende `currentPeriodStart/End`; limpia dunning si hubiera; `SubscriptionEvent(RENEWED)` | Sistema |
| T-06 | `active` | `past_due` | Job de renovación | `now >= currentPeriodEnd` e `Invoice` del período no pagada y sin `cancelAtPeriodEnd` | `status=past_due`, `pastDueSince=now`, `graceEndsAt = currentPeriodEnd + 10d`; evento y notificación | Sistema |
| T-07 | `active` | `cancelled` | Cancelación programada al vencer / inmediata | `cancelAtPeriodEnd && now >= currentPeriodEnd`, o acción admin/fraude | `status=cancelled`, `endedAt`, `endedReason=voluntary/admin/fraud`; evento | Sistema (programada) o Admin (inmediata) |
| T-08 | `past_due` | `active` | Pago aplicado | RN-404; dentro o fuera de gracia | Extiende período según §6.2: `currentPeriodEnd` si la gracia sigue vigente; `now` si la gracia venció o estaba suspendida. Limpia `pastDueSince/graceEndsAt`; evento | Sistema |
| T-09 | `past_due` | `suspended` | Job de dunning | `now >= graceEndsAt` | `status=suspended`, `suspendedAt=now`, `suspensionSource=dunning`; evento y notificación | Sistema |
| T-10 | `past_due` | `cancelled` | Baja voluntaria o admin | Owner con `subscription.manage` / admin | `status=cancelled`, `endedAt`, `endedReason=voluntary/admin`; evento | Owner o Admin |
| T-11 | `past_due` | `expired` | Write-off administrativo | Admin decide no continuar el cobro | `status=expired`, `endedAt`, `endedReason=non_payment`; evento | Admin |
| T-12 | `suspended` | `active` | Pago aplicado o acción admin | Si `suspensionSource=dunning`, pago válido o admin; si `admin`, solo admin | Reactiva, período `[now, +interval)`, limpia suspensión; evento | Sistema o Admin |
| T-13 | `suspended` | `cancelled` | Baja voluntaria o admin | Owner / admin | `status=cancelled`, `endedAt`, `endedReason=voluntary/admin`; evento | Owner o Admin |
| T-14 | `suspended` | `expired` | Job de retención | `now >= suspendedAt + RETENTION_DAYS` (configurable; propuesto 30) | `status=expired`, `endedAt`, `endedReason=non_payment`; evento | Sistema |
| T-15 | `active` | `suspended` | Suspensión administrativa | Anexo A-3: no listada en D-13 | `status=suspended`, `suspendedAt`, `suspensionSource=admin`; evento | Admin |

Reglas de la tabla:

- `who = Proveedor` no existe. El proveedor solo reporta hechos; no cambia estados.
- Un pago rechazado **no** cambia el estado de la suscripción por sí mismo: mantiene `active` hasta el vencimiento y luego T-06. En `past_due`, un rechazo no suspende antes de `graceEndsAt`.
- Si `past_due` y `now >= graceEndsAt` pero el job aún no corrió, `SubscriptionAccessGuard` evalúa las fechas y bloquea escrituras como si estuviera suspendida. El estado se materializa en la próxima corrida del job.
- Los terminales nunca salen por webhook [D-18].

### 5.4 Matriz de acceso por estado

`accessMode` es derivado y se expone en la API.

| Estado | `accessMode` | Features operativas | Nuevas altas / operación | Lectura y exportación | Billing | Allowlist de cierre |
|---|---|---|---|---|---|---|
| `none` | `NO_SUBSCRIPTION` | Ninguna (solo `core_history`) | No | Sí | Sí | Sí (cerrar abierto) |
| `trial` | `FULL` | Plan `trial` | Sí, dentro de límites | Sí | Sí | N/A |
| `active` | `FULL` | Plan completo | Sí | Sí | Sí | N/A |
| `past_due` con `now < graceEndsAt` | `GRACE` | Plan completo | Sí | Sí | Sí | N/A |
| `past_due` con `now >= graceEndsAt` (job demorado) | `READ_ONLY` | Ninguna operativa | No | Sí | Sí | Sí |
| `suspended` | `READ_ONLY` | Ninguna operativa | No | Sí | Sí | Sí |
| `cancelled` | `READ_ONLY` | Ninguna operativa | No | Sí | Sí | Sí |
| `expired` | `READ_ONLY` | Ninguna (solo `core_history`) | No | Sí | Sí | Sí |

La allowlist de cierre se implementa con `@AllowsDuringSuspension('close_care_episode' | 'close_work_order' | 'complete_payment' | 'billing' | 'export')`. La lista es cerrada, explícita y testeada; no puede ampliarse desde metadata de ruta arbitraria.

---

## 6. Ciclo de vida

### 6.1 Períodos

- `currentPeriodStart` y `currentPeriodEnd`: `timestamptz(6)`, intervalo semiabierto `[start, end)` [D-19].
- El “día de cobro” es el aniversario calendario en `America/Argentina/Buenos_Aires`, con clamp de fin de mes.
- `trialEndsAt` es informativo/UI; el trial también ocupa `currentPeriodStart/End`.
- `interval`: `monthly` | `yearly`. El importe sale de la `Invoice`; el plan define el precio de lista.

### 6.2 Renovación

1. Antes de `currentPeriodEnd`, el job crea la `Invoice` del período siguiente con `dueAt = currentPeriodEnd`, importe del plan vigente y snapshot correspondiente.
2. Si el pago llega antes del vencimiento, se aplica y el período nuevo empieza en `currentPeriodEnd` (renovación anticipada).
3. Si el pago llega durante la gracia (`past_due` y `now < graceEndsAt`), el período nuevo empieza en `currentPeriodEnd`: no se castiga al cliente perdiendo días de gracia (ajuste al borrador original; ver anexo A-1).
4. Si el pago llega después de la gracia (`now >= graceEndsAt` o `suspended`), el período nuevo empieza en `now`: no se cobra retroactivo ni se crean períodos consumidos.

Fórmula:

```text
inGrace    = status = 'past_due' && graceEndsAt != null && now < graceEndsAt
afterGrace = status = 'suspended' || (graceEndsAt != null && now >= graceEndsAt)

start = afterGrace ? now
      : inGrace    ? currentPeriodEnd
      :              max(now, currentPeriodEnd)

end = addInterval(start, interval)   // calendario AR + clamp de fin de mes
```

5. Una sola `Invoice` abierta por suscripción y período (I-5 / UQ de período). Un pago duplicado no extiende dos veces (RN-405).

### 6.3 Gracia y dunning

```mermaid
flowchart LR
    A[Período vence impago] --> B[past_due<br/>pastDueSince = now<br/>graceEndsAt = periodEnd + 10d]
    B --> C[Notificación pago rechazado]
    C --> D{Reintentos}
    D -->|Proveedor gestiona| E[Payment nuevo si hay intento]
    D -->|Éxito| F[active<br/>extiende período]
    D -->|Fallo| G{"now >= graceEndsAt?"}
    G -->|No| D
    G -->|Sí| H[suspended<br/>suspensionSource = dunning]
    H --> I{"Retención agotada?"}
    I -->|Sí| J[expired<br/>endedReason = non_payment]
    I -->|No| K[Espera pago o baja]
    K -->|Pago| F
```

- La gracia se persiste al entrar en mora y **no se recalcula**: un cambio de configuración no altera fechas ya comunicadas [D-06].
- Los reintentos los gestiona el proveedor si lo soporta. Si no, el MVP asistido crea nuevos intentos manualmente o por job (ver 05). Nuestro dunning controla acceso, avisos y suspensión.
- Reintentar cobros desde nuestra app duplica la lógica del proveedor; solo se hace si el proveedor no lo soporta y con claves idempotentes.

### 6.4 Suspensión

- Por dunning: T-09 al vencer la gracia.
- Por admin: T-15 (anexo A-3).
- Efectos: `accessMode = READ_ONLY`; se mantienen lectura, exportación, billing y la allowlist de cierre.
- `Workshop.isActive` no cambia [D-07].
- Reactivación por pago solo si `suspensionSource = dunning`; si es `admin`, requiere admin.

### 6.5 Cancelación y reactivación

- **Programada:** `cancelAtPeriodEnd = true` sobre `active`. Al vencer: `cancelled` con `endedReason=voluntary` [D-08].
- **Inmediata:** solo admin/fraude; `cancelled` en el acto.
- **Reactivar la programada:** limpia el flag si aún no venció.
- **Reactivar una terminal:** no se reutiliza la fila; se crea una nueva suscripción [D-09]. La UI la etiqueta “reactivada”, no “la misma suscripción”.

### 6.6 Cambio de plan

| Modo | Quién | Efecto | Dinero |
|---|---|---|---|
| Programado | Owner/manager con `subscription.manage` | Se guarda `pendingPlanId`/`pendingInterval`; se aplica al renovar | Se cobra el precio del plan nuevo en la próxima `Invoice` |
| Inmediato | Admin de plataforma | Se cambia el plan en la fila; el período pagado no se toca | Sin movimiento de dinero; auditado |
| Con exceso | Cualquiera con manage | Downgrade permitido con aviso; nuevas altas bloqueadas sobre el tope | Sin prorrateo ni crédito |

Al aplicar el cambio programado se escribe `SubscriptionEvent(PLAN_CHANGED)` y se emite `SubscriptionPlanChanged` después del commit.

### 6.7 Trial

- Se siembra un plan `trial` oculto, no vendible, con features de Profesional y límites 1 sucursal / 5 miembros, `trialDays = 14` [D-11 / O-03].
- Un trial por taller/CUIT. La verificación se apoya en el historial de suscripciones/eventos y en `Workshop.taxId` cuando existe; si es nulo, la validación es manual/admin.
- Sin tarjeta. Extensión manual una vez por admin (`extend-trial`), auditada.
- Al convertir se cambia al plan pago; el período pago comienza al fin del trial (RN-304 / §6.2).

---

## 7. Pagos, facturas y conciliación

### 7.1 Cadena del hecho financiero

```mermaid
flowchart TD
    P[Proveedor de pagos] -->|webhook firmado| W[BillingWebhookEvent<br/>inbox idempotente]
    W -->|normaliza y correlaciona| T[Payment<br/>hecho inmutable]
    T -->|aprobado| A[ApplyPaymentToSubscription]
    A -->|valida| I[Invoice abierta<br/>monto y moneda]
    A -->|actualiza condicional| S[Subscription<br/>período / estado]
    A --> H[SubscriptionEvent]
    S --> E[Eventos de dominio<br/>post-commit]
    E --> C[Invalidar caché / notificar / métricas]
```

Lo que nunca debe ocurrir:

- El controller del webhook actualiza `Subscription.status` directamente.
- Un listener de `PaymentRecorded` activa la suscripción.
- Una `Payment` aprobada dos veces extiende dos períodos.
- Una `Invoice` se marca pagada sin comparar monto y moneda.

### 7.2 `ApplyPaymentToSubscription` (secuencia)

```mermaid
sequenceDiagram
    participant WH as WebhookController
    participant Inbox as BillingWebhookEvent
    participant Pay as Payment
    participant Apply as ApplyPaymentToSubscription
    participant Inv as Invoice
    participant Sub as Subscription
    participant Ev as EventEmitter2

    WH->>WH: verifyWebhook(rawBody, headers)
    WH->>Inbox: INSERT ... ON CONFLICT DO NOTHING
    alt evento duplicado
        WH-->>WH: 200 (no-op)
    else evento nuevo
        WH->>Apply: apply(invoiceRef, paymentData)
        Apply->>Sub: lock (1)
        Apply->>Inv: lock (2)
        Apply->>Pay: upsert + lock por (provider, providerPaymentId) monotónico (3)
        alt Payment aprobado
            Apply->>Inv: UPDATE status='paid' WHERE status='open' AND amount=:amt AND currency=:cur
            alt aplicado
                Apply->>Sub: extiende período / activa / renueva
                Apply->>Inbox: outcome=processed
            else monto/moneda/estado inválido
                Apply->>Inbox: outcome=failed (errorCode=AMOUNT_MISMATCH)
            end
        else Payment rechazado o pendiente
            Apply->>Inbox: outcome=processed (sin aplicar)
        end
        WH-->>WH: 200
        Apply-->>Ev: eventos post-commit
    end
```

### 7.3 `Invoice`

- Estado: `draft → open → paid | void | uncollectible`.
- `open` es la ancla del dunning y del checkout.
- `dueAt` = inicio del período que se cobra (para renovaciones) y `max(now, trialEndsAt)` para la conversión de trial (decisión de diseño; ver anexo A-6).
- `number` usa una **secuencia de PostgreSQL**, nunca `max(number)+1` (riesgo de colisión concurrente).
- `idempotencyKey`:
  - checkout: `checkout:{workshopId}:{clientIdempotencyKey}`; además se reutiliza la `Invoice` abierta del mismo plan/intervalo no expirada (RN-412);
  - renovación: `renewal:{subscriptionId}:{periodStartISO}`;
  - ajuste manual: `manual:{uuid}`.
- `receiptUrl` y `fiscalInvoiceNumber` son opcionales: los llena el backoffice cuando emite el comprobante o la Factura A/B manual [D-16 / O-09].

### 7.4 `Payment`

- Fila inmutable por hecho del proveedor.
- `status` monotónico: `pending → approved | rejected`; `refunded`/`charged_back` se reservan para lo que reporte el proveedor, pero el adaptador **crea una fila de reverso** y deja intacta la original.
- `kind`: `payment` | `refund` | `chargeback`; `parentPaymentId` apunta al hecho revertido.
- `invoiceId` es nullable hasta la correlación [D-15].
- `providerCreatedAt` ordena eventos y nunca se descarta.

### 7.5 Conciliación

Job periódico + herramientas de admin:

1. `Invoice` abiertas vencidas: consultar al proveedor por `externalReference`; si hay pago aprobado no registrado, registrarlo; si no, mantener/marcar según política.
2. `Payment` huérfanas (`invoiceId IS NULL`): intentar correlación por `externalReference`; si no se puede, reportar.
3. `BillingWebhookEvent` con `outcome IN (failed, orphan)`: reintentar el procesamiento desde el payload persistido o resolver manualmente.
4. Transferencias manuales sin `Invoice` conciliada: reporte para el backoffice.
5. Diferencias de monto/moneda: alerta, nunca ajuste automático.
6. Reporte diario proveedor vs DB con totales por estado.

Nada de esto mueve dinero: solo registra o alerta.

### 7.6 Refunds y contracargos

- Solo admin con `admin.billing.refund` [D-27 / O-18].
- `POST /admin/billing/payments/:id/refund` es idempotente por `providerRefundId` (o clave local determinística).
- Crea `Payment(kind=refund, parentPaymentId=:id, status=approved)` con el id del proveedor. **No** muta la fila original.
- La `Invoice` permanece `paid` (hecho histórico) salvo decisión administrativa documentada de emitir una `Invoice` de ajuste.
- Un chargeback se registra como `kind=chargeback`; dispara alerta y revisión. El acceso no cambia automáticamente.
- Toda acción: `reason` obligatorio + `BillingAuditLog`.

---

## 8. Puerto y adaptadores de pago

```ts
// src/modules/billing/payments/providers/payment-provider.port.ts
export type PaymentProviderCode = 'mercadopago' | 'manual_transfer' | 'mock';

export interface ProviderCapabilities {
  hostedCheckout: boolean;
  recurring: boolean;
  refunds: boolean;
  webhooks: boolean;
}

export interface PaymentProviderPort {
  readonly provider: PaymentProviderCode;
  readonly capabilities: ProviderCapabilities;

  createCheckout(input: CreateCheckoutInput): Promise<CheckoutResult>;
  verifyWebhook(input: RawWebhookInput): VerifiedWebhook;
  deriveEventKey(verified: VerifiedWebhook): string;
  getPayment(providerPaymentId: string): Promise<ProviderPayment>;
  searchPaymentsByReference(externalReference: string): Promise<ProviderPayment[]>;
  refund?(input: RefundInput): Promise<ProviderRefund>;
  createRecurring?(input: RecurringInput): Promise<RecurringResult>;
  cancelRecurring?(providerSubscriptionId: string): Promise<void>;
}
```

Reglas:

- El dominio solo conoce `provider`, `providerPaymentId`, `providerEventId` como **strings opacos** [D-26].
- El adaptador traduce su payload a un `ProviderPayment` normalizado; nunca filtra el payload crudo al dominio.
- `capabilities` permite que la UI/backoffice muestre u oculte recurrencia, refunds o portal sin preguntar por el nombre del proveedor.
- Selección por `PAYMENT_PROVIDER` (Joi), con credenciales condicionales igual que `MAIL_PROVIDER` [V: `src/config/envs.ts`].
- `MockAdapter` para tests/dev: checkout ficticio y webhooks firmados con secreto de test.
- Nunca se guardan PAN, CVV ni datos completos de tarjeta [D-25].

Detalle de proveedores, comparación y recomendación: `05-PAYMENT-INTEGRATION.md`.

---

## 9. Webhooks

### 9.1 Ruta

`POST /api/webhooks/payments/:provider` (pública, sin JWT). El proveedor se valida contra la allowlist de adaptadores configurados.

### 9.2 Firma

1. Capturar raw body para esta ruta. Hoy solo se captura para Resend [V: `captureResendWebhookRawBody` en `src/common/utils/raw-body.ts`]; se generaliza a `captureWebhookRawBody` con allowlist de paths.
2. Verificar firma + timestamp con el secreto del proveedor. Comparación en tiempo constante.
3. Firma inválida → 400/401 sin procesar. Secreto ausente → 503 (el proveedor reintenta).
4. Tolerancia de timestamp configurable para evitar replay.

### 9.3 Clave canónica del evento

Cada adaptador implementa `deriveEventKey`:

- Si el proveedor envía un id de evento estable: usarlo tal cual.
- Si no: `{type}:{action}:{dataId}:{providerCreatedAt}` o hash SHA-256 de los campos identificatorios, documentado y testeado con payloads reales.

La clave debe ser **estable entre reintentos** del mismo evento y **distinta** entre eventos distintos.

### 9.4 Procesamiento

1. Insertar en `BillingWebhookEvent` con `ON CONFLICT DO NOTHING`. Si ya existía → 200.
2. Normalizar tipo y obtener `providerPaymentId`, `externalReference`, `providerCreatedAt`.
3. Correlacionar `externalReference` con `Invoice.id` (lectura).
4. En una transacción y con orden de locks Subscription → Invoice → Payment: upsert de `Payment` por `(provider, providerPaymentId)` con transición monotónica.
5. Si está aprobado y correlacionado: `ApplyPaymentToSubscription` (RN-401 / RN-404).
6. Marcar `outcome`: `processed`, `ignored`, `orphan` o `failed` con `errorCode`.
7. Responder 2xx.

### 9.5 Modos de fallo

| Situación | Respuesta | `outcome` |
|---|---|---|
| Firma inválida | 400/401 | No se inserta |
| Evento duplicado | 200 | Se conserva el original |
| Tipo no soportado | 200 | `ignored` |
| `externalReference` desconocida | 200 | `orphan` (conciliación) |
| Monto/moneda no coinciden | 200 | `failed` (`AMOUNT_MISMATCH`) + alerta |
| Suscripción terminal | 200 | `failed` (`SUBSCRIPTION_TERMINAL`) + alerta |
| Error transitorio de DB | 5xx | El proveedor reintenta; inbox lo hace seguro |

### 9.6 Locks

Orden canónico: **Subscription → Invoice → Payment** [D-18]. El inbox no se lockea. Se usan updates condicionales por estado esperado, no “check-then-act”.

---

## 10. Entitlements y gating

### 10.1 Resolución

```text
Workshop (workshopId del contexto)
  → suscripción corriente (índice único parcial)
  → estado + fechas (graceEndsAt, trialEndsAt, cancelAtPeriodEnd)
  → plan (+ snapshot de precio para mostrar)
  → PlanFeature + Feature
  → EffectiveEntitlements {
        status,
        accessMode: FULL | GRACE | READ_ONLY | NO_SUBSCRIPTION,
        planCode,
        features: Set<FeatureCode>,      // incluye core_history siempre
        limits: Map<FeatureCode, number | null>,
        periodEnd,
        trialEndsAt,
        graceEndsAt,
        cancelAtPeriodEnd
    }
```

Reglas de resolución:

- Sin suscripción → `status: NONE`, sin features operativas, `core_history` sí.
- `trial`/`active` → features del plan.
- `past_due` → features del plan mientras `now < graceEndsAt`; después, modo read-only a efectos de acceso (aunque el estado persistido siga `past_due`).
- `suspended`/`cancelled`/`expired` → sin features operativas; `accessMode = READ_ONLY`.
- Nunca fallback a `free` [D-03].

### 10.2 Guards y decoradores

| Componente | Pregunta | Comportamiento |
|---|---|---|
| `SubscriptionAccessGuard` | ¿Puede el tenant escribir? | Bloquea métodos no seguros en `READ_ONLY` con 403 `SUBSCRIPTION_ACCESS_BLOCKED`. Permite GET/HEAD/OPTIONS y lo marcado con `@AllowsDuringSuspension` / `@BypassSubscriptionAccess`. Evalúa `graceEndsAt` con la hora del request. |
| `EntitlementsGuard` | ¿El plan incluye esta feature? | Lee `@RequiresFeature(...)`; si falta, 402 `FEATURE_NOT_IN_PLAN`. Solo aplica en WORKSHOP. |
| `QuotaService` | ¿Se puede crear un recurso más? | Se llama en el handler, dentro de la transacción; 409 `PLAN_LIMIT_REACHED`. |
| `@RequiresFeature('inventory')` | Metadatos de feature | Todas las features declaradas son obligatorias. |
| `@AllowsDuringSuspension('close_care_episode')` | Excepción explícita | Lista cerrada de operaciones permitidas en read-only. |
| `@BypassSubscriptionAccess()` | Excepción de estado | Para billing, auth, lectura/exportación. |

Cadena recomendada:

```text
JwtAuthGuard → ContextGuard → WorkshopOnlyGuard → PermissionsGuard
             → SubscriptionAccessGuard → EntitlementsGuard → handler
```

Para `/billing/*`: `JwtAuthGuard → ContextGuard → WorkshopOnlyGuard → BillingPermissionsGuard` (sin access guard; el billing debe funcionar en cualquier estado). `GET /billing/access-status` solo requiere `JwtAuthGuard → ContextGuard → WorkshopGuard`.

### 10.3 `BillingPermissionsGuard` (propuesto)

`subscription.manage` implica `subscription.read` [D-22]. Para no modificar el motor RBAC general, el módulo billing usa un guard fino que:

- resuelve permisos con `PermissionResolver` (misma caché que `PermissionsGuard`);
- acepta `subscription.read` **o** `subscription.manage` en rutas de lectura;
- exige `subscription.manage` en mutaciones;
- mantiene el bypass de `super_admin` solo en contexto PLATFORM.

Alternativa más simple: sembrar siempre ambos permisos juntos y validar la implicación al guardar roles. Se prefiere el guard para que la regla no dependa de la calidad del seed (ver anexo A-9).

### 10.4 Contrato de errores

| Caso | HTTP | `code` | `errors` |
|---|---|---|---|
| RBAC: rol sin permiso | 403 | `PERMISSION_DENIED` | `{}` |
| Feature no incluida | 402 | `FEATURE_NOT_IN_PLAN` | `{ feature, planCode }` |
| Límite duro alcanzado | 409 | `PLAN_LIMIT_REACHED` | `{ resource, limit, current }` |
| Cuenta suspendida/vencida/cancelada | 403 | `SUBSCRIPTION_ACCESS_BLOCKED` | `{ reason: 'suspended'|'expired'|'cancelled', accessUntil? }` |

Ejemplos:

```json
// 402
{
  "statusCode": 402,
  "message": "La funcionalidad no está incluida en tu plan",
  "code": "FEATURE_NOT_IN_PLAN",
  "errors": { "feature": "inventory", "planCode": "esencial" }
}

// 409
{
  "statusCode": 409,
  "message": "Alcanzaste el límite de miembros de tu plan",
  "code": "PLAN_LIMIT_REACHED",
  "errors": { "resource": "limit.members", "limit": 5, "current": 5 }
}

// 403 de cuenta
{
  "statusCode": 403,
  "message": "Tu cuenta está suspendida",
  "code": "SUBSCRIPTION_ACCESS_BLOCKED",
  "errors": { "reason": "suspended", "accessUntil": "2026-12-28T03:00:00.000Z" }
}
```

Se agregan a `ERROR_CODES` [V: `src/common/exceptions/error-codes.ts`]: `FEATURE_NOT_IN_PLAN`, `PLAN_LIMIT_REACHED`, `SUBSCRIPTION_ACCESS_BLOCKED`. `PERMISSION_DENIED` ya existe.

### 10.5 Límites y cuotas

| Límite | Tipo | Enforcement | Respuesta |
|---|---|---|---|
| `limit.branches` | Duro | `QuotaService` en el alta de sucursal | 409 `PLAN_LIMIT_REACHED` |
| `limit.members` | Duro | `QuotaService` en invitación/alta de miembro | 409 `PLAN_LIMIT_REACHED` |
| `limit.vehicles` | Blando | Medidor informativo; nunca bloquea el alta | 200 + `warnings: [{ code: 'QUOTA_SOFT_LIMIT' }]` |
| `limit.storage` / mensajería | Blando | Fair use técnico | Aviso |
| Atenciones / CareEpisodes | Sin límite | — | — |

Conteo semántico (a confirmar por PM donde no está cerrado):

- miembros: `WorkshopMember` con `status = active`;
- sucursales: `WorkshopBranch` activas;
- vehículos: [pendiente: cartera del taller vs historial] (anexo A-4).

La validación debe ocurrir dentro de la transacción que crea el recurso, con lock sobre la suscripción o advisory lock por taller. Sin esto, dos altas concurrentes pasan el conteo. MVP: `SELECT ... FOR UPDATE` sobre `Subscription`; post-MVP: contador materializado.

### 10.6 Caché e invalidación

- `EntitlementsCache`: `TtlLruCache<EntitlementsFacts>` por `workshopId`, TTL 60 s, 5.000 entradas (mismo patrón que `PermissionCache` [V]).
- Se cachean **hechos** (estado, fechas, features, límites); `accessMode` se calcula por request con la hora actual (RN-609).
- Invalidación:
  - `SubscriptionActivated|Renewed|PastDue|Suspended|Cancelled|Expired|PlanChanged` → `invalidate(workshopId)`;
  - `PlanChanged` / `PlanFeatureChanged` → `clear()`;
  - cambios de membresía/rol → los maneja el cache de permisos existente.
- Misma advertencia que `PermissionCache`: multi-instancia requiere store compartido. TTL corto acota la ventana y se acepta explícitamente en el MVP.
- Nunca cachear un “NO” de forma permanente.

### 10.7 Catálogo inicial de features

| Código | Tipo | Descripción | ¿Gateable? |
|---|---|---|---|
| `core_history` | BOOLEAN | Historial del vehículo | **No** (base) |
| `work_orders` | BOOLEAN | Órdenes de trabajo | Sí |
| `appointments` | BOOLEAN | Turnos | Sí |
| `estimates` | BOOLEAN | Presupuestos | Sí |
| `inventory` | BOOLEAN | Inventario | Sí |
| `analytics` | BOOLEAN | Reportes | Sí |
| `public_profile` | BOOLEAN | Portal público del taller | Sí |
| `online_booking` | BOOLEAN | Reserva online | Sí |
| `api_access` | BOOLEAN | API pública | Sí |
| `qr_history` | BOOLEAN | Historial QR | Sí |
| `ai_diagnostics` | BOOLEAN | Diagnóstico IA | Sí |
| `whatsapp` | BOOLEAN | WhatsApp Business | Sí |
| `audit_export` | BOOLEAN | Exportación de auditoría | Sí |
| `limit.members` | LIMIT | Miembros activos | Cuota dura |
| `limit.branches` | LIMIT | Sucursales | Cuota dura |
| `limit.vehicles` | LIMIT | Vehículos | Cuota blanda |
| `limit.storage` | LIMIT | Almacenamiento | Cuota blanda |

`multi_branch` no es feature: se deriva de `limit.branches`. El catálogo final se siembra y se valida con PM; los códigos no se renombran. Estar en el catálogo no implica estar incluida en un plan: inventario no se vende en el MVP y puede existir como feature desactivada.

---

## 11. Eventos de dominio

Se emiten **después del commit** del handler, con `EventEmitter2`. Nunca se usan para aplicar un cambio financiero.

| Evento | Payload mínimo | Consumidores |
|---|---|---|
| `SubscriptionStarted` | subscriptionId, workshopId, planId, status | Auditoría, caché |
| `SubscriptionActivated` | subscriptionId, workshopId, planId | Caché, mail |
| `SubscriptionRenewed` | subscriptionId, workshopId, periodEnd | Caché, mail |
| `SubscriptionPlanChanged` | subscriptionId, fromPlanId, toPlanId | Caché, mail |
| `SubscriptionPastDue` | subscriptionId, workshopId, graceEndsAt | Mail, métricas |
| `SubscriptionSuspended` | subscriptionId, workshopId, source | Caché, mail |
| `SubscriptionCancelled` | subscriptionId, workshopId, immediate | Caché, mail |
| `SubscriptionExpired` | subscriptionId, workshopId, endedReason | Caché, mail |
| `InvoiceIssued` | invoiceId, workshopId, amount, dueAt | Mail, métricas |
| `InvoicePaid` | invoiceId, workshopId, paymentId | Auditoría, métricas |
| `PaymentRecorded` | paymentId, provider, status, amount | Auditoría, métricas |
| `PaymentRejected` | paymentId, provider, reason | Mail, métricas |
| `PaymentReversalRecorded` | paymentId, parentPaymentId, kind | Auditoría, alertas |
| `PlanChanged` | planId | Caché (`clear`) |
| `PlanFeatureChanged` | planId, featureId | Caché (`clear`) |

Listeners:

| Listener | Acción | Durable |
|---|---|---|
| `EntitlementsInvalidator` | Invalida `EntitlementsCache` | No (best-effort + TTL) |
| `BillingNotifier` | Encola email vía `MailModule` | Sí (`EmailMessage` [V]) |
| `BillingMetricsListener` | Métricas/logs | No |

Regla: lo durable (estado, período, `SubscriptionEvent`, `Invoice`, `Payment`, inbox) se escribe en la misma transacción; lo efímero (caché, mail, métricas) va por evento. Si el proceso muere después del commit, la DB es correcta y el TTL/conciliación recuperan.

---

## 12. APIs

Convenciones: prefijo global `api`; camelCase; fechas ISO 8601 UTC; montos como string decimal (`"15000.00"`) + `currency`; errores con el envelope existente [D-24].

### 12.1 Taller (contexto WORKSHOP)

| Método | Ruta | Permiso | Idempotencia | Descripción |
|---|---|---|---|---|
| GET | `/billing/access-status` | **Ninguno extra** (`WorkshopGuard`) | — | Estado mínimo de cuenta para banners, disponible a **cualquier miembro** |
| GET | `/billing/subscription` | `subscription.read` | — | Resumen: estado, plan, período, features, límites, uso, atención |
| GET | `/billing/plans` | `subscription.read` | — | Catálogo activo con precios y features |
| POST | `/billing/trial/start` | `subscription.manage` | `Idempotency-Key` | Inicia trial (uno por taller/CUIT) |
| POST | `/billing/checkout` | `subscription.manage` | `Idempotency-Key` | Crea/reutiliza `Invoice` + checkout hospedado |
| GET | `/billing/checkout-status` | `subscription.read` | — | Verificación del retorno por `invoiceId` |
| POST | `/billing/subscription/change-plan` | `subscription.manage` | `Idempotency-Key` | Programa cambio al próximo período |
| DELETE | `/billing/subscription/pending-plan` | `subscription.manage` | — | Cancela el cambio programado |
| POST | `/billing/subscription/cancel` | `subscription.manage` | — | `cancelAtPeriodEnd = true` |
| POST | `/billing/subscription/reactivate` | `subscription.manage` | — | Limpia cancelación programada |
| GET | `/billing/payments` | `subscription.read` | — | Historial normalizado (`Invoice` + `Payment`) |
| GET | `/billing/invoices/:id/receipt` | `subscription.read` | — | Comprobante (signed URL o redirect) |
| GET | `/billing/payment-method` | `subscription.manage` | — | Medio enmascarado (si el adaptador lo soporta) |
| DELETE | `/billing/payment-method` | `subscription.manage` | — | Desvincula (si el adaptador lo soporta) |
| POST | `/billing/payment-method/portal-session` | `subscription.manage` | `Idempotency-Key` | Portal del proveedor (post-MVP si no hay soporte) |

`GET /billing/access-status` es deliberadamente mínimo: **no** devuelve plan, precios, límites ni uso; solo lo necesario para el banner y el modo de acceso.

```ts
// GET /billing/access-status
interface AccessStatusResponse {
  status: 'NONE' | 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';
  accessMode: 'FULL' | 'GRACE' | 'READ_ONLY' | 'NO_SUBSCRIPTION';
  isInGrace: boolean;
  graceEndsAt: string | null;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  attention: Array<{
    code: 'TRIAL_ENDING' | 'PAYMENT_FAILED' | 'PAYMENT_PENDING' | 'SUSPENDED'
        | 'EXPIRED' | 'CANCELLED_SCHEDULED' | 'NO_SUBSCRIPTION';
    level: 'info' | 'warning' | 'blocking';
  }>;
}
```

```ts
// GET /billing/subscription
interface SubscriptionSummaryResponse {
  status: 'NONE' | 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';
  cancelAtPeriodEnd: boolean;
  inGrace: boolean;
  plan: {
    code: string; name: string; interval: 'monthly' | 'yearly';
    price: string; currency: string; isActive: boolean;
  } | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  accessUntil: string | null;
  nextPaymentAt: string | null;
  features: string[];
  limits: Record<string, number | null>;
  usage: Record<string, { used: number; max: number | null; soft?: boolean }>;
  pendingPlanChange: { planCode: string; interval: 'monthly' | 'yearly'; effectiveAt: string } | null;
  paymentPending: boolean;
  attention: Array<{
    code: string; level: 'info' | 'warning' | 'blocking';
    title: string; message: string;
    action: 'MANAGE_PAYMENT' | 'CHOOSE_PLAN' | 'RESUME_CHECKOUT' | 'REACTIVATE'
        | 'CONTACT_SUPPORT' | null;
  }>;
}
```

`attention` lo calcula **solo el backend**. No incluye `actionUrl` ni `upgradeUrl`: el frontend mapea `action` a rutas internas. Los paywalls contextuales (feature/límite) van en el error, no en `attention`.

`GET /billing/payments` devuelve una lista normalizada y paginada:

```ts
interface PaymentHistoryItem {
  id: string; date: string; amount: string; currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'refunded' | 'charged_back';
  kind: 'payment' | 'refund' | 'chargeback';
  periodStart: string | null; periodEnd: string | null;
  planName: string | null; receiptAvailable: boolean;
}
```

No expone payloads del proveedor.

### 12.2 Plataforma (contexto PLATFORM)

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET/POST/PATCH | `/admin/billing/plans` | `admin.billing.read` / `admin.billing.manage` | CRUD y activación |
| PATCH | `/admin/billing/plans/:id/prices` | `admin.billing.pricing` | Cambio de precio (aviso 30 días) |
| GET/POST/PATCH | `/admin/billing/features` | `admin.billing.read` / `admin.billing.manage` | CRUD |
| PUT | `/admin/billing/plans/:id/features` | `admin.billing.manage` | Set de features y límites |
| GET | `/admin/billing/subscriptions` | `admin.billing.read` | Filtros por estado/taller/plan |
| GET | `/admin/billing/subscriptions/:id` | `admin.billing.read` | Detalle + historia |
| POST | `/admin/billing/subscriptions/:id/suspend` | `admin.billing.manage` | Requiere `reason`; audita |
| POST | `/admin/billing/subscriptions/:id/reactivate` | `admin.billing.manage` | Requiere `reason` |
| POST | `/admin/billing/subscriptions/:id/change-plan` | `admin.billing.manage` | Inmediato, sin dinero |
| POST | `/admin/billing/subscriptions/:id/extend-trial` | `admin.billing.manage` | Extensión manual (una vez) |
| POST | `/admin/billing/subscriptions/:id/extend-period` | `admin.billing.manage` | Cortesía; audita |
| GET | `/admin/billing/invoices` | `admin.billing.read` | Listado |
| GET | `/admin/billing/payments` | `admin.billing.read` | Listado |
| POST | `/admin/billing/invoices/:id/register-transfer` | `admin.billing.manage` | Registra pago manual |
| POST | `/admin/billing/payments/:id/refund` | `admin.billing.refund` | Refund idempotente |
| POST | `/admin/billing/reconcile` | `admin.billing.manage` | Rango/fecha u orden |
| POST | `/admin/billing/jobs/:job/run` | `admin.billing.manage` | Ejecución manual |
| GET | `/admin/billing/audit` | `admin.billing.read` | `BillingAuditLog` + eventos |

Mapeo propuesto de `SystemRole` (a confirmar en seed): `super_admin` = los cuatro `admin.billing.*`; `admin` = `read`, `manage`, `refund`; `support` = `read`. La UI decide por capacidades, nunca por nombre de rol.

### 12.3 Webhooks

| Método | Ruta | Autenticación |
|---|---|---|
| POST | `/webhooks/payments/:provider` | Firma del proveedor |
| POST | `/webhooks/resend` | Firma Svix (existente [V]) |

Los webhooks no usan JWT, cookies ni CSRF.

### 12.4 Contextos no monetizados

- `GET /billing/*` en contexto `DEALERSHIP`, `PERSONAL` o `PLATFORM`: `WorkshopOnlyGuard` responde 403 `PERMISSION_DENIED` (o 404 “no aplica” si el frontend prefiere ocultar la sección; decisión de contrato con TL Frontend, anexo A-10).
- La Dealership vinculada opera bajo la suscripción del taller: no tiene endpoints propios.

---

## 13. Seguridad multi-tenant

1. `workshopId` siempre del contexto, nunca del body/query/path (RN-102).
2. Doble filtro: `WorkshopGuard`/`ContextGuard` (membresía activa) + `PermissionsGuard` (rol) + consultas `where: { id, workshopId }`.
3. IDOR: nunca `findUnique({ id })` para un recurso de billing; siempre compuesto con `workshopId` o validación explícita de pertenencia.
4. Plataforma: `admin.billing.*`; toda acción manual con `actorUserId`, `reason` y auditoría. Refund con permiso separado.
5. Webhooks: la firma es la autenticación. Nunca se confía en `workshopId` del payload; se correlaciona por `externalReference = invoice.id`.
6. Montos: calculados en el servidor desde el plan/`Invoice`; el cliente nunca envía precio.
7. Tarjetas: nunca entran al backend; tokenización del proveedor; solo ids y últimos 4 si el proveedor los expone.
8. Rate limiting: bucket para `POST /billing/checkout` por usuario/taller (`@nestjs/throttler` [V]); webhooks con límite de tamaño de body.
9. CSRF: rutas de billing con cookie pasan por `CsrfOriginGuard` [V]; webhooks no traen cookies.
10. Impersonación: mutaciones de billing prohibidas; lectura auditada con actor real [D-25].
11. Secretos: solo en env; redacción en logs; rotación documentada.
12. Tests de aislamiento: un miembro del taller A no puede leer ni mutar recursos del taller B ni con ids válidos.

---

## 14. Auditoría

| Registro | Tabla | Inmutable | Retención |
|---|---|---|---|
| Historia de suscripción | `SubscriptionEvent` | Sí (append-only) | Legal/indefinida |
| Acciones de plataforma | `BillingAuditLog` | Sí (append-only) | Legal/indefinida |
| Pagos | `Payment` | Sí (reversos = filas nuevas) | Legal (10 años [HIPÓTESIS] a confirmar) |
| Facturas internas | `Invoice` | Importe/período inmutables; estado controlado | Legal |
| Webhooks | `BillingWebhookEvent` | `outcome`/`processedAt` mutables; payload conservado | 90–180 días (a definir) |

- `SubscriptionEvent` incluye: tipo, `fromStatus/toStatus`, `fromPlanId/toPlanId`, `fromPeriodEnd/toPeriodEnd`, `sourceInvoiceId`, `sourcePaymentId`, `actorUserId` (null = sistema), `reason`, `metadata` JSONB, `createdAt`.
- `BillingAuditLog` incluye: actor, acción, entidad, before/after JSONB, motivo, fecha.
- **No se usa `WorkshopAuditLog`** para billing: su FK a `Workshop` es `onDelete: Cascade` [V: `schema.prisma` línea 315] y está pensado para auditoría administrativa del tenant.
- Minimización de PII: no guardar email del pagador ni payload completo más allá de lo necesario; si se guarda el payload del webhook, acceso restringido y retención corta.

---

## 15. Observabilidad y operación

### 15.1 Logs (Pino)

Campos estructurados permitidos: `billing.subscriptionId`, `billing.invoiceId`, `billing.paymentId`, `billing.providerEventId`, `billing.outcome`, `billing.status`, `billing.amount` (no es PII), `billing.workshopId`, `billing.job`.

Prohibido: número de tarjeta, CVV, token del proveedor, email del pagador, payload crudo del webhook. Agregar claves al `redaction` de `buildPinoOptions` [V: `src/common/utils/pino-options.ts`] si hace falta.

### 15.2 Métricas y alertas

Contadores:

- checkouts creados / reutilizados;
- pagos aprobados / rechazados;
- webhooks recibidos por `outcome` (processed, ignored, orphan, failed, duplicate);
- `Invoice` pagadas / vencidas;
- aplicaciones conflictivas (`AMOUNT_MISMATCH`, `SUBSCRIPTION_TERMINAL`);
- suscripciones `past_due` / `suspended` / `expired`;
- conciliaciones con diferencia;
- refunds / chargebacks;
- errores del proveedor.

Alertas:

- tasa de 5xx del webhook;
- `Invoice` abiertas vencidas > umbral;
- eventos `failed`/`orphan` > 0;
- `past_due` con gracia vencida sin suspender;
- jobs sin correr;
- monto/moneda discrepantes;
- chargeback recibido.

### 15.3 Runbook mínimo

- Replay de un webhook: desde `BillingWebhookEvent.payload` con el mismo handler.
- Conciliación manual: por `externalReference` en el proveedor.
- Suspender/reactivar: endpoint admin con motivo.
- Rotar secreto de webhook: config + redeploy; los eventos viejos no se validan retroactivamente.

---

## 16. Jobs

Precedente [V]: `setInterval(...).unref()` en `TempUploadSweeper` (`src/common/uploads/temp-upload-sweeper.service.ts`).

| Job | Frecuencia | Lock | Acción |
|---|---|---|---|
| `TrialExpiryJob` | 15 min | `pg_try_advisory_lock` | `trial` con período vencido → `expired` (T-04) |
| `RenewalJob` | 15 min | advisory lock | Emite `Invoice` del período siguiente; `active` vencido impago → `past_due` (T-06) |
| `DunningJob` | 1 h | advisory lock | `past_due` con gracia vencida → `suspended` (T-09); `suspended` con retención agotada → `expired` (T-14) |
| `ScheduledCancellationJob` | 15 min | advisory lock | `active + cancelAtPeriodEnd` vencida → `cancelled` (T-07) |
| `ReconciliationJob` | 30 min | advisory lock | §7.5 |

Reglas:

- Cada job corre con `setInterval(...).unref()` y toma `pg_try_advisory_lock(key)`; si no lo obtiene, sale.
- Son catch-up idempotente sobre la DB: si el proceso estuvo caído, al arrancar recuperan.
- Endpoint admin `POST /admin/billing/jobs/:job/run` para ejecución manual.
- No se agrega `@nestjs/schedule` en el MVP salvo decisión del equipo; `setInterval` ya es precedente.

---

## 17. Riesgos

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R-1 | Talleres existentes sin suscripción quedan bloqueados al activar gating | Media | Alto | Antes de activar guards: censar, sembrar trial o grandfather explícito; nunca asumir tablas vacías |
| R-2 | Webhook fuera de orden o duplicado | Media | Alto | Inbox único + `providerCreatedAt` + transición monotónica + locks |
| R-3 | Monto/moneda manipulados | Baja | Alto | Validar contra `Invoice`; nunca activar por webhook sin regla de negocio |
| R-4 | Caché de entitlements desactualizada en multi-instancia | Media | Medio | TTL 60 s + invalidación; aceptar ventana o migrar a store compartido |
| R-5 | Jobs caídos o duplicados | Media | Medio | Advisory lock + catch-up + endpoint manual + alertas |
| R-6 | Race de cuota en altas concurrentes | Media | Medio | Lock transaccional; contador materializado post-MVP |
| R-7 | Datos preexistentes duplicados de suscripción | Media | Alto | Deduplicación **manual** antes del índice parcial; no descartar la más vieja automáticamente |
| R-8 | `ALTER TYPE ... ADD VALUE 'past_due'` en la misma transacción que el backfill | Media | Alto | Migración separada; el valor nuevo no se usa en la misma transacción |
| R-9 | `ends_at` inclusivo/exclusivo en el backfill | Media | Medio | Confirmar semántica antes de migrar; documentar el supuesto |
| R-10 | Doble cobro | Alta | Alto | Claves determinísticas + unique parcial + update condicional |
| R-11 | Fuga de datos de pago | Alta | Alto | PCI SAQ-A; nunca tocar tarjeta; redacción de logs |
| R-12 | Inflación ARS y repricing | Alta | Alto | Precio por `Invoice`, aviso 30 días, revisión trimestral |
| R-13 | Morosidad | Media | Medio | Gracia 10 días, dunning, read-only, sin cortar historial |
| R-14 | Abuso de trial | Media | Medio | Un trial por taller/CUIT, límites acotados, extensión manual |
| R-15 | Fuga multi-tenant | Baja | Crítico | Scope `workshopId`, guards, tests de aislamiento |
| R-16 | Impersonación con billing | Baja | Alto | Bloquear mutaciones; auditar actor real |
| R-17 | Proveedor sin recurrencia | Media | Medio | Renovación manual/asistida + transferencia (05) |
| R-18 | 402 roto por proxies/clientes | Baja | Bajo | Fallback documentado a 403 con código propio sin cambiar backend |
| R-19 | Contrato `attention` divergente entre backend y frontend | Media | Bajo | Solo backend lo calcula; frontend mapea `action` |
| R-20 | PII/fiscal en auditoría | Baja | Medio | Minimizar JSONB, permisos, retención |

---

## 18. Anexos

### 18.1 Disensos registrados

**A-1. Snapshot de precio permanente vs precio por período.**
El borrador original del TL Backend proponía un snapshot permanente del precio en la suscripción. La revisión de PM (B8) señaló que, con inflación ARS, eso licúa el margen. El 06 fija O-08: ARS ajustable, aviso de 30 días, precio publicado con IVA incluido, sin resolver el mecanismo. Este documento adopta: el importe autoritativo es el de la `Invoice` del período; la suscripción conserva snapshot del período en curso; la renovación toma el precio vigente del plan con aviso de 30 días; el anual respeta el período contratado. Queda a confirmación de producto el proceso exacto de repricing y si se requiere evento de auditoría adicional.

**A-2. `trial → cancelled` no está en D-13.**
La máquina canónica no incluye esa arista. Hasta que producto la revise, una cancelación inmediata de trial se cierra como `expired` con `endedReason = admin` (documentado) o por la acción admin de `suspend`. Requiere confirmación.

**A-3. `active → suspended` administrativo no está en D-13.**
D-13 solo lista `active → past_due | cancelled`. Si se necesita suspender un `active` por fraude o investigación, la extensión natural es T-15 (`suspensionSource = admin`), pero no es normativa hasta que producto la apruebe. Mientras tanto, el admin puede cancelar (terminal) o dejar el bloqueo en revisión sin cambiar estado.

**A-4. Semántica de `limit.vehicles`.**
O-11 lo define blando e ilimitado por defecto, pero no qué se cuenta (vehículos de la cartera del taller, del catálogo o del historial). Como es blando, no bloquea; el medidor se implementa cuando PM defina el conteo.

**A-5. `402` a través de proxies.**
Se mantiene 402. Si un proxy/cliente lo rompe, se mapea a 403 con código propio sin cambiar el backend [D-24].

**A-6. `Invoice.dueAt`.**
Decisión de este documento: para renovaciones vence al inicio del período cobrado (`currentPeriodEnd`); para conversión de trial, `max(now, trialEndsAt)`. Debe confirmarse con producto porque de ello depende cuándo empieza la gracia.

**A-7. Retención operativa de 90 días (O-12).**
Es una política de datos del taller, no del dominio de billing. Este documento solo exige que las tablas financieras sobrevivan al borrado del taller y que la retención se implemente con jobs separados y exportación previa.

**A-8. Tabla `payment_methods`.**
Post-MVP. En el MVP el medio tokenizado vive en campos del proveedor en `Subscription` y, si aplica, un único medio enmascarado.

**A-9. Implicación `manage ⇒ read`.**
Se implementa con `BillingPermissionsGuard` (propuesto) o con un invariante de seed. Pendiente de validación con el equipo de autorización para no duplicar lógica.

**A-10. Respuesta en contextos no monetizados.**
`403 PERMISSION_DENIED` vs `404 “no aplica”` para `/billing/*` en Dealership/Personal. El frontend prefiere no mostrar la sección; el backend prefiere 403 explícito. Se decide con TL Frontend.

### 18.2 Decisiones pendientes de confirmación

| # | Qué sabemos | Qué no sabemos | Opciones | Necesita |
|---|---|---|---|---|
| P-1 | O-08 fija la política de ARS ajustable | Mecanismo de repricing y evento de aviso | Tabla de precios programados / dos columnas en Subscription / proceso manual auditado | Producto + Backend |
| P-2 | D-13 no lista `trial → cancelled` ni `active → suspended` | Si se agregan a la máquina | Extender D-13 / cerrar como expired / cancelar | Producto |
| P-3 | `maxVehicles` es blando | Qué cuenta | Cartera / historial / catálogo | Producto |
| P-4 | 90 días de retención operativa | Cómo se implementa (purga, anonimización, export) | Job de retención / export on demand | Producto + Legal + Database |
| P-5 | 10 años de retención financiera [HIPÓTESIS] | Plazo legal real | Confirmar con legal | Legal |
| P-6 | Precios finales de planes | Valores numéricos | Bandas relativas [HIPÓTESIS] | Producto |

### 18.3 Fuera de alcance (explícito)

- Microservicios, Kafka, colas, outbox completo.
- Facturación fiscal electrónica (ARCA), impuestos y notas de crédito.
- Prorrateo, cupones, add-ons, seats.
- Múltiples monedas y múltiples medios por taller.
- Monetización de Personal/Dealership/Platform.
- Portal público de precios y checkout sin login.
- Dunning inteligente con scoring.
- Reportes financieros avanzados (MRR, cohortes): se derivan después.

---

**Fin del documento.**
