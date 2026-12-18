# 05 — Integración de pagos y facturación

> **Proyecto:** Autentia · **Estado:** FINAL (documento reconstruido)
> **Autor:** Technical Lead Backend · **Fecha de diseño:** 2026-12-12 · **Reconstrucción:** 2026-12-18
> **Alcance:** comparación de proveedores para el mercado argentino, recomendación MVP, flujos de cobro, webhooks, idempotencia, conciliación, refunds, facturación, PCI/secretos y observabilidad. No incluye implementación ni migraciones.
> **Contrato vinculante:** `06-DECISION-LOG.md`. Diseño de dominio relacionado: `02-DOMAIN-DESIGN.md`.

### Leyenda de verificación

| Etiqueta | Significado |
|---|---|
| **[V]** | Verificado en esta reconstrucción contra documentación oficial o el repositorio, con fuente indicada. |
| **[?]** | Capacidad o dato **a verificar** antes de implementar. No se asume. |
| **[H]** | Hipótesis de trabajo razonable, no verificada. |

Las verificaciones web se hicieron el **2026-12-18**. Las capacidades de los proveedores cambian: cada afirmación `[V]` debe re-chequearse al momento de implementar. Todo lo que no está marcado `[V]` es explícitamente provisional.

---

## 0. Resumen y recomendación

1. **Mercado argentino:** se cobra en ARS, con inflación alta, fuerte cultura de transferencia bancaria, tarjetas y wallets, y exigencia de comprobante fiscal (Factura A/B). El precio publicado lleva IVA incluido [O-08 / O-20].
2. **Recomendación MVP [O-16]:** **Mercado Pago Checkout Pro (checkout hospedado, pago único)** para cobros con tarjeta/dinero en cuenta, más **transferencia manual** conciliada por backoffice. El MVP es asistido [D-04 / O-15]: el checkout self-service puede quedar detrás de feature flag.
3. **Recurrencia futura:** el dominio ya la soporta conceptualmente (`providerSubscriptionId`, `createRecurring?`). Se agrega cuando la elegibilidad y el costo de Mercado Pago preapproval estén verificados. Mientras tanto, renovación por `Invoice` + cobro asistido + gracia/dunning.
4. **No se guardan datos de tarjeta:** checkout hospedado, PCI SAQ-A [D-25].
5. **Un pago aprobado no activa la suscripción:** `ApplyPaymentToSubscription` valida `Invoice`, monto, moneda y período (ver 02 §7).

---

## 1. Contexto del mercado argentino

| Dimensión | Situación | Implicancia de diseño |
|---|---|---|
| Moneda | ARS con inflación alta y ajustes frecuentes de precio [H]. | Precio ajustable con aviso de 30 días [O-08]; importe autoritativo por `Invoice`; revisión trimestral. |
| Medios | Tarjeta, dinero en cuenta (wallets), transferencia bancaria, efectivo en el mostrador [H]. | Hosted checkout + transferencia manual + registro administrativo de efectivo/transferencia. |
| Transferencias | Muy usadas; comprobante y conciliación manual [H]. | `ManualTransferAdapter` + backoffice; no depender de webhook bancario en el MVP. |
| Facturación | Factura A/B; ARCA (ex-AFIP) con CAE [H]. | `Invoice` interna + Factura A/B manual; ARCA post-MVP [O-09]. |
| CUIT | `Workshop.taxId` ya existe en el schema [V]. | Base para comprobante; perfil fiscal completo post-MVP. |
| Adquirencia | Dominada por jugadores locales; disponibilidad global variable [H]. | Verificación por proveedor antes de elegir; el puerto/adaptador permite cambiar. |
| Costos | Comisiones y plazos cambian [H]. | No fijar tasas en código ni en documentos de producto; tablas de configuración. |

---

## 2. Método de comparación

Criterios, en orden:

1. **Imprescindible:** operar como comercio en Argentina y liquidar ARS; checkout hospedado; webhooks verificables; documentación oficial.
2. **Importante:** refunds vía API (mitigable con reverso manual de backoffice, O-18); recurrencia automática; conciliación; costo; soporte local.
3. **Deseable:** QR/terminal presencial; múltiples métodos por cuenta; portal de clientes.

