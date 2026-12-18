# 06 — Registro de decisiones

> **Proyecto:** Autentia · **Fecha:** 2026-12-12 · **Estado:** decisiones aprobadas por el dueño del producto (2026-12-12)
> **Participantes:** Product Manager, Technical Lead Backend, Technical Lead Frontend, Database Architect y agente coordinador.
> **Método:** auditoría del repo → propuestas individuales → revisión cruzada → consolidación.
> **Alcance:** diseño. No se modificó código, schema, migraciones, endpoints ni UI.

Este documento es la **fuente de verdad** para resolver contradicciones entre los documentos 01–05 y 08. Cuando un documento especializado difiera de este registro, prevalece este registro hasta que el dueño del producto decida lo contrario.

Leyenda:

- **D-xx** = decisión cerrada por el equipo coordinado (técnica o de interpretación).
- **O-xx** = decisión que requirió intervención del dueño del producto. **Todas fueron resueltas el 2026-12-12** (ver §3); donde un documento diga "pendiente", rige la resolución de este registro.
- **[HIPÓTESIS]** = valor de trabajo, no definitivo.

---

## 1. Glosario canónico

Un solo nombre por concepto. Los documentos 01–05 y 08 deben usarlo.

| Término | Definición | No es |
|---|---|---|
| **Plan** | Producto comercial: precio, periodicidad, features y límites. | No es un permiso ni un rol. |
| **Feature / Entitlement** | Capacidad del producto habilitada por un plan (`work_orders`, `api_access`). | No es un permiso de seguridad. |
| **PlanFeature** | Relación plan ↔ feature, con `limitValue` opcional. | No reemplaza `Permission`. |
| **Subscription** | Contrato comercial de un `Workshop` con Autentia: plan, estado, período, precio acordado. | No es el pago ni la factura. |
| **Billing period** | Intervalo semiabierto `[start, end)` por el que se cobra. | No es el mes calendario necesariamente. |
| **Invoice** | Documento **interno** de período: qué se debía pagar, cuándo vencía y en qué estado está. | No es la factura fiscal AFIP/ARCA en el MVP. |
| **Payment** | Hecho reportado por el proveedor de pagos: una fila inmutable por pago/intento identificado. | No es la intención de cobro ni la suscripción. |
| **BillingWebhookEvent** | Evento crudo recibido del proveedor, en inbox idempotente. | No es un evento de dominio. |
| **SubscriptionEvent** | Historial append-only de cambios de la suscripción (estado, plan, período, precio). | No es un log técnico. |
| **BillingAuditLog** | Auditoría de acciones administrativas sobre catálogo y suscripciones. | No es visible al taller. |
| **Grace** | Ventana entre vencimiento impago y suspensión (`past_due && now < graceEndsAt`). | No es un estado persistido. |
| **Trial** | Período de prueba con plan oculto `trial`. | No es un plan gratuito permanente. |
| **Dunning** | Proceso de reintentos, avisos y suspensión por impago. | No es un estado. |
| **Prorrateo** | Ajuste de importe al cambiar de plan a mitad de período. | No se usa en el MVP. |
| **Tenant** | Organización aislada. En billing MVP: `Workshop`. | No es el usuario. |

**Regla de oro:** el dominio de Autentia **no decide** por plan. El gating de features y cuotas ocurre en la capa de aplicación/guards, antes del dominio (visión 1.8 y ADR-003).

---

## 2. Decisiones cerradas por el equipo (D)

### D-01 — El tenant que paga es el taller

- **Problema:** a quién se le cobra.
- **Alternativas:** propietario del vehículo / taller / ambos / concesionaria.
- **Resolución:** `Workshop` es el único tenant monetizado en el MVP. PERSONAL es gratuito. DEALERSHIP queda fuera del billing MVP: la concesionaria vinculada 1:1 a un taller opera bajo la suscripción de ese taller; la no vinculada se maneja como acuerdo enterprise fuera del sistema. PLATFORM no se monetiza.
- **Justificación:** el taller captura valor operativo y tiene flujo de caja; el propietario es beneficiario del historial, no pagador inicial. El schema ya tiene `Subscription.workshopId`.
- **Impacto:** frontend no muestra sección de billing en DEALERSHIP/PERSONAL; backend scopea por `workshopId`; database no agrega `tenantType` ni `billingAccountId` en el MVP.
- **Riesgo:** si una concesionaria necesita facturar aparte, habrá que introducir una entidad de facturación superior. Se posterga con justificación.

### D-02 — La métrica de valor es la operación del taller, no el consumo

