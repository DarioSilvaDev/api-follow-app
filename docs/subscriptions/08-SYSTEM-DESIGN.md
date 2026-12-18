# 08 — Diseño integral del sistema

> **Proyecto:** Autentia · **Fecha:** 2026-12-12 · **Estado:** propuesta integral con `O-01…O-20` aprobadas por el dueño del producto (2026-12-12)
> **Autor:** agente coordinador, sobre las propuestas del PM, TL Backend, TL Frontend y Database Architect.
> **Alcance:** diseño funcional, comercial y técnico. Sin implementación.

Este documento sintetiza cómo funciona el sistema completo. No reemplaza a los documentos especializados: los integra y fija las reglas que los atraviesan.

---

## 1. Resumen ejecutivo

Autentia monetiza **al taller** como organización (`Workshop`) mediante una suscripción SaaS con tres planes (`Esencial`, `Profesional`, `Red`) y un `trial` de 14 días. El plan habilita **features y límites**; el rol del usuario habilita **permisos**. Son dos mecanismos independientes:

> **El plan decide qué puede hacer la organización. El rol decide qué puede hacer la persona dentro de ella.**

La suscripción se paga con checkout hospedado (Mercado Pago) o transferencia conciliada manualmente. Un pago aprobado **no activa** la suscripción por sí solo: un caso de uso valida orden, monto, moneda y período. Los webhooks son idempotentes y nunca retroceden estados terminales. Si el cobro falla, hay una gracia de 10 días; luego el taller queda **suspendido en modo lectura**, sin perder un solo dato. El historial del vehículo nunca se bloquea por deuda.

El MVP es **asistido**: trial self-service, contratación y cambios gestionados por backoffice. El self-service completo y la facturación fiscal electrónica quedan para etapas posteriores.

---

## 2. Actores y contextos

| Contexto | Quién | ¿Paga? | Qué ve de billing |
|---|---|---|---|
| **WORKSHOP** | Taller, dueño y equipo | Sí (tenant de billing) | Suscripción, plan, uso, pagos, comprobantes |
| **PERSONAL** | Propietario de vehículo | No | Nada; su historial no se gatea por el plan del taller |
| **DEALERSHIP** | Concesionaria | No en MVP | Sin sección propia; la vinculada 1:1 usa la suscripción del taller |
| **PLATFORM** | Administración de Autentia | No aplica | Catálogo de planes, suscripciones, pagos, auditoría |

### 2.1 Roles dentro del taller

El modelo real del repo tiene roles configurables por taller (`WorkshopRole`) y permisos (`Permission`). Los nombres de producto son referencias, no constantes de código:

| Rol de producto | Rol del seed | Permisos de billing |
|---|---|---|
| Owner | `owner` | `subscription.read` + `subscription.manage` |
| Manager / Administración | custom | `subscription.read` (O-05 resuelta) |
| Mechanic | `mechanic` | Ninguno; ve banner bloqueante |
| Receptionist | custom | Ninguno por defecto |
| Viewer | custom | Ninguno por defecto |

La UI decide por **capacidades**, nunca por nombre de rol.

### 2.2 Roles de plataforma

`SystemRole` existente (`super_admin`, `admin`, `support`, …) con permisos:

- `admin.billing.read`
- `admin.billing.manage`
- `admin.billing.refund`
- `admin.billing.pricing`

---

## 3. Principios rectores

1. **Feature ≠ Permission.** Un plan habilita capacidades de producto; un rol habilita acciones de seguridad (ADR-003).
2. **El dominio no conoce el modelo comercial.** El gating ocurre antes del dominio; los handlers de vehículos, atenciones u OT no consultan el plan (visión 1.8).
3. **Multi-tenant.** Toda consulta o mutación comercial se scopea por `workshopId` del contexto activo. Ningún taller ve datos de otro.
4. **Integridad financiera.** No se confía en el frontend ni en la redirección del proveedor. La verdad está en la base y en el webhook verificado.
5. **Idempotencia.** Webhooks, checkout y jobs pueden repetirse sin doble efecto.
6. **Auditoría y trazabilidad.** Toda acción administrativa y todo cambio de suscripción deja registro consultable.
7. **Simplicidad.** Monolito modular, sin microservicios, colas ni outbox en el MVP. Se agregan solo con justificación.
8. **El historial del vehículo es sagrado.** Ni la deuda, ni la suspensión, ni la cancelación lo borran u ocultan.

