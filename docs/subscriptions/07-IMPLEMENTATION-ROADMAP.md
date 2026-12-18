# 07 — Roadmap de implementación

> **Proyecto:** Autentia · **Fecha:** 2026-12-12 · **Estado:** decisiones `O-01…O-20` aprobadas; roadmap listo para ejecución por fases
> **Alcance:** planificación. No se implementó nada. Las fases son cortes de valor, no fechas.

---

## 1. Cómo leer este roadmap

- **No hay estimaciones de fecha.** El tamaño es relativo: **S** (días), **M** (1–2 semanas), **L** (2–4 semanas) por fase para un equipo pequeño; el orden importa más que el número.
- Cada fase deja el sistema **desplegable y sin regresiones**: migraciones aditivas, feature flags y rollback.
- Las fases se ordenan por dependencia y por riesgo comercial. Primero se construye la **capacidad de entender y aplicar un plan**; después, la de **cobrar**; al final, la de **automatizar y autoservir**.
- Todo lo que es parámetro operativo se implementa detrás de configuración.
- Los documentos de referencia son `01`–`06` y `08`.

---

## 2. Principios de ejecución

1. **Vertical slices.** Cada fase entrega algo verificable de punta a punta (backend + datos + UI mínima), no capas horizontales a medias.
2. **Migraciones aditivas → backfill → contract.** Nunca un `DROP` funcional en el primer deploy.
3. **Sin big-bang.** Billing convive con el esquema actual; `PlanPermission` sigue existiendo hasta la fase de contract.
4. **Feature flags** para lo que es parámetro operativo o se habilita gradualmente: checkout self-service, trial, suspensión estricta, dunning.
5. **La seguridad es parte de cada fase**, no una fase final: scoping multi-tenant, permisos, auditoría y tests de aislamiento.
6. **Idempotencia desde el primer día** en webhooks y jobs.
7. **Definición de terminado**: código + tests + documento actualizado + observabilidad + criterio de aceptación verificado.

---

## 3. Puerta 0 — Decisiones y contrato

**Estado: cumplida el 2026-12-12.** El dueño del producto aprobó las recomendaciones de `O-01…O-20` (`06-DECISION-LOG.md` §3). Queda trabajo operativo, no de decisión: habilitar la cuenta del proveedor, definir el circuito de Factura A/B y confirmar retención con legal.

**Entregables:**
- [x] Aprobación de `01`–`08`.
- [x] Resolución de `O-01…O-20`.
- [ ] Cuenta de Mercado Pago habilitada (`O-16`).
- [ ] Circuito fiscal del MVP definido operativamente (`O-08`, `O-09`).
- [ ] Retención confirmada con legal (`O-12`).

**Decisiones por fase (todas resueltas):**

| Fase | Decisiones que la condicionaban | Resolución |
|---|---|---|
| F1 | O-19 (fuente de límites), O-14 (planes/nombres) | `PlanFeature.limitValue`; Esencial/Profesional/Red |
| F2 | O-04 (free), O-05 (Manager), O-11 (`maxVehicles`) | Sin free; Manager lee; vehículos blandos/ilimitados |
| F3 | O-01 (gracia), O-02 (suspensión), O-03 (trial) | 10 días; cerrar lo abierto; trial 14 días |
| F4 | O-08 (precio/IVA), O-16 (proveedor), O-17 (anual) | ARS+IVA incluido; Mercado Pago+transferencia; 2 meses |
| F5 | O-01, O-02, O-12 (retención) | 10 días; lectura+cierre; 90 días |
| F6 | O-09 (fiscal), O-15 (self-service), O-13 (add-ons) | Manual/ARCA futuro; post-MVP; sin add-ons |

**Tamaño:** S (trabajo operativo restante).

---

## 4. Fases

```mermaid
flowchart LR
    F0["F0<br/>Decisiones"] --> F1["F1<br/>Datos y catálogo"]
    F1 --> F2["F2<br/>Entitlements + lectura + UX base"]
    F2 --> F3["F3<br/>Suscripciones, trial y admin"]
    F3 --> F4["F4<br/>Cobros y conciliación"]
    F4 --> F5["F5<br/>Renovación, dunning y avisos"]
    F5 --> F6["F6<br/>Self-service y fiscalidad"]
    F2 -.-> F4
```

### F1 — Fundaciones de datos y catálogo comercial

**Objetivo:** persistencia lista, sin lógica de negocio nueva.