Cada capacidad se clasifica `[V]`, `[?]` o `[H]`. La ausencia de verificación no es una negación: significa que no se pudo confirmar en esta reconstrucción.

---

## 3. Comparación de proveedores

### 3.1 Matriz de capacidades

| Capacidad | Mercado Pago | Stripe | dLocal | Ualá Bis | MODO | Transferencia manual |
|---|---|---|---|---|---|---|
| Disponible para comercio argentino en ARS | [V] docs y cuenta de vendedor en AR | [?] entidad argentina; [H] suele requerir entidad extranjera | [?] | [?] | [?] | [V] por diseño (sin proveedor) |
| Checkout hospedado | [V] Checkout Pro | [H] Checkout | [?] | [?] | [?] | [V] por diseño (instrucciones de pago) |
| Pago único | [V] | [H] | [?] | [?] | [?] | [V] por diseño |
| Recurrencia automática | [V] API de suscripciones/preapproval existe; [V] en AR requiere verificación de datos del vendedor; [H] elegibilidad de nuestra cuenta | [H] Billing | [?] | [?] | [?] | [V] no (manual) |
| Webhooks firmados | [V] con secreto | [H] | [?] | [?] | [?] | [V] no aplica |
| Refunds vía API | [?] | [H] | [?] | [?] | [?] | [V] manual |
| Disputas / contracargos | [?] | [H] | [?] | [?] | [?] | [?] depende del banco |
| Conciliación / liquidación | [V] consulta de pagos aprobados; [H] reportes | [?] | [?] | [?] | [?] | [H] extracto bancario manual |
| Costo vigente | [?] comisiones | [?] | [?] | [?] | [?] | [H] costo bancario |
| Complejidad de integración MVP | [H] media | [?] | [?] | [?] | [?] | [V] baja en backend, alta en operación |
| Alcance PCI | [H] SAQ-A si el checkout es redirect y no hay iframe propio | [H] SAQ-A | [?] | [?] | [?] | [V] sin datos de tarjeta |

`[V]` de Mercado Pago proviene de documentación oficial consultada el 2026-12-18:

- Checkout Pro es una experiencia de pago hospedada, con opción de pagar como invitado y recuperación de pagos rechazados: `https://www.mercadopago.com.co/developers/es/docs/checkout-pro-orders/overview` (la página equivalent del sitio argentino puede variar de path).
- Webhooks y tópicos de suscripción (`subscription_preapproval`, `subscription_authorized_payment`): `https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/resources/notifications/webhooks`
- Suscripciones con plan asociado; en Argentina el vendedor debe tener la verificación de datos personales aprobada: `https://www.mercadopago.com.ar/developers/en/docs/subscriptions/integration-configuration/subscription-associated-plan`
- Suscripciones (preapproval), consulta de pagos autorizados y reintentos de pago rechazado: `https://www.mercadopago.com.ar/developers/es/docs/subscriptions/overview`

### 3.2 Notas por proveedor

**Mercado Pago**

- `[V]` Checkout Pro: checkout hospedado, permite pagar como invitado sin cuenta de Mercado Pago y tiene recuperación de pagos rechazados (fuente oficial).
- `[V]` Suscripciones vía preapproval; webhooks específicos; consulta de `authorized_payments`; Mercado Pago puede reintentar un pago rechazado hasta el vencimiento del cobro.
- `[V]` Los webhooks se validan con un secreto configurado en la cuenta.
- `[?]` Comisiones y plazos de liquidación; disponibilidad exacta de preapproval para nuestra cuenta y en ARS; formato exacto de firma (`ts`, manifiesto, `v1`); API de refunds y disputas; soporte de idempotency key en la creación de preferencias/órdenes.
- `[H]` Es el proveedor con mejor cobertura local y menor fricción para el MVP.

**Stripe**