---

## 4. Arquitectura de la solución

```mermaid
flowchart TB
    subgraph FE["Frontend Next.js"]
        WS["Workspace WORKSHOP<br/>Configuración → Suscripción"]
        PF["Workspace PLATFORM<br/>Planes · Suscripciones · Pagos · Auditoría"]
        PW["Paywalls / banners<br/>feature · límite · cuenta"]
    end

    subgraph API["API NestJS (monolito modular)"]
        AUTH["Auth + Contexto activo"]
        AUTHZ["Authorization<br/>PermissionResolver + Guards"]
        ENT["Entitlements<br/>resolver · guards · cache"]
        BILL["Billing<br/>catálogo · suscripciones · pagos · admin"]
        DOM["Dominios operativos<br/>vehicles · care-episodes · maintenance · workshops"]
        ADMIN["Administration<br/>permisos · roles · menú PLATFORM"]
        JOBS["Jobs in-process<br/>renovación · dunning · conciliación"]
    end

    subgraph DATA["PostgreSQL"]
        DB[("Prisma<br/>billing + dominio")]
    end

    MP["Proveedor de pagos<br/>Mercado Pago / transferencia"]
    MAIL["Email (Resend)"]

    WS --> AUTH
    PF --> AUTH
    PW --> ENT
    AUTH --> AUTHZ --> ENT --> BILL
    ENT --> DOM
    BILL --> DB
    DOM --> DB
    ADMIN --> DB
    JOBS --> DB
    MP -- "webhook firmado" --> BILL
    BILL -- "checkout / link" --> MP
    BILL --> MAIL
```

### 4.1 Módulos y responsabilidades

| Módulo | Responsabilidad | Depende de |
|---|---|---|
| `billing` | Catálogo de planes/features, suscripciones, períodos, invoices, pagos, webhooks, admin, jobs | `common/entitlements`, Prisma, proveedor |
| `common/entitlements` | Resolver features/límites efectivos, guards, decoradores, cache | Prisma (lectura), contexto activo |
| `workshops` | Taller, sucursales, miembros, roles | No conoce billing |
| `administration` | Permisos de plataforma, roles de sistema, menú PLATFORM | No conoce billing |
| `email-delivery` | Envío y registro de emails | MailModule |
| Dominios operativos | Vehículos, atenciones, OT, presupuestos | No conocen billing |

**Regla de dependencia:** los dominios operativos no importan `billing`. `billing` no importa los dominios; lee `workshopId` del contexto ya validado.

---

## 5. Modelo de dominio y datos

### 5.1 Entidades

| Entidad | Qué representa | Naturaleza |
|---|---|---|
| `Plan` | Producto comercial | Mutable, versionado por precio snapshot |
| `Feature` | Capacidad o límite del catálogo | Mutable, catálogo |
| `PlanFeature` | Feature/límite habilitado en un plan | Mutable |
| `Subscription` | Contrato vigente del taller | Mutable controlado |
| `SubscriptionEvent` | Historia de cambios | Append-only |
| `Invoice` | Obligación/intención de cobro por período | Mutable hasta estado final |
| `Payment` | Hecho del proveedor (pago/refund/chargeback) | Inmutable |
| `BillingWebhookEvent` | Evento crudo del proveedor | Inbox |
| `BillingAuditLog` | Acción administrativa | Append-only |

### 5.2 Diagrama entidad-relación

```mermaid
erDiagram
    Workshop ||--o{ Subscription : tiene
    Plan ||--o{ Subscription : contrata
    Plan ||--o{ PlanFeature : incluye
    Feature ||--o{ PlanFeature : compone
    Subscription ||--o{ SubscriptionEvent : historial
    Subscription ||--o{ Invoice : factura
    Invoice ||--o{ Payment : paga
    Payment ||--o{ Payment : reverso
    BillingWebhookEvent }o--o| Payment : correlaciona
    User ||--o{ BillingAuditLog : actor
    Workshop ||--o{ BillingAuditLog : afectado

    Subscription {
        uuid id PK
        uuid workshop_id FK
        uuid plan_id FK
        enum status
        timestamptz current_period_start
        timestamptz current_period_end
        boolean cancel_at_period_end
        timestamptz trial_ends_at
        timestamptz past_due_since
        timestamptz grace_ends_at
        timestamptz suspended_at
        enum suspension_source
        decimal price_amount
        char currency
        enum billing_interval
    }
    Invoice {
        uuid id PK
        uuid workshop_id FK
        uuid subscription_id FK
        uuid plan_id FK
        timestamptz period_start
        timestamptz period_end
        timestamptz due_at
        decimal total
        char currency
        enum status
        string number
        string provider_preference_id
        string idempotency_key
    }
    Payment {
        uuid id PK
        uuid invoice_id FK
        uuid workshop_id FK
        string provider
        string provider_payment_id
        enum kind
        enum status
        decimal amount
        char currency
        timestamptz provider_created_at
        uuid parent_payment_id FK
    }
```