- **Problema:** qué dimensión explica el precio.
- **Alternativas:** por usuario, por sucursal, por vehículo, por atención, flat con topes.
- **Resolución:** flat por plan con topes. Dimensión primaria: sucursales; secundaria: miembros. **No se cobra por vehículo ni por CareEpisode.** Los vehículos son un límite blando (o ilimitado) y las atenciones no tienen límite comercial.
- **Justificación:** el seat puro castiga tener mecánicos; el consumo castiga registrar historia; el vehículo no lo controla el taller. Cobrar por atención contradice la misión de preservar historial.
- **Impacto:** `maxBranches` y `maxMembers` son límites duros; `maxVehicles` blando/ilimitado; sin `SubscriptionItem` ni metering en MVP.
- **Riesgo:** un taller con muchas sucursales y pocos miembros podría subvaluarse; se ajusta con bandas de plan.

### D-03 — Tres planes + trial, sin free tier permanente

- **Problema:** estructura comercial.
- **Alternativas:** freemium / solo trial / híbrido.
- **Resolución:** `Esencial`, `Profesional`, `Red` (nombres tentativos) + `trial` oculto. **No hay plan `free` en el MVP.** `none`/`expired` no inventan un plan: no tienen features operativas, pero conservan lectura, exportación y billing.
- **Justificación:** el free tier permanente agrega soporte, abuso y canibalización antes de validar disposición a pagar. El trial cubre descubrimiento. Reevaluar post-MVP un free "solo contribución de historial".
- **Impacto:** el resolver de entitlements no tiene fallback a free; la UI de `expired` no promete operación.
- **Riesgo:** pérdida de adopción por falta de plan gratuito; se mitiga con trial y onboarding asistido.

### D-04 — MVP asistido, trial self-service

- **Problema:** cómo se contrata en la primera etapa.
- **Alternativas:** self-service / asistido / híbrido.
- **Resolución:** el taller puede registrarse y probar solo (trial). La contratación, el cobro y los cambios de plan se gestionan asistidos por backoffice en el MVP. Self-service completo queda post-MVP.
- **Justificación:** no existe billing, el mercado argentino exige factura/conciliación y los medios son mixtos. La venta asistida reduce fraude y errores.
- **Impacto:** frontend MVP = resumen, comparador, paywalls y solicitud/contacto; checkout self-service queda detrás de feature flag. Backend prioriza endpoints de lectura y acciones de plataforma.
- **Riesgo:** costo operativo de ventas; se compensa con menos incidentes de cobro.

### D-05 — Límites duros vs blandos

- **Problema:** qué pasa al alcanzar un tope.
- **Alternativas:** todo duro / todo blando / mixto.
- **Resolución:** **duros:** sucursales y miembros (bloquean altas nuevas; lo existente sigue operando). **Blandos:** vehículos en cartera, almacenamiento y mensajería (avisan, no bloquean el alta del vehículo). **Sin límite comercial:** atenciones/CareEpisodes.
- **Justificación:** sucursales y miembros representan capacidad estructural del plan; el vehículo es del cliente final y bloquearlo castiga al propietario y al taller.
- **Impacto:** `QuotaService` solo bloquea branches/members; vehículos devuelven warning, nunca 409.
- **Riesgo:** abuso de storage; se controla con fair use técnico.

### D-06 — Gracia de 10 días, persistida

- **Problema:** cuánto dura la gracia y cómo se calcula.
- **Alternativas:** 5 / 7 / 10 / 15 días; derivada vs persistida.
- **Resolución:** `past_due` con `graceEndsAt` **persistido** al entrar en mora. **10 días** (O-01 resuelta). Configurable por entorno, pero el valor ya comunicado no cambia retroactivamente.
- **Justificación:** con transferencias y conciliación manual en Argentina, 5 días es demasiado corto; recalcular la gracia en cada request haría cambiar fechas ya comunicadas.
- **Impacto:** backend persiste `pastDueSince`, `graceEndsAt`; frontend muestra la fecha que envía el backend, nunca la calcula; database indexa `(status, grace_ends_at)`.
- **Riesgo:** morosidad prolongada; se mitiga con dunning y suspensión.

### D-07 — Suspensión = lectura + exportación + cierre de lo abierto

- **Problema:** qué se bloquea al suspender.
- **Alternativas:** corte total / solo lectura / bloqueo total post-gracia / operación indefinida.
- **Resolución:** en `suspended`, `cancelled` y `expired`: **lectura y exportación siempre**; sin nuevas altas ni operación; allowlist para (a) billing, (b) **cerrar** CareEpisodes/OT ya abiertas (nunca crear), (c) completar un pago. `Workshop.isActive` no cambia.
- **Justificación:** no dejar una atención del vehículo a medias; el historial ya aportado no se borra ni se oculta; el estado comercial no debe confundirse con el estado operativo del taller.
- **Impacto:** dos guards (`SubscriptionAccessGuard` y `EntitlementsGuard`) + decorador `@AllowsDuringSuspension`; frontend muestra modo lectura y el CTA de cierre.
- **Riesgo:** fuga de operación por allowlist demasiado amplia; la lista debe ser explícita y testeada.

### D-08 — Cancelación programada con flag; `cancelled` es terminal