- `[H]` Checkout, Billing y webhooks son productos maduros, pero la disponibilidad para **comercios argentinos** no está verificada.
- `[?]` ¿Puede una entidad argentina abrir cuenta y liquidar ARS? ¿Requiere entidad en el exterior? ¿Qué pasa con la facturación local?
- Se evalúa solo si Mercado Pago no cumple. No se recomienda en el MVP sin respuesta legal/financiera.

**dLocal**

- `[H]` Procesa pagos locales/transfronterizos en LatAm con métodos locales y perfil enterprise.
- `[?]` Checkout, recurrencia, webhooks, refunds, pricing, disponibilidad para un SaaS chico.
- Atractivo si se necesita multi-país; innecesario para el MVP argentino.

**Ualá Bis**

- `[H]` Adquirente/wallet argentino con foco SMB.
- `[?]` API de checkout online, recurrencia, webhooks, refunds, documentación.
- Candidato a evaluar como alternativa local si Mercado Pago resulta caro o inestable.

**MODO**

- `[H]` Wallet argentino; suele verse en checkout/QR presencial y online.
- `[?]` Integración de comercios, recurrencia, webhooks, refunds. Existe documentación en `docs.modo.com.ar` (consultada como resultado de búsqueda, no verificada en detalle).
- No se asume recurrencia: es probable que no la tenga [`[?]`].

**Transferencia manual**

- `[V]` Es totalmente soportada por el dominio diseñado: `Invoice` abierta + `Payment(provider = manual_transfer)` registrada por admin + `ApplyPaymentToSubscription`.
- `[V]` No requiere datos de tarjeta.
- `[H]` Costo operativo alto (conciliación humana) y riesgo de comprobantes falsos.
- Mitigación: verificar el movimiento en el extracto bancario antes de registrar el pago; `reason` obligatorio; auditoría; notificación al taller.

### 3.3 Veredicto comparativo

| Proveedor | Veredicto | Motivo |
|---|---|---|
| **Mercado Pago** | **Recomendado para MVP** | Única opción local con documentación oficial verificada en esta sesión; hosted checkout; webhooks firmados; recurrencia existente. |
| **Transferencia manual** | **Recomendado para MVP** | Cubre el segmento sin tarjeta y el modelo asistido; el dominio ya lo soporta. |
| Stripe | No para MVP | Disponibilidad local sin verificar; probable dependencia de entidad extranjera. |
| dLocal | Post-MVP / si se expande | Perfil enterprise; capacidades sin verificar. |
| Ualá Bis | Alternativa a evaluar | Sin documentación verificada; potencial SMB local. |
| MODO | Alternativa a evaluar | Fuerte en wallets/QR; recurrencia dudosa. |

---

## 4. Recomendación MVP y recurrencia futura

### 4.1 MVP

**Mercado Pago Checkout Pro (pago único) + transferencia manual**, con:

- `Invoice` interna por período como ancla de cobro y dunning.
- `Payment` inmutable por hecho del proveedor.
- `BillingWebhookEvent` como inbox idempotente.
- Checkout self-service detrás de feature flag (MVP asistido [D-04 / O-15]).
- Backoffice para registrar transferencias y conciliar.

Razones:

1. Es la decisión de producto [O-16].
2. Es el único proveedor local con capacidades verificadas contra documentación oficial en esta reconstrucción.
3. Checkout hospedado mantiene PCI en SAQ-A.
4. La transferencia manual cubre clientes sin tarjeta y permite operar desde el día uno.

### 4.2 Recurrencia futura

Se agrega si y cuando:

- la cuenta de Mercado Pago esté habilitada para preapproval en ARS;
- el costo y la experiencia de reintentos sean aceptables;
- producto quiera cobro automático.

Diseño preparado: `PaymentProviderPort.createRecurring?`, `cancelRecurring?`, `Subscription.providerSubscriptionId`, webhook `subscription_authorized_payment`. El dominio no cambia: un pago autorizado sigue siendo un `Payment` que debe aplicarse contra una `Invoice`.

Mientras no exista recurrencia:

- renovación = `Invoice` nueva + cobro asistido;
- gracia 10 días + dunning + suspensión;
- transferencia manual o link de pago reenviado.

### 4.3 Qué haría cambiar la decisión