El detalle exhaustivo de columnas, tipos, constraints e índices está en `03-DATABASE-DESIGN.md`.

### 5.3 Invariantes de datos

- **INV-DB-01:** una sola suscripción vigente por taller: índice único parcial `(workshop_id) WHERE status IN ('trial','active','past_due','suspended')`.
- **INV-DB-02:** `UNIQUE(provider, provider_payment_id)` en `Payment`; `UNIQUE(provider, provider_event_id)` en `BillingWebhookEvent`.
- **INV-DB-03:** FKs financieras `RESTRICT`; nunca `CASCADE` desde `Workshop`.
- **INV-DB-04:** importes `Decimal` positivos y moneda ISO-4217; reversos son filas nuevas.
- **INV-DB-05:** `Invoice` única por `(subscription_id, period_start)` mientras no esté `void`.

---

## 6. Estados de la suscripción

### 6.1 Máquina de estados

```mermaid
stateDiagram-v2
    [*] --> trial: alta con trial
    [*] --> active: contratación directa

    trial --> active: conversión + pago aplicado
    trial --> expired: trial vencido sin conversión

    active --> past_due: renovación impaga
    active --> cancelled: baja voluntaria al fin de período / admin

    past_due --> active: pago aplicado dentro de la gracia
    past_due --> suspended: vence la gracia
    past_due --> cancelled: baja voluntaria
    past_due --> expired: fin de dunning sin pago

    suspended --> active: pago aplicado / reactivación admin
    suspended --> cancelled: baja voluntaria / admin
    suspended --> expired: retención vencida sin pago

    cancelled --> [*]
    expired --> [*]

    note right of active
        cancelAtPeriodEnd = true
        se muestra como "cancelación programada"
        pero el estado sigue siendo active
    end note
```

### 6.2 Estados persistidos y derivados

| Estado | ¿Persistido? | Significado | Acceso |
|---|---|---|---|
| `none` | No (sin fila) | Taller sin suscripción | Lectura + upsell |
| `trial` | Sí | Prueba de 14 días | Features del plan trial |
| `active` | Sí | Suscripción paga | Completo |
| `past_due` | Sí | Mora con gracia | Completo durante la gracia; luego suspendido |
| `grace` | Derivado | `past_due && now < graceEndsAt` | Completo |
| `suspended` | Sí | Sin pago o acción admin | Lectura + export + cierre de lo abierto |
| `cancelled` | Sí | Baja voluntaria o admin | Lectura + export |
| `expired` | Sí | Trial vencido o dunning agotado | Lectura + export |
| `cancel_scheduled` | Derivado | `active && cancelAtPeriodEnd` | Completo hasta el fin del período |
| `pending_payment` | No (estado de `Invoice`/`Payment`) | Hay un cobro en curso | Según suscripción |

### 6.3 Regla de acceso

```
si status ∈ {trial, active} y no suspendida  → acceso completo
si status = past_due y now < graceEndsAt       → acceso completo
si status ∈ {suspended, cancelled, expired}   → lectura + export + billing + cierre
si no hay suscripción                         → lectura base + upsell
```

La excepción de allowlist nunca permite **crear** atención, OT o sucursal: solo **cerrar/completar** lo existente.

---

## 7. Resolución de entitlements

### 7.1 Cadena

```mermaid
flowchart LR
    REQ["Request autenticado"] --> RBAC["RBAC<br/>PermissionResolver"]
    RBAC --> SUB["SubscriptionAccessGuard<br/>estado + graceEndsAt"]
    SUB --> FEAT["EntitlementsGuard<br/>@RequiresFeature"]
    FEAT --> QUOTA["QuotaService<br/>límites duros"]
    QUOTA --> CASE["Caso de uso / dominio"]
```