- **Problema:** cómo se representa una baja al fin del período.
- **Alternativas:** estado `cancel_scheduled` / flag `cancelAtPeriodEnd` / `cancelled` con fecha futura.
- **Resolución:** `cancelAtPeriodEnd = true` sobre `active`. Al vencer: `cancelled` si la baja fue voluntaria o administrativa; `expired` si fue trial no convertido o fin por impago. `cancel_scheduled` es derivado, nunca persistido. Se guarda `endedReason` para métricas (voluntary, non_payment, trial, admin, fraud).
- **Justificación:** sin distinción no hay churn voluntario vs involuntario ni copy correcto. `cancelled` con fin futuro es ambiguo y rompe guards.
- **Impacto:** API devuelve `status + cancelAtPeriodEnd + attention`; UI no infiere; database agrega `cancel_at_period_end`, `cancelled_at`, `ended_reason`.
- **Riesgo:** doble semántica si se agrega un estado nuevo; mantener una sola fuente.

### D-09 — Los estados terminales no se reactivan: nueva suscripción

- **Problema:** reactivación desde `cancelled`/`expired`.
- **Alternativas:** reutilizar la fila / crear una nueva.
- **Resolución:** se crea una **nueva fila** de `Subscription` (nuevo período y plan). La UI muestra solo la corriente; el historial completo queda en `SubscriptionEvent` y en las filas anteriores. "No duplicar" aplica al taller y sus datos, no a la fila comercial.
- **Justificación:** preserva historia inmutable y evita reescribir estados terminales; el índice único parcial lo permite.
- **Impacto:** endpoints de reactivación devuelven la nueva suscripción; UI etiqueta "reactivada", no "misma suscripción".
- **Riesgo:** confusión del cliente; se resuelve con copy.

### D-10 — Cambios de plan sin prorrateo en el MVP

- **Problema:** upgrade/downgrade a mitad de período.
- **Alternativas:** prorrateo automático / cambio al próximo período / inmediato sin cobro.
- **Resolución:** self-service = **cambio programado al próximo período, sin prorrateo**. El admin de plataforma puede aplicar inmediato **sin movimiento de dinero** (auditado) o generar un ajuste manual. Downgrade permitido con aviso; no se borra nada; no se pueden crear recursos por encima del nuevo tope.
- **Justificación:** el prorrateo es fuente de errores y disputas; con venta asistida se resuelve manualmente. Bloquear el downgrade empuja al churn total.
- **Impacto:** UI muestra fecha de efecto y próximo importe, nunca "diferencia prorrateada"; backend actualiza in-place; database registra el cambio en `SubscriptionEvent`.
- **Riesgo:** percepción de injusticia al hacer upgrade; se compensa con aplicación inmediata por admin.

### D-11 — Trial con plan oculto dedicado

- **Problema:** qué features y topes tiene el trial.
- **Alternativas:** features completas / plan Profesional / overrides por suscripción / plan `trial`.
- **Resolución:** plan `trial` **no vendible** sembrado con features de Profesional y límites `branches=1`, `members=5`, `trialDays=14`. Sin tarjeta. Uno por taller/CUIT (verificación manual si `taxId` es nulo). Extensión manual una vez por admin.
- **Justificación:** evita regalar 3 sucursales/10 miembros o crear overrides por suscripción (una suscripción = un plan es una invariante sana).
- **Impacto:** seed, comparador no muestra trial; `trialEndsAt` editable; al convertir se cambia a plan pago normal.
- **Riesgo:** abuso con talleres nuevos; control por CUIT/identidad y límites acotados.

### D-12 — Feature ≠ Permission; `PlanPermission` se depreca

- **Problema:** el schema actual ata planes a permisos de seguridad.
- **Alternativas:** mantener `PlanPermission` como catálogo / crear `Feature`/`PlanFeature`.
- **Resolución:** `Feature` (catálogo) + `PlanFeature` (con `limitValue`). `Permission` queda exclusivamente para RBAC. `core_history` es capacidad base **no gateable**: el historial del vehículo nunca se bloquea por plan. `PlanPermission` se backfillea y se elimina en la fase de contract.
- **Justificación:** ADR-003 y visión 1.7 lo establecen; una feature no es una acción de seguridad.
- **Impacto:** backend resuelve entitlements desde `PlanFeature`; seed cambia; `delete-permission.handler.ts` debe dejar de consultar `planPermissions` antes del drop.
- **Riesgo:** migración mal secuenciada rompe el handler; se hace aditiva primero.

### D-13 — Máquina de estados canónica