- Comisiones o plazos de Mercado Pago inaceptables.
- Falta de refunds API o de soporte de disputas.
- Imposibilidad de obtener preapproval.
- Restricciones de la cuenta o demoras de aprobación.
- Requisito de multi-adquirente o de cobrar en USD.
- dLocal/Ualá Bis/MODO con mejor costo y capacidades verificadas.

En cualquiera de esos casos, el puerto/adaptador permite cambiar de proveedor sin tocar el dominio.

---

## 5. Flujos de cobro

### 5.1 Flujo A — Checkout Mercado Pago (pago único)

```mermaid
sequenceDiagram
    participant O as Owner (UI)
    participant B as Backend billing
    participant MP as Mercado Pago
    participant WH as Webhook billing
    participant DB as PostgreSQL

    O->>B: POST /billing/checkout {planCode, interval} + Idempotency-Key
    B->>B: precio desde Plan (servidor)
    B->>DB: busca/crea Invoice(open) con idempotencyKey
    B->>MP: createCheckout(externalReference = invoice.id)
    MP-->>B: preferenceId + checkoutUrl + expiry
    B->>DB: guarda providerPreferenceId, checkoutUrl, expiresAt
    B-->>O: { invoiceId, checkoutUrl, expiresAt, reused }
    O->>MP: paga en checkout hospedado
    MP->>WH: webhook firmado
    WH->>DB: inbox → Payment → ApplyPaymentToSubscription
    WH-->>MP: 200
    O->>B: GET /billing/checkout-status?invoiceId=...
    B-->>O: { invoiceStatus, paymentStatus, subscription }
    Note over O,B: La UI nunca activa por query params del retorno.
```

Reglas:

- `externalReference` es `invoice.id`.
- La URL de retorno usa `invoiceId` propio, nunca el id de sesión del proveedor.
- Si el webhook demora, la UI muestra “pendiente”; el job de conciliación consulta al proveedor.

### 5.2 Flujo B — Transferencia manual

```mermaid
sequenceDiagram
    participant O as Owner
    participant B as Backend
    participant Bank as Banco / extracto
    participant A as Admin backoffice
    participant DB as PostgreSQL

    O->>B: Consulta instrucciones de pago (alias/CBU + referencia)
    O->>Bank: Transfiere el importe
    O->>A: Envía comprobante (canal de soporte)
    A->>Bank: Verifica el movimiento real
    A->>B: POST /admin/billing/invoices/:id/register-transfer
    B->>DB: Payment(manual_transfer, bankReference) + ApplyPaymentToSubscription
    B-->>O: Notificación de pago registrado
```

Reglas:

- Se verifica el movimiento bancario, no solo el comprobante.
- `providerPaymentId` = referencia bancaria (número de operación); si no existe, hash determinístico de fecha + importe + CBU/alias + comprobante.
- El pago manual es idempotente por esa clave.
- Un admin puede marcar una `Invoice` como `uncollectible` o `void` con motivo.
- No hay webhook bancario en el MVP.

### 5.3 Flujo C — Recurrencia futura (preapproval)

```mermaid
sequenceDiagram
    participant O as Owner
    participant B as Backend
    participant MP as Mercado Pago
    participant WH as Webhook billing

    O->>B: Solicita activar débito automático
    B->>MP: createRecurring(preapproval)
    MP-->>B: init_point / preapprovalId
    B-->>O: URL de autorización
    O->>MP: Autoriza
    MP->>WH: subscription_preapproval (authorized)
    WH->>B: guarda providerSubscriptionId
    MP->>WH: subscription_authorized_payment (cobro)
    WH->>B: Payment + ApplyPaymentToSubscription
```

Reglas:

- La recurrencia **no** exime de validar `Invoice`, monto, moneda y período.
- Un pago rechazado del proveedor no cambia el estado por sí mismo: vence el período → `past_due` → dunning.
- Cancelar la recurrencia no cancela la suscripción: `cancelAtPeriodEnd` sigue su curso.

### 5.4 Claves de idempotencia por adaptador