- **RBAC primero:** si el usuario no tiene el permiso, responde `403 PERMISSION_DENIED` aunque el plan incluya la feature.
- **Estado de cuenta segundo:** si la suscripción no permite operar, `403 SUBSCRIPTION_ACCESS_BLOCKED` con `reason`.
- **Feature tercero:** si el plan no la incluye, `402 FEATURE_NOT_IN_PLAN`.
- **Cuota cuarta:** si el recurso alcanzó el tope, `409 PLAN_LIMIT_REACHED` con `{ resource, limit, current }`.

Orden justificado: el usuario debe recibir el motivo más accionable y no se filtra información comercial a quien no tiene permiso.

### 7.2 Resolución

```
features efectivas = PlanFeature del plan de la Subscription vigente
límites efectivos  = PlanFeature.limitValue  (null = ilimitado)
uso                = conteo real por workshop (branches, members, vehicles)
```

- `core_history` es base no gateable: el historial del vehículo se lee aunque la suscripción esté suspendida.
- `multi_branch` no es feature: se deriva de `limit.branches > 1`.
- No hay fallback a plan `free`: sin suscripción, el conjunto de features operativas es vacío.

### 7.3 Caché

- Clave: `workshopId` (+ versión).
- TTL corto (60 s) **más** invalidación explícita por evento: cambio de plan, suspensión/reactivación, cambio de features/límites del catálogo, pago aplicado.
- La invalidación no es opcional: un webhook demorado no puede dejar el acceso viejo hasta el TTL.

### 7.4 Contrato de errores

| Caso | HTTP | Código | Payload |
|---|---|---|---|
| RBAC | 403 | `PERMISSION_DENIED` | `{}` |
| Feature no incluida | 402 | `FEATURE_NOT_IN_PLAN` | `{ feature, planCode }` |
| Límite duro | 409 | `PLAN_LIMIT_REACHED` | `{ resource, limit, current }` |
| Cuenta bloqueada | 403 | `SUBSCRIPTION_ACCESS_BLOCKED` | `{ reason, accessUntil? }` |

---

## 8. Ciclo de vida end-to-end

### 8.1 Trial

1. Taller reclamado/creado sin suscripción.
2. Backoffice o flujo de alta crea `Subscription` con plan `trial` (no vendible), `trialEndsAt = now + 14d`, `currentPeriodStart/End`.
3. Al convertirse: se programa/cambia a plan pago; el pago aplicado activa `active`.
4. Si vence: `expired`; sin features operativas, lectura + upsell.
5. Un trial por taller/CUIT; extensión manual una vez.

### 8.2 Contratación y pago inicial

```mermaid
sequenceDiagram
    participant O as Owner
    participant FE as Frontend
    participant BE as Billing
    participant MP as Mercado Pago
    participant DB as PostgreSQL

    O->>FE: elige plan
    FE->>BE: POST /billing/checkout (Idempotency-Key)
    BE->>DB: crea/reutiliza Invoice(open) + idempotency_key
    BE->>MP: crea preferencia/checkout
    MP-->>BE: checkoutUrl, preferenceId
    BE->>DB: guarda providerPreferenceId
    BE-->>FE: { checkoutUrl, invoiceId, reused }
    O->>MP: paga (checkout hospedado)
    MP-->>BE: webhook firmado
    BE->>DB: inserta BillingWebhookEvent (unique)
    BE->>DB: valida monto/moneda; registra Payment
    BE->>DB: ApplyPaymentToSubscription (transacción)
    BE->>DB: Subscription active + evento + Invoice paid
    BE-->>MP: 200
    FE->>BE: GET /billing/checkout-status
    BE-->>FE: { status: paid, subscription }
```

**Regla:** el retorno del navegador es UX. La activación la decide el backend con el webhook y las reglas de negocio.

### 8.3 Renovación

- Job diario detecta períodos por vencer.
- Genera `Invoice` del próximo período con el precio vigente.
- Si hay recurrencia, crea el cobro; si no, avisa y espera transferencia/conciliación.
- Pago aplicado → nuevo período, `active`, evento.
- Sin pago al vencer → `past_due`, `graceEndsAt = dueAt + 10d` (O-01).

### 8.4 Falla de pago, gracia y suspensión