**Alcance:**
- Migración aditiva: `features`, `plan_features`, columnas nuevas en `plans`/`subscriptions`, `subscription_events`, `invoices`, `payments`, `billing_webhook_events`, `billing_audit_logs`, `past_due` en el enum (migración separada).
- Backfill de límites desde `Plan.max*` y de `PlanPermission` a `PlanFeature` (mapeo manual).
- Seed: catálogo de features, planes `Esencial/Profesional/Red`, plan oculto `trial`, permisos `subscription.read/manage`, `admin.billing.*`, asignación al rol Owner.
- Índices únicos parciales y CHECKs en migraciones `--create-only`.
- Snapshot de plan/precio y período en suscripciones existentes (si hay datos).
- Script de conteo/validación y rollback documentado.

**Fuera de alcance:** endpoints, guards, UI, cobros.

**Criterios de aceptación:**
- [ ] `prisma migrate deploy` corre en una copia de producción sin pérdida de datos.
- [ ] Conteos antes/después coinciden; no hay suscripciones vigentes duplicadas.
- [ ] `Plan.max*` ya no se lee en código nuevo; `PlanPermission` sigue existiendo.
- [ ] Seed idempotente; el rol Owner tiene `subscription.read` y `subscription.manage`.
- [ ] Rollback probado en entorno limpio.

**Riesgos:** datos manuales en producción; `ALTER TYPE` no transaccional; columnas camelCase.
**Tamaño:** M.
**Depende de:** F0 (cumplida), O-14, O-19.

---

### F2 — Entitlements, lectura y experiencia base

**Objetivo:** que el sistema **sepa** qué plan tiene un taller y que la UI lo muestre, sin cobrar todavía.

**Alcance:**
- `common/entitlements`: resolver features/límites, caché con TTL + invalidación, guards `SubscriptionAccessGuard` y `EntitlementsGuard`, decorador `@RequiresFeature`, `@AllowsDuringSuspension`, `QuotaService`.
- Códigos de error `D-24` en el filtro existente.
- Endpoints de taller: `GET /billing/access-status`, `GET /billing/subscription`, `GET /billing/plans`, `GET /billing/invoices`, `GET /billing/invoices/:id`.
- Frontend: sección Configuración → Suscripción, resumen, comparador, banners (`attention`), paywalls de feature y límite, matriz por capacidad.
- Tests de aislamiento multi-tenant y de orden RBAC → estado → feature → cuota.

**Fuera de alcance:** mutaciones, checkout, jobs.

**Criterios de aceptación:**
- [ ] Un taller con plan A ve exactamente sus features y límites; uno con plan B ve los suyos.
- [ ] `402`, `409`, `403 PERMISSION_DENIED` y `403 SUBSCRIPTION_ACCESS_BLOCKED` se distinguen y tienen UI distinta.
- [ ] Un usuario sin `subscription.read` no ve precios; sí ve el banner bloqueante vía `access-status`.
- [ ] La caché se invalida al cambiar el plan o las features (test).
- [ ] El taller A no puede leer datos de B (test).
- [ ] El dominio operativo no importa billing (test de arquitectura/lint).

**Riesgos:** doble fuente de límites; orden de guards; cache stale.
**Tamaño:** L.
**Depende de:** F1, O-04, O-05, O-11.

---

### F3 — Suscripciones, trial y administración de plataforma

**Objetivo:** poder crear, cambiar, suspender y auditar una suscripción manualmente.

**Alcance:**
- Casos de uso de suscripción: alta, cambio de plan in-place, cancelación programada, reactivación, suspensión/reapertura admin, extensión de período/trial.
- Máquina de estados completa con `SubscriptionEvent` en cada transición.
- Trial: plan oculto, `trialEndsAt`, expiración, conversión.
- `BillingAuditLog` y motivo obligatorio en acciones admin.
- Endpoints PLATFORM: planes/features CRUD, suscripciones, acciones manuales, auditoría.
- Frontend PLATFORM: listado, detalle, edición de plan, acciones con confirmación y diff.

**Fuera de alcance:** cobros reales, webhooks, dunning automático.

**Criterios de aceptación:**
- [ ] No puede existir más de una suscripción vigente por taller (test de concurrencia).
- [ ] Cada transición deja un `SubscriptionEvent` con actor y motivo.
- [ ] Un trial vencido pasa a `expired` y no cae a un plan free.
- [ ] Un admin no puede dejar la suscripción en un estado inconsistente (validaciones).
- [ ] El cambio de plan es in-place y no duplica la fila.
- [ ] La UI de plataforma muestra el diff antes/después y exige motivo.