| Operación | Clave | Persistida en |
|---|---|---|
| Crear checkout | `checkout:{workshopId}:{clientIdempotencyKey}`; reutilizar la `Invoice` abierta del mismo plan/intervalo | `Invoice(workshopId, idempotencyKey)` único |
| Reutilizar checkout | `Invoice` abierta del mismo plan/intervalo no expirada | `Invoice.status = open` |
| Renovación | `renewal:{subscriptionId}:{periodStartISO}` | `Invoice.idempotencyKey` |
| Webhook | Clave canónica derivada por adaptador | `BillingWebhookEvent(provider, providerEventId)` |
| Payment | `providerPaymentId` | `Payment(provider, providerPaymentId)` |
| Aplicar pago | `UPDATE invoices SET status='paid' WHERE id=:id AND status='open'` | `Invoice` |
| Refund | `providerRefundId` o `refund:{paymentId}:{n}` | `Payment(provider, providerPaymentId)` de la fila de reverso |
| Transferencia manual | Referencia bancaria o hash determinístico | `Payment(provider, providerPaymentId)` |
| Suspensión/reactivación admin | `Idempotency-Key` de la mutación | Registro de auditoría + estado esperado |

Si el proveedor soporta un header de idempotencia, se usa además de la clave local. `[?]` Confirmar por proveedor.

---

## 6. Webhooks (resumen operativo)

El detalle completo está en `02-DOMAIN-DESIGN.md` §9. Puntos no negociables:

1. Raw body + firma + timestamp, verificados por adaptador.
2. Inbox único `(provider, providerEventId)`; duplicado → 200.
3. Clave canónica derivada cuando el proveedor no da un id estable.
4. Transición monotónica por `providerCreatedAt`; nunca retroceder un estado terminal.
5. Orden de locks: Subscription → Invoice → Payment.
6. Validar monto y moneda contra la `Invoice` antes de aplicar.
7. 2xx para procesado/ignorado/huérfano/duplicado; 5xx solo por fallo transitorio.
8. El webhook no llama al proveedor.

Webhooks de Mercado Pago: `[V]` existen tópicos `payment`, `subscription_preapproval`, `subscription_authorized_payment` según la documentación consultada. `[?]` Estructura exacta del payload, algoritmo de firma y reglas de reintento.

---

## 7. Conciliación

Proceso diario (job + backoffice):

| Paso | Qué compara | Acción |
|---|---|---|
| 1 | `Invoice` abiertas vencidas ↔ pagos del proveedor por `externalReference` | Registrar pago faltante o mantener abierta |
| 2 | `Payment` huérfanas (`invoiceId IS NULL`) | Correlacionar o reportar |
| 3 | `BillingWebhookEvent` con `outcome IN (failed, orphan)` | Replay desde payload o resolución manual |
| 4 | Transferencias bancarias ↔ `Invoice` | Registrar o devolver |
| 5 | Monto/moneda `Payment` vs `Invoice` | Alerta; nunca ajustar automáticamente |
| 6 | Suscripción terminal con pago aprobado | Alerta; revisar si corresponde nueva suscripción |
| 7 | Totales del día proveedor vs DB | Reporte firmado por el backoffice |

Herramientas de admin: `POST /admin/billing/reconcile`, `GET /admin/billing/invoices`, `GET /admin/billing/payments`, `GET /admin/billing/audit`.

La conciliación **no mueve dinero**: registra, corrige datos derivados o alerta.

---

## 8. Refunds y contracargos

- Solo admin con `admin.billing.refund` [O-18].
- Un refund es una **fila nueva** de `Payment` (`kind=refund`, `parentPaymentId`), nunca una mutación de la original.
- La `Invoice` original queda `paid`; si el negocio quiere reflejar el ajuste, se emite una `Invoice` de ajuste o se documenta en auditoría.
- El acceso **no** se restaura ni se revoca automáticamente: el admin decide.
- Un contracargo (`kind=chargeback`) genera alerta, tarea de evidencia y revisión; puede derivar en suspensión administrativa.
- Idempotencia por `providerRefundId`.
- `[?]` Si Mercado Pago expone API de refunds/parciales/disputas, el adaptador la usa; si no, se registra el reverso manual con evidencia.