```text
día 0     vence el pago            → past_due (banner, email)
día 0-10  gracia                  → acceso completo, reintentos y avisos
día 10    vence la gracia          → suspended (modo lectura)
día 40    retención sin pago       → expired o cancelled según motivo
```

- Reintentos: a cargo del proveedor si los ofrece; si no, el job crea nuevos intentos (nuevas `Payment`).
- La suspensión **no** cambia `Workshop.isActive`.
- Se permite cerrar episodios/OT abiertos y pagar.

### 8.5 Reactivación

- Desde `suspended`: si el pago se aplica, `active` (limpia gracia) o admin reactiva con motivo.
- Desde `cancelled`/`expired`: **nueva suscripción** (checkout), no se reutiliza la fila.
- La UI muestra “reactivación” y un historial consolidado.

### 8.6 Cambio de plan

- Self-service (post-MVP/flag): programa el cambio al próximo período, sin prorrateo.
- Admin: aplica inmediato sin movimiento de dinero, auditado.
- Downgrade: permitido con aviso; no se borra nada; no se crean recursos por encima del nuevo tope; el Owner regulariza.

### 8.7 Cancelación

- `cancelAtPeriodEnd = true`; sigue `active` hasta el fin.
- Al vencer: `cancelled` (voluntaria) o `expired` (impago/trial).
- El taller conserva lectura/exportación; el historial del vehículo permanece.

---

## 9. Pagos, webhooks y conciliación

### 9.1 Separación de conceptos

| Concepto | Tabla | Pregunta que responde |
|---|---|---|
| Obligación | `Invoice` | ¿Qué se debía pagar, por qué período y hasta cuándo? |
| Hecho del proveedor | `Payment` | ¿Qué pagó/revirtió el proveedor y con qué id? |
| Evento recibido | `BillingWebhookEvent` | ¿Qué notificación llegó y se procesó? |
| Historia del contrato | `SubscriptionEvent` | ¿Cómo cambió la suscripción y por qué? |

### 9.2 Idempotencia y orden

1. Verificar firma sobre **raw body** (mismo patrón que el webhook de Resend).
2. `INSERT ... ON CONFLICT DO NOTHING` en el inbox por `(provider, providerEventId)`.
3. Si ya existía: responder 2xx sin reprocesar.
4. Correlacionar por `external_reference`/`providerPaymentId`.
5. Lock en orden **Subscription → Invoice → Payment**.
6. Comparar `providerCreatedAt`: un evento viejo no pisa uno nuevo.
7. Validar `amount` y `currency` contra `Invoice`.
8. Nunca salir de un estado terminal por webhook.
9. Registrar `outcome` (`processed`, `ignored`, `orphan`, `failed`) y `processedAt`.
10. Responder 2xx rápido; el trabajo pesado, si lo hubiera, se resuelve en el job de conciliación.

### 9.3 Conciliación

Job diario que compara:

```
Invoice(s) del período ↔ Payment(s) del proveedor ↔ BillingWebhookEvent(s)
```

Diferencias posibles: pago sin factura (huérfano), factura sin pago, monto/moneda distintos, evento duplicado, evento tardío. Cada diferencia queda en una bandeja de conciliación para un admin; nunca se corrige silenciosamente.

### 9.4 Reembolsos y contracargos

- Se registran como `Payment` de `kind = refund | chargeback` con `parentPaymentId`.
- La fila original no se modifica.
- Requieren `admin.billing.refund`; no restauran acceso automáticamente.
- La decisión de acceso posterior es administrativa y auditada.

---

## 10. Multi-tenancy y seguridad

- **Scope:** `workshopId` sale del contexto activo validado por `WorkshopGuard`; nunca del body/query del cliente.
- **Consultas:** el repositorio de billing exige `workshopId` en todas las operaciones del taller. Las tablas comerciales lo llevan aunque sea derivable.
- **Plataforma:** `admin.billing.*` opera cross-tenant con auditoría; no usa un `workshopId` falso.
- **Webhooks:** sin guards de usuario; validación por firma + secreto; ruta fuera del prefijo de taller.
- **Impersonación:** mutaciones de billing prohibidas; si se permite lectura, se registra el actor real y el impersonado.
- **PCI:** checkout hospedado; Autentia nunca recibe PAN/CVV.
- **Secretos:** variables de entorno validadas por Joi; nunca en logs.
- **Logs:** se redactan tokens, secretos y datos de pago; los payloads del proveedor se guardan en el inbox, no en logs.
- **Aislamiento:** tests de integración que verifiquen que el taller A no puede leer ni mutar datos de B.