**Riesgos:** transiciones manuales sin reglas; abuso de acciones admin; datos históricos.
**Tamaño:** L.
**Depende de:** F2, O-01, O-02, O-03.

---

### F4 — Cobros, webhooks y conciliación

**Objetivo:** cobrar de verdad, con integridad financiera.

**Alcance:**
- `Invoice` (período, monto, vencimiento, estado, número interno), `Payment` inmutable, `BillingWebhookEvent`.
- Puerto `PaymentProvider` + `MercadoPagoAdapter` + `ManualTransferAdapter`.
- `POST /billing/checkout` (flag), `GET /billing/checkout-status`, link de pago y transferencia.
- Webhook `POST /webhooks/payments/:provider`: firma, raw body, inbox, orden, validación de monto/moneda, transición monotónica.
- `ApplyPaymentToSubscription` transaccional (pago ≠ activación automática).
- Conciliación manual y job de diferencias; bandeja de huérfanos.
- Refunds/chargebacks como `Payment` de reverso con `admin.billing.refund`.
- Comprobante interno (`receiptUrl`/PDF o envío por email) y datos fiscales mínimos.
- Frontend: retorno de checkout verificado, historial de pagos, estado pendiente.

**Criterios de aceptación:**
- [ ] Pago aprobado + webhook válido activa una sola vez (test de duplicado).
- [ ] Webhook viejo no retrocede período ni estado (test).
- [ ] Monto/moneda distintos a la factura no activan (test).
- [ ] Firma inválida se rechaza y no se procesa.
- [ ] `Payment` no se muta; un refund crea otra fila.
- [ ] Conciliación detecta pago huérfano, factura sin pago y diferencia de monto.
- [ ] El retorno del navegador no activa nada por sí solo.
- [ ] No se guardan datos de tarjeta.

**Riesgos:** capacidades reales del proveedor; firma/raw body; eventos fuera de orden; sandbox vs producción; numeración de Invoice.
**Tamaño:** L.
**Depende de:** F3, O-08, O-16, O-17.

---

### F5 — Renovación, dunning, notificaciones y métricas

**Objetivo:** que el ciclo se sostenga solo y que la morosidad no destruya la relación.

**Alcance:**
- Jobs: `renewal`, `trial-expiry`, `dunning`, `cancel-at-period-end`, `reconcile`, `retention` (según O-12), con advisory lock y ejecución manual.
- Gracia persistida, transición `past_due → suspended`, avisos y modo lectura.
- Emails/in-app: renovación próxima, pago rechazado, gracia por vencer, suspensión, cancelación, reactivación.
- Métricas y alertas (MRR, estados, webhooks, conciliación, jobs).
- Runbook operativo.

**Criterios de aceptación:**
- [ ] Un período vencido genera la factura siguiente una sola vez.
- [ ] La gracia vence y suspende exactamente en `graceEndsAt`; el guard evalúa la fecha, no solo el status.
- [ ] El aviso se envía una vez por evento y no duplica.
- [ ] Un pago durante la gracia reactiva sin perder el período nuevo.
- [ ] La cancelación programada se ejecuta al vencer.
- [ ] Los jobs son idempotentes y no corren dos veces con advisory lock.
- [ ] El tablero de métricas permite responder cuántos talleres están en cada estado.

**Riesgos:** jobs caídos; envío duplicado; zona horaria; reintentos del proveedor.
**Tamaño:** M–L.
**Depende de:** F4, O-01, O-02, O-12.

---

### F6 — Self-service y fiscalidad (post-MVP)

**Objetivo:** reducir la operación asistida y formalizar la facturación.

**Alcance:**
- Checkout self-service completo, cambio/cancelación/reactivación sin backoffice, portal de medios de pago.
- Prorrateo (si se decide), add-ons, `SubscriptionItem`.
- Facturación fiscal ARCA (integración), `BillingProfile` completo, notas de crédito.
- Billing de Dealership si hay demanda.
- Plan versioning/grandfathering avanzado.

**Criterios de aceptación:** se definen al abrir la fase, a partir de `O-09`, `O-13`, `O-15` y del aprendizaje del MVP.

**Tamaño:** L por bloque.
**Depende de:** F5 y decisiones de producto.

---

## 5. Workstreams transversales