---

## 9. Facturación: interna vs A/B manual vs ARCA

| Dimensión | `Invoice` interna | Factura A/B manual | ARCA electrónica |
|---|---|---|---|
| Qué es | Documento interno de período: importe, vencimiento, estado | Comprobante fiscal emitido fuera del sistema | Factura electrónica con CAE |
| Quién la emite | Autentia | Autentia / contador | Autentia integrada a ARCA |
| Numeración | Secuencia interna de PostgreSQL | Talonario / sistema del contador | CAE de ARCA |
| Estado MVP | **Sí** | **Sí** (manual) | **No** [O-09] |
| Uso | Dunning, conciliación, comprobante al taller | Obligación fiscal | Obligación fiscal automatizada |
| Datos | `Workshop.legalName`, `taxId`, `fiscalInvoiceNumber?`, `receiptUrl?` | Datos fiscales del taller | CUIT, punto de venta, CAE |
| IVA | Se discrimina en el comprobante; el precio publicado lo incluye [O-20] | Según condición fiscal | Según condición fiscal |
| Riesgo | No reemplaza la factura legal | Error humano / demora | Proyecto aparte |

Notas:

- La UI dice **“comprobante”**, no “factura legal” [D-16].
- La alícuota de IVA (21% estándar para servicios) `[H]` debe confirmarla el contador; no se hardcodea en el diseño.
- `BillingProfile` completo (condición fiscal, dirección, email de facturación) es post-MVP; en el MVP se usan los datos existentes de `Workshop` y el contador completa lo que falte.
- ARCA se integra cuando producto lo priorice; el modelo deja `fiscalInvoiceNumber` y `receiptUrl` para convivir.

---

## 10. PCI y secretos

### 10.1 PCI

- **Alcance:** SAQ-A. Checkout hospedado; el backend nunca recibe PAN, CVV ni datos completos de tarjeta [D-25].
- **Prohibido:** formularios propios de tarjeta, logs de datos de tarjeta, guardar tokens de tarjeta en la DB, screenshots de checkout.
- **Permitido:** ids opacos del proveedor, marca y últimos 4 dígitos si el proveedor los expone de forma estable.
- La página de retorno no debe mostrar datos de la tarjeta.

### 10.2 Secretos

| Variable (ejemplo) | Uso | Cuándo |
|---|---|---|
| `PAYMENT_PROVIDER` | `mercadopago` / `manual_transfer` / `mock` | Siempre |
| `MP_ACCESS_TOKEN` | API Mercado Pago | Si `PAYMENT_PROVIDER=mercadopago` |
| `MP_WEBHOOK_SECRET` | Verificar firma | Si `PAYMENT_PROVIDER=mercadopago` |
| `MP_PUBLIC_KEY` | Checkout si el frontend lo necesita | Si aplica |
| `PAYMENT_RETURN_URL` | Retorno del checkout | Siempre |
| `MANUAL_TRANSFER_ALIAS` / `MANUAL_TRANSFER_CBU` / `MANUAL_TRANSFER_HOLDER` | Instrucciones | Si transferencia está habilitada |

Reglas:

- Validación con Joi condicional, igual que `MAIL_PROVIDER` [V: `src/config/envs.ts`].
- Nunca en DB, logs, respuestas ni frontend (salvo claves públicas).
- Rotación documentada; el secreto viejo se mantiene durante la ventana de transición si el proveedor lo permite.
- Redacción en Pino/Observe para `authorization`, tokens, `x-signature` y payloads.

---

## 11. Observabilidad