---

## 11. Administración de plataforma

La sección PLATFORM (ADR-004: Suscripciones, Facturación, Planes) permite:

| Acción | Permiso | Reglas |
|---|---|---|
| Crear/editar planes y features | `admin.billing.manage` | Validar códigos, límites, no dejar planes activos sin features base |
| Editar precios | `admin.billing.pricing` | Aviso 30 días a existentes (O-08) |
| Activar/desactivar plan | `admin.billing.manage` | No se desactiva un plan con suscripciones vigentes sin migración |
| Consultar suscripciones/pagos | `admin.billing.read` | Filtros, historial, diff |
| Suspender/reactivar | `admin.billing.manage` | Motivo obligatorio; efecto auditado |
| Extender período/trial | `admin.billing.manage` | Cortesía; registro |
| Reconciliar | `admin.billing.manage` | Rango/factura/pago; resultado |
| Reembolsar | `admin.billing.refund` | Registro de reverso; no automático |
| Ejecutar job | `admin.billing.manage` | Manual, con lock |
| Ver auditoría | `admin.billing.read` | `BillingAuditLog` + `SubscriptionEvent` |

Toda acción manual: `actorUserId`, `reason`, `before/after`, `createdAt`. Sin motivo no se ejecuta.

---

## 12. Experiencia del taller (resumen)

Documento completo: `04-FRONTEND-UX-DESIGN.md`.

- **Ubicación:** `WORKSHOP → Configuración → Suscripción y facturación`. Sin ítem nuevo en el sidebar operativo en MVP; banners con deep link.
- **Cuatro problemas, cuatro estados:** sin permiso / no incluido en plan / límite alcanzado / cuenta bloqueada. Nunca el mismo copy ni el mismo CTA.
- **Paywall suave** para feature y límite; **duro** solo para cuenta suspendida/vencida.
- **Un banner a la vez**, por prioridad, resuelto por backend (`attention`).
- **Owner** gestiona; **Manager** lee si tiene `subscription.read`; el resto ve el banner bloqueante y no datos comerciales.
- **Modo lectura:** el taller ve y exporta su información; puede cerrar lo abierto; no crea nuevo.
- **Retorno de checkout:** nunca se activa por query params; se consulta al backend y se muestran `success/pending/failure/unknown`.

---

## 13. Operación

### 13.1 Jobs

| Job | Frecuencia | Función |
|---|---|---|
| `renewal` | diario | Detectar períodos por vencer, generar `Invoice`, iniciar cobro |
| `trial-expiry` | diario | `trial → expired` |
| `dunning` | diario | `past_due → suspended` al vencer gracia; avisos |
| `cancel-at-period-end` | diario | `active → cancelled` al vencer |
| `reconcile` | diario | Facturas vs pagos vs eventos; bandeja de diferencias |
| `retention` | semanal | Política post-cancelación (90 días, O-12) |

Todos: `setInterval().unref()`, `pg_try_advisory_lock`, endpoint admin de ejecución manual, logs de inicio/fin/resultado.

### 13.2 Observabilidad

- Logs estructurados con `workshopId`, `subscriptionId`, `invoiceId`, sin PII de pago.
- Métricas: suscripciones por estado, pagos aprobados/rechazados, webhooks recibidos/procesados/huérfanos/fallidos, duración de jobs, cola de conciliación.
- Alertas: webhook con firma inválida repetida, inbox atascado, job sin correr, diferencia de conciliación, error 5xx del proveedor.

### 13.3 Runbook mínimo

1. Webhook no procesa → verificar firma/secreto, inbox, logs, reintentar desde el proveedor o conciliar.
2. Pago aprobado sin activar → revisar monto/moneda/período; aplicar manual auditado si corresponde.
3. Doble cobro → identificar `Payment` duplicada; reembolsar con `admin.billing.refund`.
4. Taller suspendido por error → reactivar con motivo; invalidar caché.
5. Job caído → ejecutar endpoint manual; revisar advisory lock.

---

## 14. Invariantes del sistema