| Workstream | Se ejecuta en | Entregable |
|---|---|---|
| **Migración de datos** | F1 | Scripts de conteo, backfill, rollback |
| **Seguridad multi-tenant** | F2–F5 | Tests de aislamiento, scoping, auditoría |
| **Idempotencia y reconciliación** | F4–F5 | Inbox, locks, jobs, bandeja |
| **Observabilidad** | F2–F5 | Logs, métricas, alertas, runbook |
| **Frontend taller** | F2–F5 | Resumen, planes, estados, paywalls, retorno |
| **Frontend plataforma** | F3–F5 | CRUD, suscripciones, pagos, auditoría |
| **Documentación** | Todas | ADR de billing, runbook, contratos API |
| **Seed y permisos** | F1–F3 | Catálogo, roles, permisos asignados |

---

## 6. Priorización

| Prioridad | Qué | Por qué |
|---|---|---|
| **P0** | F1, F2, F3 | Sin saber el plan del taller y poder administrarlo no hay producto comercial |
| **P0** | F4 (checkout + webhook + conciliación) | Sin cobro no hay ingreso |
| **P1** | F5 | Sin dunning, la morosidad y el soporte manual crecen |
| **P2** | F6 | Optimización y formalización; no bloquea al primer cliente |
| **P1** | Factura fiscal manual | Requisito legal del cliente; puede ser proceso externo al inicio |
| **P2** | ARCA electrónico | Proyecto aparte |

**Corte mínimo para el primer cliente pago:** F0 + F1 + F2 + F3 + F4 con checkout o transferencia manual, comprobante interno y Factura A/B manual. F5 puede operarse manualmente al principio, pero no debe demorarse más de un ciclo de cobro.

---

## 7. Dependencias críticas

```mermaid
flowchart TB
    D1["O-19 límites"] --> F1
    D2["O-14 planes"] --> F1
    D3["O-04 free / O-05 read / O-11 vehicles"] --> F2
    D4["O-01 gracia / O-02 suspensión / O-03 trial"] --> F3
    D5["O-08 precio / O-16 proveedor / O-17 anual"] --> F4
    D6["O-12 retención"] --> F5
    D7["O-09 fiscal / O-15 self-service"] --> F6
```

Las decisiones ya están resueltas; el diagrama queda como trazabilidad de por qué cada fase puede ejecutarse sin bloqueo de producto.

---

## 8. Riesgos del roadmap

| Riesgo | Fase | Impacto | Mitigación |
|---|---|---|---|
| Migración sobre datos reales | F1 | Alto | Copia de producción, conteos, aditiva, rollback |
| Doble fuente de límites | F1–F2 | Medio | Deprecar `Plan.max*` al desplegar |
| Cache de entitlements | F2 | Medio | TTL + invalidación explícita |
| Proveedor sin recurrencia | F4 | Medio | Transferencia manual + renovación asistida |
| Webhook mal firmado o desordenado | F4 | Alto | Inbox, firma, monotonicidad, tests |
| Jobs caídos | F5 | Medio | Advisory lock, endpoint manual, alertas |
| Churn por paywall agresivo | F2–F5 | Medio | Paywall suave, lectura preservada |
| Sobrecarga de alcance self-service | F6 | Medio | Postergar; MVP asistido |
| Parámetros operativos pendientes | Todas | Medio | Puerta 0 cumplida; defaults por config |

---

## 9. Definición de terminado (por fase)

- [ ] Criterios de aceptación verificados con tests automatizados.
- [ ] Migración probada en copia de producción y rollback documentado.
- [ ] Contrato de API documentado y consumido por el frontend.
- [ ] Permisos y aislamiento multi-tenant testeados.
- [ ] Observabilidad: logs, métricas y alertas mínimas.
- [ ] Seed actualizado e idempotente.
- [ ] Documentación (`docs/subscriptions/`) actualizada con lo que cambió.
- [ ] Feature flag y plan de rollout/rollback.
- [ ] Sin regresiones en los módulos existentes.

---

## 10. Próximos pasos sugeridos

1. **Dueño del producto:** las decisiones `O-01…O-20` ya están resueltas. Falta lo operativo: habilitar Mercado Pago, definir el circuito de Factura A/B y confirmar retención con legal.
2. **Equipo:** convertir F1 en una migración aditiva revisada por Database y TL Backend.
3. **PM:** cerrar el catálogo de features y las bandas de precio de los tres planes.
4. **TL Backend + Database:** validar el contrato de `Invoice`/`Payment`/`BillingWebhookEvent` y la secuencia de webhooks.
5. **TL Frontend:** recortar la UI del MVP a `F2`/`F3` y dejar checkout detrás de flag.
6. **Seguridad/Legal:** confirmar retención, datos fiscales y contrato de suscripción.

---

**Fin del roadmap.**