- **Problema:** qué estados se persisten y cuáles se derivan.
- **Alternativas:** todos persistidos / mínimo persistido + derivados.
- **Resolución:** persistidos: `trial`, `active`, `past_due`, `suspended`, `cancelled`, `expired`. Derivados: `none` (sin fila), `grace` (`past_due && now < graceEndsAt`), `cancel_scheduled` (`active && cancelAtPeriodEnd`). `pending_payment` es estado de `Invoice`/`Payment`, no de `Subscription`. `suspended` permanece dentro del índice único parcial. Transiciones: `trial→active|expired`, `active→past_due|cancelled`, `past_due→active|suspended|cancelled|expired`, `suspended→active|cancelled|expired`. Terminales no salen por webhook.
- **Justificación:** mínimo estado persistido que soporta dunning y acceso sin transiciones artificiales.
- **Impacto:** enum Prisma + `ALTER TYPE ADD VALUE 'past_due'` en migración separada; guards evalúan `graceEndsAt` en el request.
- **Riesgo:** jobs demorados que dejen `past_due` con gracia vencida; el guard debe evaluar fechas, no solo `status`.

### D-14 — Una sola suscripción vigente por taller

- **Problema:** doble contratación o doble activación.
- **Alternativas:** validación en aplicación / unique total / índice único parcial.
- **Resolución:** índice único parcial `UNIQUE(workshop_id) WHERE status IN ('trial','active','past_due','suspended')`. `cancelled`/`expired` liberan el índice para una nueva fila. Upgrade/downgrade es in-place, nunca una segunda fila.
- **Justificación:** garantiza la invariante a nivel DB incluso con concurrencia o webhooks duplicados.
- **Impacto:** migración con deduplicación manual previa en producción; backend captura el error y lo traduce a conflicto de dominio.
- **Riesgo:** datos preexistentes duplicados; se revisan uno por uno, no se descarta automáticamente el más viejo.

### D-15 — Modelo de pagos: Invoice + Payment + BillingWebhookEvent

- **Problema:** tres propuestas distintas para el mismo hecho financiero.
- **Alternativas:**
  - A. `PaymentOrder` + `PaymentTransaction` + `BillingWebhookEvent` (backend).
  - B. `Invoice` + `Payment` mutable + `BillingEvent` (database inicial).
  - C. `Invoice` + `Payment` inmutable + `BillingWebhookEvent` (resolución).
- **Resolución:** **C**.
  - `Invoice`: obligación/intención de cobro por período; `workshopId`, `subscriptionId?`, `planId`, período, importe, moneda, `dueAt`, estado (`draft|open|paid|void|uncollectible`), `number` interno nullable, `providerPreferenceId?`, `checkoutUrl?`, `checkoutExpiresAt?`, `idempotencyKey`.
  - `Payment`: hecho del proveedor, **inmutable**: `invoiceId?` (nullable hasta correlación), `provider`, `providerPaymentId`, estado monotónico (`pending|approved|rejected|refunded|charged_back`), `kind` (`payment|refund|chargeback`), `parentPaymentId?`, importe, moneda, fee/net, `providerCreatedAt`, `paidAt`.
  - `BillingWebhookEvent`: inbox `UNIQUE(provider, providerEventId)`, payload, `providerCreatedAt`, `outcome`, `processedAt`, `error`.
  - `PaymentOrder` y `PaymentTransaction` **no se crean** en el MVP. Si el proveedor exige múltiples intenciones simultáneas o multi-adquirente, se separan después.
- **Justificación:** `Invoice` es la intención de cobro y ancla del dunning; `Payment` es el hecho inmutable del proveedor (permite reintentos, refunds y chargebacks como filas nuevas); el inbox es el webhook. Tres conceptos, tres tablas. Se evita conflacionar intención y hecho.
- **Impacto:** API de historial normaliza `Invoice` + `Payment`; conciliación cruza factura ↔ pago ↔ evento; refunds no mutan la fila original.
- **Riesgo:** si el checkout necesita una entidad propia, migrar a `PaymentOrder`; el diseño lo permite sin romper `Payment`.

### D-16 — `Invoice` interna, no fiscal

- **Problema:** qué representa la factura del MVP.
- **Alternativas:** factura fiscal / comprobante interno / recibo del proveedor.
- **Resolución:** `Invoice` es **interna y no fiscal**: número interno con secuencia propia, período, vencimiento, estado, `receiptUrl?`, `fiscalInvoiceNumber?` para la factura manual emitida fuera. La UI dice "comprobante", no "factura legal". AFIP/ARCA queda fuera del MVP.
- **Justificación:** integrar ARCA es un proyecto aparte; el taller necesita un comprobante de período y finanzas necesita conciliar. El proveedor de pagos no reemplaza la obligación de facturar.
- **Impacto:** database `Invoice` sin numeración fiscal; frontend no promete factura electrónica; PM define proceso manual A/B.
- **Riesgo:** el cliente puede exigir Factura A; se cubre con emisión manual y datos fiscales capturados.

### D-17 — Límites con una sola fuente: `PlanFeature.limitValue`