- **INV-01:** una sola suscripción vigente por taller.
- **INV-02:** un pago aprobado no activa por sí solo; se aplica con reglas de negocio.
- **INV-03:** un webhook no mueve un estado terminal ni retrocede un período.
- **INV-04:** `Payment` es inmutable; los reversos son filas nuevas.
- **INV-05:** no hay cascada sobre la historia financiera.
- **INV-06:** los límites tienen una sola fuente (`PlanFeature.limitValue`).
- **INV-07:** no hay fallback a plan gratuito.
- **INV-08:** el historial del vehículo nunca se bloquea por plan ni deuda.
- **INV-09:** el plan no reemplaza al permiso.
- **INV-10:** toda acción administrativa de billing es auditada con motivo.
- **INV-11:** el taller solo accede a sus propios datos comerciales.
- **INV-12:** el retorno del checkout no es fuente de verdad.

---

## 15. Escenarios de aceptación end-to-end

**E2E-01 — Trial a pago.**
Dado un taller en `trial` con 5 días restantes, cuando el Owner contrata Profesional y el pago se aprueba, entonces la suscripción pasa a `active`, el período comienza, las features se habilitan y se registra el evento.

**E2E-02 — Pago rechazado.**
Dado un pago rechazado, cuando llega el webhook, entonces la suscripción **no** se activa, la `Invoice` queda abierta, se notifica y se reintenta.

**E2E-03 — Gracia y suspensión.**
Dado `past_due` con `graceEndsAt = hoy`, cuando corre el job, entonces pasa a `suspended`, el taller queda en lectura, puede exportar y cerrar un episodio abierto, y no puede crear otro.

**E2E-04 — Webhook duplicado.**
Dado un evento ya procesado, cuando llega de nuevo, entonces se ignora y responde 2xx sin doble pago ni doble período.

**E2E-05 — Webhook fuera de orden.**
Dado un evento viejo de un pago ya aprobado, cuando llega, entonces no retrocede el período ni el estado.

**E2E-06 — Monto manipulado.**
Dado un pago con monto distinto a la factura, cuando se procesa, entonces no activa; queda para conciliación manual.

**E2E-07 — Límite de sucursales.**
Dado un plan con `limit.branches = 1` y una sucursal existente, cuando se intenta crear otra, entonces `409 PLAN_LIMIT_REACHED` con `{resource, limit, current}`; no se crea.

**E2E-08 — Feature no incluida.**
Dado un plan sin `api_access`, cuando un Owner con permiso intenta usar la API, entonces `402 FEATURE_NOT_IN_PLAN`; la UI muestra paywall, no “sin permiso”.

**E2E-09 — Sin permiso.**
Dado un mecánico sin `subscription.manage`, cuando intenta cancelar, entonces `403 PERMISSION_DENIED`; no se muestra upsell.

**E2E-10 — Aislamiento.**
Dado el taller A autenticado, cuando consulta la suscripción del taller B, entonces 404/403 y nunca datos de B.

**E2E-11 — Cancelación programada.**
Dado `active` con `cancelAtPeriodEnd`, cuando vence el período, entonces pasa a `cancelled` (o `expired` si corresponde), conserva lectura y no se borra historia.

**E2E-12 — Reactivación.**
Dado `expired`, cuando el Owner contrata de nuevo, entonces se crea una nueva suscripción, la UI muestra el historial consolidado y no se duplica el taller.

---

## 16. Alcance MVP vs etapas posteriores

| Capacidad | MVP | Post-MVP |
|---|---|---|
| Planes, features, límites, entitlements | ✅ | — |
| Trial, estados, gracia, suspensión | ✅ | — |
| Admin de planes/suscripciones y auditoría | ✅ | — |
| Checkout hospedado + transferencia manual | ✅ (flag según O-15) | Recurrencia automática |
| Webhooks, conciliación, comprobante interno | ✅ | Multi-proveedor |
| Dunning y notificaciones | ✅ | Automatización avanzada |
| Self-service completo | — | ✅ |
| Prorrateo, add-ons, `SubscriptionItem` | — | ✅ |
| Facturación fiscal ARCA | Manual A/B | ✅ integración |
| Billing de Dealership | — | Enterprise |
| Plan versioning / grandfathering complejo | Snapshot | ✅ |

---

## 17. Decisiones resueltas y su efecto

El dueño del producto aprobó las recomendaciones de `O-01…O-20` el **2026-12-12** (`06-DECISION-LOG.md` §3). Las que más impactan este diseño:

| Decisión | Resolución aprobada |
|---|---|
| O-01 gracia | 10 días, configurable y persistido en `graceEndsAt` |
| O-02 suspensión | Lectura + exportación + billing + cierre de episodios/OT abiertos; sin altas nuevas |
| O-03 trial | 14 días, sin tarjeta, plan `trial` con features de Profesional, 1 sucursal / 5 miembros |
| O-04 free tier | Sin plan `free` en el MVP; `expired` no tiene features operativas |
| O-06/O-07 cambios de plan | Próximo período self-service, admin inmediato sin dinero, sin prorrateo; downgrade con aviso y sin borrar |
| O-08 precio/IVA | ARS ajustable, IVA incluido, aviso 30 días; valor numérico pendiente de definición comercial |
| O-09 fiscal | Comprobante interno + Factura A/B manual; ARCA post-MVP |
| O-10 Dealership | Fuera del MVP; la vinculada usa la suscripción del taller |
| O-11 `maxVehicles` | Blando con valor inicial `null` (ilimitado) y medidor; nunca bloquea el alta |
| O-12 retención | 90 días operativos; historial del vehículo permanece; financieros según plazo legal |
| O-15 self-service | Híbrido: trial self-service, contratación asistida; checkout post-MVP |
| O-16 proveedor | Mercado Pago + transferencia manual; recurrencia detrás de flag |

El diseño se implementa con estos valores; los que son parámetros operativos quedan en configuración (`DUNNING_GRACE_DAYS`, `TRIAL_DAYS`, feature flags).

---

## 18. Mapa de documentos

| Documento | Contenido |
|---|---|
| `01-PRODUCT-MODEL.md` | Qué vendemos, a quién, planes, métricas, decisiones comerciales |
| `02-DOMAIN-DESIGN.md` | Dominio, estados, reglas, APIs, seguridad, eventos |
| `03-DATABASE-DESIGN.md` | Modelo de persistencia, constraints, índices, migración |
| `04-FRONTEND-UX-DESIGN.md` | Flujos, pantallas, estados, permisos, wireframes |
| `05-PAYMENT-INTEGRATION.md` | Proveedores, cobros, webhooks, conciliación, facturación |
| `06-DECISION-LOG.md` | Decisiones, alternativas, pendientes, riesgos |
| `07-IMPLEMENTATION-ROADMAP.md` | Fases, dependencias, criterios de aceptación |
| `08-SYSTEM-DESIGN.md` | Esta síntesis integral |

---

## 19. Respuestas a las 12 preguntas del objetivo

1. **¿Cómo gana dinero Autentia?** Suscripción SaaS al taller por planes con topes de operación; sin cobro por vehículo ni por atención.
2. **¿Qué planes?** `Esencial`, `Profesional`, `Red` + `trial` oculto; enterprise fuera de catálogo.
3. **¿Qué incluye cada plan?** Features operativas del taller y `limit.branches/members/vehicles`; detalle en `01-PRODUCT-MODEL.md`.
4. **¿Cómo se contrata?** MVP asistido por backoffice; trial self-service; self-service completo post-MVP.
5. **¿Cómo se paga?** Checkout hospedado (Mercado Pago) o transferencia conciliada; `Invoice` + `Payment` + webhook verificado.
6. **¿Cómo se renueva?** Job de renovación genera la factura del período; recurrencia si el proveedor la ofrece; si no, aviso y conciliación.
7. **¿Qué pasa si no paga?** `past_due` con 10 días de gracia; luego `suspended` en modo lectura; retención y `expired/cancelled`.
8. **¿Qué pasa si cancela?** `cancelAtPeriodEnd`; al vencer `cancelled`, lectura/exportación, historial intacto.
9. **¿Cómo se aplican las restricciones?** RBAC → estado de cuenta → feature → cuota, con códigos 403/402/409 distintos y UI de paywall diferenciada.
10. **¿Cómo se administra desde PLATFORM?** CRUD de planes/features, consulta de suscripciones/pagos, acciones manuales con motivo y auditoría, conciliación y jobs.
11. **¿Cómo se integra con la arquitectura actual?** Módulo `billing` + `common/entitlements`, Prisma/PostgreSQL, EventEmitter2 post-commit, guards existentes, patrón de webhook de Resend.
12. **¿Qué desarrollar primero?** Roadmap en `07-IMPLEMENTATION-ROADMAP.md`: fundaciones de datos y entitlements antes de cobros; cobros antes de dunning; self-service al final.

---

**Fin del diseño integral.**