| Métrica | Tipo | Alerta |
|---|---|---|
| `billing.checkout.created` / `reused` | Contador | Caída a cero con tráfico |
| `billing.webhook.received{provider,outcome}` | Contador | `failed`/`orphan` > 0 |
| `billing.webhook.latency` | Histograma | p95 > umbral |
| `billing.webhook.5xx_rate` | Ratio | > 1% |
| `billing.payment.approved` / `rejected` | Contador | Rechazos anómalos |
| `billing.invoice.paid` | Contador | — |
| `billing.apply.conflict{reason}` | Contador | `AMOUNT_MISMATCH`, `SUBSCRIPTION_TERMINAL` > 0 |
| `billing.invoice.overdue` | Gauge | > umbral |
| `billing.subscription.past_due` / `suspended` | Gauge | Crecimiento sostenido |
| `billing.reconcile.diff` | Gauge | > 0 |
| `billing.refund` / `chargeback` | Contador | Chargeback > 0 |
| `billing.provider.error` | Contador | Aumento |

Logs estructurados: `billing.invoiceId`, `billing.paymentId`, `billing.providerEventId`, `billing.outcome`, `billing.status`, `billing.workshopId`, `billing.job`. Nunca payload crudo, email del pagador ni token.

Runbook:

- Replay de webhook desde el inbox.
- Búsqueda de pago por `externalReference` en el proveedor.
- Registro manual de transferencia.
- Suspensión/reactivación administrativa con motivo.
- Rotación de secreto.

---

## 12. Abstracción y configuración

El contrato está en `02-DOMAIN-DESIGN.md` §8. Resumen operativo:

```ts
export interface PaymentProviderPort {
  readonly provider: 'mercadopago' | 'manual_transfer' | 'mock';
  readonly capabilities: {
    hostedCheckout: boolean;
    recurring: boolean;
    refunds: boolean;
    webhooks: boolean;
  };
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

Adaptadores MVP:

- `MercadoPagoAdapter`: checkout hospedado, webhook, consulta de pagos, refund si está disponible.
- `ManualTransferAdapter`: checkout = instrucciones; sin webhook; `refund` manual; el pago se registra desde el backoffice.
- `MockAdapter`: tests y desarrollo.

Selección por `PAYMENT_PROVIDER`; la factory valida credenciales con Joi. La UI consulta `capabilities` a través del backend (por ejemplo, en `GET /billing/subscription` o `GET /billing/plans` como flags), nunca por nombre de proveedor.

---

## 13. Decisiones resueltas

| ID | Resolución [06 §3] | Impacto en esta integración |
|---|---|---|
| **O-08** | ARS ajustable; precio publicado con IVA incluido; aviso 30 días; valor numérico pendiente | `Plan.currency = ARS`; `Invoice` guarda importe del período; repricing con aviso; comprobante discrimina IVA [O-20]. |
| **O-09** | Comprobante interno + Factura A/B manual; ARCA post-MVP | `Invoice` interna con `fiscalInvoiceNumber?` y `receiptUrl?`; la UI no promete factura electrónica. |
| **O-16** | Mercado Pago + transferencia manual para MVP | Adaptadores `mercadopago` y `manual_transfer`; checkout hospedado; conciliación manual. |
| **O-17** | Descuento anual equivalente a 2 meses (~17%) con cláusula de ajuste | `yearlyPrice ≈ monthlyPrice × 10` [H]; el precio final lo define producto. |
| **O-18** | Refunds solo admin con `admin.billing.refund` | Endpoint admin, fila de reverso, sin restauración automática de acceso. |

---

## 14. Checklist de verificación

Antes de implementar, con responsable:

**Producto / negocio**

- [ ] Precios finales por plan y banda (Esencial/Profesional/Red) y valor del descuento anual.
- [ ] Confirmar trial 14 días, plan `trial` y límites 1 sucursal / 5 miembros.
- [ ] Confirmar política de repricing (aviso 30 días) y comunicación al cliente.
- [ ] Confirmar qué se muestra si el checkout self-service está apagado (solicitud/contacto).

**Finanzas / legal**

- [ ] Comisiones y plazos de Mercado Pago vigentes.
- [ ] Alícuota de IVA y tratamiento de Factura A/B con el contador.
- [ ] Datos fiscales mínimos del taller y proceso manual de emisión.
- [ ] Retención de registros financieros (10 años [HIPÓTESIS]) con legal.
- [ ] Términos y condiciones de Autentia para suscripciones y refunds.

**Backend / proveedor**

- [ ] Cuenta de vendedor de Mercado Pago y verificación de datos aprobada.
- [ ] ¿Preapproval disponible para nuestra cuenta, en ARS, con qué requisitos?
- [ ] Formato exacto de firma de webhook (headers, manifiesto, timestamp) y tolerancia.
- [ ] Topics y estructura de payload (`payment`, `subscription_preapproval`, `subscription_authorized_payment`).
- [ ] API de refunds / disputas y sus estados.
- [ ] ¿Soporta idempotency key en creación de preferencias/órdenes?
- [ ] ¿Cómo se consulta un pago por `externalReference`?
- [ ] URLs de retorno y deep links permitidos.
- [ ] Plan de contingencia si Mercado Pago no aprueba la cuenta: transferencia manual primero.

**Seguridad / infraestructura**

- [ ] PCI SAQ-A: checkout hospedado, sin formularios de tarjeta.
- [ ] Secretos en env, rotación y redacción de logs.
- [ ] Rate limit del checkout y tamaño máximo del body del webhook.
- [ ] Alertas y runbook de webhooks/jobs.

**Alternativas (solo si Mercado Pago falla)**

- [ ] Stripe: disponibilidad legal/financiera para Argentina.
- [ ] dLocal: pricing, checkout, recurrencia, webhooks.
- [ ] Ualá Bis: API online, recurrencia, webhooks, refunds.
- [ ] MODO: integración de comercios, recurrencia, checkouts.

---

## 15. Riesgos

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| P-1 | Demora/ rechazo de la cuenta de Mercado Pago | Alto | Transferencia manual como camino primario; iniciar el alta temprano |
| P-2 | Cambio de comisiones o plazos | Medio | Configuración, no hardcode; revisión periódica |
| P-3 | Firma/payload de webhook distinto al documentado | Alto | Adaptador aislado, tests con payloads reales, ambiente de prueba |
| P-4 | Recurrencia no disponible | Medio | Renovación asistida + gracia + dunning |
| P-5 | Comprobante de transferencia falso | Medio | Verificar extracto bancario, auditoría, no confiar en imagen |
| P-6 | Contracargo | Medio | Evidencia, revisión manual, política de suspensión |
| P-7 | Inflación y precios desactualizados | Alto | Aviso 30 días, revisión trimestral, precio por `Invoice` |
| P-8 | Backlog de conciliación | Medio | Job diario, reporte, alertas, responsable definido |
| P-9 | Caída del proveedor | Medio | Reintentos del webhook, conciliación, canal alternativo |
| P-10 | Scope PCI se amplía por formulario propio | Alto | Prohibir captura de tarjeta en frontend/backend |
| P-11 | Fuga de secretos | Alto | Env, rotación, redacción, mínimo privilegio |
| P-12 | Incumplimiento fiscal | Alto | Factura A/B manual con contador; ARCA después |

---

## 16. Fuentes

Consultadas el 2026-12-18:

1. Mercado Pago Developers — Checkout Pro (overview): `https://www.mercadopago.com.co/developers/es/docs/checkout-pro-orders/overview`
2. Mercado Pago Developers — Webhooks / notificaciones: `https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/resources/notifications/webhooks`
3. Mercado Pago Developers — Suscripciones con plan asociado: `https://www.mercadopago.com.ar/developers/en/docs/subscriptions/integration-configuration/subscription-associated-plan`
4. Mercado Pago Developers — Suscripciones (overview): `https://www.mercadopago.com.ar/developers/es/docs/subscriptions/overview`
5. Mercado Pago Developers — Notificaciones de pago Checkout Pro: `https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-preferences/payment-notifications`
6. MODO Developers: `https://docs.modo.com.ar`
7. Repositorio Autentia: `prisma/schema.prisma`, `src/config/envs.ts`, `src/common/utils/raw-body.ts`, `src/common/utils/pino-options.ts`, `src/common/guards`, `src/common/authorization`, `src/modules/administration`.

Los puntos `[?]` deben verificarse contra la documentación vigente del proveedor y, cuando corresponda, contra el contador/legal antes de implementar.

---

**Fin del documento.**