- **Problema:** `Plan.maxMembers/maxBranches/maxVehicles` vs `PlanFeature.limitValue`.
- **Alternativas:** columnas de `Plan` (más simple) / `PlanFeature.limitValue` (más flexible).
- **Resolución:** `PlanFeature.limitValue` es la **única fuente**. `Feature.kind` = `boolean | limit`. Las columnas `Plan.max*` se backfillean y quedan **deprecadas** hasta la fase de contract.
- **Justificación:** el dueño del producto pidió que el administrador pueda modificar la configuración comercial sin tocar código. Con columnas fijas, cada límite nuevo requiere migración y deploy. El costo extra es una tabla de relación.
- **Impacto:** API devuelve `limits: { 'limit.branches': n | null, ... }`; frontend no conoce columnas; database migra y depreca.
- **Riesgo:** dos fuentes durante la transición; se prohíbe leer las columnas una vez desplegado billing.

> Nota de disenso: el TL Backend había recomendado conservar las columnas en el MVP por simplicidad. El coordinador prioriza el requisito de configurabilidad comercial del dueño del producto. La alternativa quedó descartada con O-19.

### D-18 — Webhooks idempotentes, ordenados y validados

- **Problema:** duplicados, desorden y montos manipulados.
- **Alternativas:** confiar en el proveedor / inbox idempotente + transición monotónica.
- **Resolución:** verificar firma sobre raw body; insertar en inbox con `UNIQUE(provider, providerEventId)`; `providerCreatedAt`; nunca retroceder un estado terminal; update condicional por estado esperado; validar `amount`/`currency` contra `Invoice` antes de activar; un pago aprobado **no activa** por sí solo: lo hace `ApplyPaymentToSubscription` validando orden, monto, moneda y período. Eventos huérfanos quedan `orphan` para conciliación.
- **Justificación:** la idempotencia por unique evita dobles, no desorden ni fraude; la activación es una regla de negocio, no un efecto del webhook.
- **Impacto:** backend con locks en orden Subscription → Invoice → Payment; database con `providerCreatedAt`, `outcome`, `processedAt`; job de reconciliación.
- **Riesgo:** proveedor sin id de evento estable; el adaptador debe derivar una clave canónica documentada.

### D-19 — Dinero, fechas y períodos

- **Problema:** representación de importes y períodos.
- **Alternativas:** float / Decimal; date / timestamptz; intervalo cerrado / semiabierto.
- **Resolución:** `Decimal(12,2)` + `currency CHAR(3)` ISO-4217 (ARS inicial). Fechas `timestamptz(6)`; período semiabierto `[start, end)`; cálculo calendario en `America/Argentina/Buenos_Aires` con clamp de fin de mes (31/01 → 28/02). La UI formatea; el backend calcula.
- **Justificación:** float pierde centavos; `date` no representa instantes de pago; sumar 30 días rompe meses.
- **Impacto:** API ISO 8601 con offset; database CHECKs de importes no negativos; frontend no hace aritmética de fechas.
- **Riesgo:** DST o cambio de huso; se usa librería de zonas, no offset fijo.

### D-20 — Integridad referencial financiera

- **Problema:** `Subscription.workshopId` hoy es `CASCADE`.
- **Alternativas:** cascade / restrict / set null.
- **Resolución:** FKs financieras `RESTRICT` (Workshop → Subscription/Invoice/Payment/Event). El borrado de taller existente es **soft-delete** (`deletedAt`, `isActive=false`), por lo que no se rompe. Nunca cascada sobre historia de cobro.
- **Justificación:** un pago o factura no debe desaparecer por borrar un taller.
- **Impacto:** migración de constraints; purga futura solo por anonimización explícita.
- **Riesgo:** un `DELETE` físico de taller fallará; es intencional y debe documentarse.

### D-21 — Jobs sin infraestructura extra

- **Problema:** renovaciones, dunning, expiración de trial y cancelaciones programadas.
- **Alternativas:** cron externo / cola / `setInterval` in-process.
- **Resolución:** jobs in-process con `setInterval().unref()` + `pg_try_advisory_lock` para exclusión entre instancias + endpoint admin de ejecución manual. Sin colas ni outbox en el MVP.
- **Justificación:** el repo ya es un monolito y no tiene worker; advisory lock evita doble ejecución.
- **Impacto:** backend; database índice por estado/fecha; observabilidad de job runs.
- **Riesgo:** si el proceso está caído, el job no corre; el endpoint manual y la reconciliación lo compensan.

### D-22 — Permisos y acciones

- **Problema:** quién ve, quién paga, quién administra.
- **Alternativas:** hardcodear Owner / permisos.
- **Resolución:**
  - Taller: `subscription.read` (resumen, plan, uso, precios, historial de pagos y comprobantes) y `subscription.manage` (checkout, cambio, cancelar/reactivar, medios, datos fiscales). `manage` implica `read`. Seed: ambos al rol `owner`; `read` opcional a roles que el taller defina.
  - El estado mínimo de cuenta para banners (suspendida, pago rechazado, gracia) se expone a cualquier miembro del taller con `GET /billing/access-status` bajo `WorkshopGuard`, sin datos comerciales.
  - Plataforma: `admin.billing.read`, `admin.billing.manage`, `admin.billing.refund`, `admin.billing.pricing`. `super_admin` recibe todos; se mapea a los `SystemRole` existentes.
  - La UI decide por capacidades, nunca por nombre de rol.
- **Justificación:** ADR-003; hoy `subscription.manage` existe pero no está asignado a ningún rol.
- **Impacto:** seed, guards, matriz de UI; `subscription.read` es nuevo.
- **Riesgo:** roles custom sin permiso; el Owner puede asignarlo desde Configuración.

### D-23 — Auditoría de billing

- **Problema:** trazabilidad de cambios comerciales.
- **Alternativas:** solo logs / `WorkshopAuditLog` / tablas propias.
- **Resolución:** `SubscriptionEvent` append-only para la historia de la suscripción (estado, plan, período, precio, actor, motivo, metadata). `BillingAuditLog` para acciones de plataforma sobre catálogo y overrides manuales (actor, acción, entidad, before/after JSONB, motivo). `WorkshopAuditLog` no se usa para billing de plataforma.
- **Justificación:** la historia comercial debe ser consultable y demostrable; los logs de aplicación no alcanzan.
- **Impacto:** backend registra en la misma transacción; frontend de plataforma muestra motivo y diff.
- **Riesgo:** PII/fiscal en JSONB; se minimiza y se protege por permisos.

### D-24 — Contrato de errores y estados de UI

- **Problema:** cada especialista propuso códigos distintos.
- **Alternativas:** 403 para todo / 402+409+403.
- **Resolución:**
  - `403 PERMISSION_DENIED`: RBAC.
  - `402 FEATURE_NOT_IN_PLAN`: feature no incluida.
  - `409 PLAN_LIMIT_REACHED`: cuota dura (`errors: { resource, limit, current }`).
  - `403 SUBSCRIPTION_ACCESS_BLOCKED`: cuenta suspendida/vencida/cancelada (`errors.reason`).
  - La UI distingue cuatro estados visuales: sin permiso / no incluido / límite / cuenta bloqueada. Sin upsell en problemas de permiso.
- **Justificación:** el usuario debe saber si el problema es de rol, de plan, de tope o de cuenta; mezclarlos genera tickets y frustración.
- **Impacto:** backend códigos estables; frontend mapea a paywalls distintos.
- **Riesgo:** proxies que rompan 402; se puede mapear a 403 con código propio sin cambiar el backend.

### D-25 — Checkout hospedado y retorno verificado

- **Problema:** cómo se paga sin tocar tarjetas.
- **Alternativas:** formulario propio / checkout hospedado.
- **Resolución:** checkout hospedado del proveedor; el backend nunca ve PAN/CVV (PCI SAQ-A). La URL de retorno usa `orderId`/`invoiceId` propio; la UI **nunca** activa por query params: consulta el estado al backend y el webhook es la verdad. Billing durante impersonación: mutaciones prohibidas; lectura auditada.
- **Justificación:** seguridad y responsabilidad PCI; el retorno es UX, no fuente de verdad.
- **Impacto:** backend `POST /billing/checkout` + `GET /billing/checkout-status`; frontend polling acotado; audit del actor real.
- **Riesgo:** webhook demorado; la UI muestra "pendiente" y no promete activación inmediata.

### D-26 — Abstracción de proveedor de pagos

- **Problema:** no acoplar el dominio a un proveedor.
- **Alternativas:** integración directa / puerto-adaptador.
- **Resolución:** puerto `PaymentProvider` con adaptadores (`MercadoPagoAdapter` primero, `ManualTransferAdapter` para conciliación). El dominio usa `provider`, `providerPaymentId`, `providerEventId` como strings opacos. La comparación y recomendación final está en `05-PAYMENT-INTEGRATION.md`.
- **Justificación:** el mercado y las capacidades cambian; el dominio no debe depender de un SDK.
- **Impacto:** backend; database con columnas `provider*`; configuración por env.
- **Riesgo:** adaptador que no soporte recurrencia; se cubre con renovación manual/asistida.

### D-27 — No prorrateo, no reembolsos automáticos en MVP

- **Problema:** operaciones de dinero inversas.
- **Alternativas:** refunds automáticos / solo admin.
- **Resolución:** reembolsos y contracargos son **manuales** y requieren `admin.billing.refund`; se registran como `Payment` de reverso, nunca mutando la fila original. El acceso no se restaura automáticamente por un refund; lo decide el admin.
- **Justificación:** evita abuso y automatizaciones peligrosas; el volumen del MVP no lo justifica.
- **Impacto:** backoffice de plataforma; UI de taller solo muestra estado.
- **Riesgo:** demora de atención; se documenta el SLA.

### D-28 — Datos históricos preservados

- **Problema:** qué pasa con los datos al cancelar/suspender.
- **Alternativas:** borrar / anonimizar / preservar.
- **Resolución:** no se borra ni se oculta el historial del vehículo. Los datos operativos del taller se conservan; la retención post-cancelación es de 90 días (O-12 resuelta). Los registros financieros se conservan por el plazo legal aplicable (10 años [HIPÓTESIS] a confirmar con legal).
- **Justificación:** la promesa central es trazabilidad y portabilidad del historial.
- **Impacto:** database sin cascade; jobs de retención separados; exportación.
- **Riesgo:** obligaciones de protección de datos; se anonimiza lo que corresponda, nunca el historial del vehículo.

---

## 3. Decisiones resueltas por el dueño del producto (O)

El dueño del producto aprobó todas las recomendaciones el **2026-12-12**. La tabla siguiente es la **resolución vigente**: la columna "Resolución aprobada" reemplaza a la antigua recomendación. Los valores numéricos de precio que no estaban definidos siguen sin inventarse: se confirma la política, no un número.

| ID | Decisión | Alternativas | Resolución aprobada | Estado |
|---|---|---|---|---|
| **O-01** | Días de gracia | 5 / 7 / 10 / 15 | **10 días**, configurable, persistido | ✅ Resuelta |
| **O-02** | Qué se permite en suspensión | nada / cerrar episodios y OT abiertos / solo lectura | **Cerrar lo abierto**, bloquear lo nuevo, billing y exportación | ✅ Resuelta |
| **O-03** | Trial | 14 / 30 días; con o sin tarjeta; features | **14 días, sin tarjeta, plan trial con features Profesional, 1 sucursal/5 miembros** | ✅ Resuelta |
| **O-04** | Free tier | no / sí / solo contribución de historial | **No en MVP**; reevaluar post-MVP | ✅ Resuelta |
| **O-05** | ¿Manager (o rol custom) puede leer billing? | solo Owner / Owner + read | **Sí, con `subscription.read`**; pagar solo `manage` | ✅ Resuelta |
| **O-06** | Upgrade/downgrade | inmediato / próximo período / prorrateo | **Próximo período self-service; admin inmediato sin dinero; sin prorrateo** | ✅ Resuelta |
| **O-07** | Downgrade con exceso | bloquear / permitir con aviso / auto-desactivar | **Permitir con aviso, no borrar, bloquear nuevas altas excedidas** | ✅ Resuelta |
| **O-08** | Precio, moneda, IVA y ajuste | ARS fijo / ARS ajustable / USD; IVA incluido o aparte | **ARS ajustable, precio publicado con IVA incluido, aviso 30 días**; valor numérico pendiente de definición comercial | ✅ Resuelta (política) |
| **O-09** | Facturación fiscal MVP | comprobante interno / Factura A-B manual / ARCA | **Comprobante interno + Factura A/B manual**; ARCA post-MVP | ✅ Resuelta |
| **O-10** | Dealership | fuera / mismo tenant / modelo separado | **Fuera del MVP**; vinculada usa taller; standalone enterprise | ✅ Resuelta |
| **O-11** | `maxVehicles` | duro / blando / ilimitado | **Blando con valor inicial `null` (ilimitado) y medidor informativo**; nunca bloquea el alta | ✅ Resuelta |
| **O-12** | Retención post-cancelación | 30 / 90 / 180 días | **90 días** para datos operativos; historial del vehículo permanece; financieros según plazo legal | ✅ Resuelta |
| **O-13** | Add-ons MVP | ninguno / sucursal / miembro / WhatsApp | **Ninguno**; upgrade de plan | ✅ Resuelta |
| **O-14** | Nombres y precios de planes | Esencial/Profesional/Red vs otros | **Esencial/Profesional/Red**; bandas relativas [HIPÓTESIS]; precio final pendiente | ✅ Resuelta (nombres) |
| **O-15** | Self-service | ahora / post-MVP / híbrido | **Híbrido: trial solo, contratación asistida**; checkout self-service post-MVP | ✅ Resuelta |
| **O-16** | Proveedor de pagos | Mercado Pago / transferencia / otro | **Mercado Pago + transferencia manual** para MVP; comparación en 05 | ✅ Resuelta |
| **O-17** | Descuento anual | 0 / 2 meses / otro | **2 meses equivalentes (~17%)** con cláusula de ajuste | ✅ Resuelta |
| **O-18** | Refunds | automático / solo admin | **Solo admin** con `admin.billing.refund` | ✅ Resuelta |
| **O-19** | Fuente de límites | `PlanFeature.limitValue` / columnas `Plan.max*` | **`PlanFeature.limitValue`** (D-17) | ✅ Resuelta |
| **O-20** | IVA y precio percibido | incluido / discriminado | **Incluido en el precio publicado**, discriminado en comprobante | ✅ Resuelta |

---

## 4. Alternativas descartadas (y por qué)

| Alternativa | Por qué se descartó |
|---|---|
| Cobrar al propietario del vehículo | Rompe la red B2B2C y la promesa de portabilidad del historial. |
| Cobrar por CareEpisode o por vehículo | Incentivo perverso: registrar menos historia. |
| Free tier permanente en MVP | Soporte, abuso y canibalización sin validación de pago. |
| Prorrateo automático | Complejidad y disputas; el volumen del MVP no lo justifica. |
| Plan `free` de fallback para `expired` | Regala producto y contradice la decisión comercial. |
| `Payment` mutable (`approved → refunded`) | Borra el hecho financiero original; imposible conciliar. |
| `PaymentOrder` + `PaymentTransaction` en MVP | Dos entidades para el mismo hecho; `Invoice` + `Payment` cubre el caso. Se puede migrar después. |
| `PlanVersion` / `PlanPrice` en MVP | Snapshot por suscripción/período + aviso alcanza; versionado post-MVP. |
| `SubscriptionItem` / add-ons en MVP | Sin add-ons, no hay caso de uso. |
| Billing polimórfico (Workshop + Dealership) | Sin evidencia de demanda; agrega complejidad multi-tenant. |
| RLS en PostgreSQL | Scoping por repositorio y tests de aislamiento alcanzan para el MVP. |
| Cola/outbox completo | Monolito in-process; inbox idempotente + jobs con advisory lock cubren. |
| Estado `cancel_scheduled` persistido | Se deriva de `cancelAtPeriodEnd`; evita transiciones artificiales. |
| `pending_payment` como estado de suscripción | Es estado de `Invoice`/`Payment`; la suscripción no cambia por un checkout. |
| Factura electrónica ARCA en MVP | Proyecto aparte; se cubre con Factura A/B manual. |

---

## 5. Riesgos consolidados

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Webhook fuera de orden o duplicado | Media | Alto | Inbox único + `providerCreatedAt` + transición monotónica + locks. |
| Monto/moneda manipulados | Baja | Alto | Validar contra `Invoice`; nunca activar por webhook sin regla de negocio. |
| Inflación ARS | Alta | Alto | Precio ARS ajustable, aviso 30 días, snapshot por período, revisión trimestral. |
| Morosidad | Media | Medio | Gracia 10 días, dunning, solo lectura, no cortar historial. |
| Abuso de trial | Media | Medio | Un trial por taller/CUIT, límites acotados, extensión manual. |
| Doble suscripción | Baja | Alto | Índice único parcial + transacción. |
| Fuga multi-tenant | Baja | Crítico | Scope `workshopId` en repositorio, guards, tests de aislamiento. |
| Migración con datos existentes | Media | Alto | Conteos, backup, migración aditiva, deduplicación manual, rollback. |
| Cache de entitlements desactualizada | Media | Medio | TTL corto + invalidación explícita por evento. |
| Impersonación con billing | Baja | Alto | Bloquear mutaciones; auditar actor real. |
| Job caído | Media | Medio | Advisory lock + endpoint manual + alertas. |
| Proveedor sin recurrencia | Media | Medio | Renovación manual/asistida y transferencia. |
| PII/fiscal en auditoría | Baja | Medio | Minimizar JSONB, permisos, retención. |

---

## 6. Trazabilidad con el repo

| Elemento actual | Estado | Decisión |
|---|---|---|
| `Plan` | Columnas camelCase en PG, sin currency/versión | Se conserva y extiende; `currency`, `interval`; `max*` deprecadas (D-17). |
| `Subscription` | Sin períodos, pagos ni historial; `workshopId` CASCADE | Se conserva y extiende; FK `RESTRICT` (D-20); período, estado, trial, gracia. |
| `PlanPermission` | Ata plan a permiso de seguridad | Se backfillea a `PlanFeature` y se elimina (D-12). |
| `SubscriptionStatus` | trial, active, suspended, cancelled, expired | Se agrega `past_due` (D-13). |
| `Workshop.taxId/legalName` | Ya existen | Base para comprobante; perfil fiscal completo post-MVP (D-16). |
| `delete-permission.handler.ts` | Consulta `planPermissions` | Se actualiza antes del drop (D-12). |
| `subscription.manage` | Existe en seed, sin asignar | Se asigna a Owner y se agrega `subscription.read` (D-22). |
| Módulo billing | No existe | Se crea `src/modules/billing/` + `common/entitlements/` (02). |
| Webhook existente | Solo Resend (Svix, raw body) | Se reutiliza el patrón para pagos (D-18). |
| Event bus | EventEmitter2 in-process | Solo eventos de dominio post-commit; no para dinero (D-21). |

---

## 7. Qué sigue

1. O-01…O-20 quedaron resueltas el 2026-12-12 (ver §3).
2. Los documentos 01–05 y 08 se alinean a este registro.
3. El roadmap (07) se ajusta a las decisiones resueltas.

**Fin del registro.**
