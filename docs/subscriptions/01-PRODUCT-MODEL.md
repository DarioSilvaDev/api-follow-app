# 01 — Modelo de producto: planes, suscripciones y monetización

> **Proyecto:** Autentia (Historia Clínica Digital Vehicular)
> **Autor:** Product Manager
> **Fecha:** 2026-12-18
> **Estado:** Documento final consolidado (recreado). Las decisiones del dueño del producto O-01…O-20 fueron aprobadas el 2026-12-12.
> **Fuente de verdad:** `06-DECISION-LOG.md`. Este documento no reabre las decisiones ya resueltas.
> **Alcance:** definición comercial y funcional. No incluye implementación, schema, migraciones, endpoints ni UI.
> **Reemplaza:** `01-product-model.draft.md` (borrador sobreviviente).

**Documentos de referencia:** `06-DECISION-LOG.md` (contrato vinculante), ADR-002 (Active Context), ADR-003 (Authorization & Permission Engine), ADR-004 (Navigation & Workspace), `docs/ROADMAP/0-vision del producto.md`, `docs/PM/001--pm.md` y `prisma/schema.prisma`.

**Convenciones**

- **[HIPÓTESIS]**: valor de trabajo para comparar; no es un precio ni un límite definitivo.
- **DECISIÓN DE PRODUCTO PENDIENTE**: regla no definida; requiere al dueño del producto.
- **Feature / entitlement**: capacidad del producto habilitada por un plan. No es un permiso de seguridad.
- **D-xx / O-xx**: decisiones del registro `06-DECISION-LOG.md`.

---

## 0. Resumen ejecutivo

| # | Decisión vigente |
|---|---|
| 1 | **Se monetiza al taller (`Workshop`)**, no al propietario ni al vehículo. El workspace PERSONAL es gratuito en el MVP. |
| 2 | La suscripción es **del tenant**, no de la persona ni de la sucursal: un `Workshop` tiene una sola suscripción corriente. |
| 3 | Hay **tres planes** (`Esencial`, `Profesional`, `Red`) más un **plan `trial` oculto y no vendible**; **no hay free tier** en el MVP. `Enterprise` queda fuera de catálogo. |
| 4 | El **trial dura 14 días**, sin tarjeta, con features de Profesional y límites de **1 sucursal / 5 miembros**; uno por taller/CUIT, extensión manual una vez. |
| 5 | La métrica de valor es la **operación del taller** (sucursales y miembros). **No se cobra por vehículo ni por CareEpisode.** |
| 6 | **Sucursales y miembros son límites duros**; **vehículos es blando/ilimitado** (`null` + medidor informativo); las atenciones **no tienen límite comercial**. |
| 7 | Tras un pago fallido hay **10 días de gracia** persistidos. Luego: **suspensión con lectura, exportación, billing y cierre de lo abierto**; nunca se borra ni se oculta el historial del vehículo. |
| 8 | **MVP asistido con trial self-service**: la contratación, el cobro y los cambios se gestionan por backoffice. Checkout self-service: post-MVP. **Sin prorrateo.** |
| 9 | Precio en **ARS ajustable**, publicado **con IVA incluido**, aviso de **30 días**. Anual opcional: **2 meses equivalentes (~17 %)** con cláusula de ajuste. |
| 10 | **Dealership fuera del billing del MVP**: la vinculada 1:1 a un taller usa su suscripción; la standalone se atiende como enterprise. |

---

## 1. Objetivo de monetización

### 1.1 Objetivo

Construir un modelo de ingresos recurrente, predecible y sostenible que:

- Financie la plataforma de historial vehicular y su operación.
- Capture valor del actor con operación diaria y disposición a pagar en el MVP: **el taller**.
- No ponga en riesgo la misión del producto: que el historial del vehículo sea **confiable, permanente y portable**.
- Soporte la estrategia **B2B2C progresiva**: los talleres generan CareEpisodes y los propietarios acceden a la historia de sus vehículos.

### 1.2 Qué se monetiza (y qué no)

| Tenant / espacio | ¿Se monetiza en el MVP? | Modelo |
|---|---|---|
| **WORKSHOP** (taller) | **Sí** | Suscripción a plan Esencial / Profesional / Red; trial oculto |
| **PERSONAL** (propietario) | No | Gratuito en el MVP. Un premium personal (informe verificado, alertas, tasación) es post-MVP |
| **DEALERSHIP** (concesionaria) | No | Vinculada a taller: usa la suscripción del taller. Standalone: acuerdo enterprise fuera del sistema |
| **PLATFORM** (plataforma) | No aplica | Espacio interno de administración del SaaS; no es un plan comercial |

### 1.3 Criterios de éxito del modelo

- **Predecible:** el taller puede anticipar cuánto paga y por qué.
- **Alineado a la misión:** ninguna regla comercial desincentiva registrar historia.
- **Protegido:** la deuda del taller no destruye, oculta ni mutila el historial del vehículo.
- **Configurable:** features, límites y precios se administran como datos de plataforma, sin tocar código (O-19).
- **Simple de vender:** tres planes, sin add-ons ni metering en el MVP.

---

## 2. Público y segmentación

### 2.1 Segmentos

| Segmento | Perfil típico | Dolores principales | Disposición a pagar | Plan objetivo |
|---|---|---|---|---|
| **Taller unipersonal** | 1 sucursal, 1–3 personas; el dueño también atiende. Lubricentro, electricista, chapa y pintura, mecánica general. | Digitalización, orden, historial del cliente, WhatsApp, presupuestos rápidos | Media-baja; sensible al precio | **Esencial** |
| **Taller mediano / multi-sucursal** | 2–5 sucursales, 5–20 personas; recepción y administración separadas. | Coordinación entre sucursales, roles, reportes, seguimiento, visibilidad | Media-alta | **Profesional** |
| **Red de talleres** | 6+ sucursales, administración central, marca compartida. | Consolidación, estandarización, integraciones, control | Alta | **Red** / Enterprise |
| **Concesionaria** | Organización distinta, vinculada o no a un taller. | Inventario, transferencias, garantías, postventa | Alta, pero ciclo enterprise | **Fuera del MVP** |

### 2.2 Cliente que buscamos en cada nivel

- **Esencial:** el taller que hoy no tiene sistema o usa planillas/WhatsApp. Buscamos que adopte el hábito de registrar la atención. Es el segmento de volumen y de generación de historial.
- **Profesional:** el taller que ya tiene operación y necesita coordinar sucursales y equipo. Es el segmento de mayor margen y menor churn esperado.
- **Red:** la organización que necesita consolidar. Venta consultiva, contrato anual, onboarding asistido.
- **Concesionaria:** no es cliente inicial de self-service. Se atiende como enterprise o queda cubierta por un taller vinculado.

### 2.3 Quién no es cliente inicial

- El propietario particular que solo quiere consultar su historial: **es usuario, no pagador**.
- El taller sin ningún grado de digitalización y sin voluntad de cambiar su operación.
- El concesionario que busca un ERP de concesión completo: Autentia no es eso.
- Organizaciones que solo quieren importar datos masivos sin operar en la plataforma: requieren evaluación enterprise aparte.

---

## 3. Propuesta de valor por actor

| Actor | Qué recibe | ¿Paga en el MVP? |
|---|---|---|
| **Taller (WORKSHOP)** | Herramientas operativas (turnos, presupuestos, órdenes de trabajo, clientes), historial vehicular, multi-sucursal según plan, visibilidad, reportes, QR de historial y API según plan | **Sí** |
| **Propietario (PERSONAL)** | Acceso a la historia de sus vehículos, documentos, transferencias y accesos compartidos | No |
| **Concesionaria (DEALERSHIP)** | Gestión de vehículos, transferencias, historial y garantías | No en MVP: enterprise o cubierta por taller vinculado |
| **Plataforma (PLATFORM)** | Administración del SaaS: catálogo de planes, suscripciones, pagos y auditoría | No aplica |

**Regla de valor:** el vehículo es el centro del producto. El taller contribuye al historial, **no es dueño del vehículo ni de su historia**. Un plan más alto da más capacidad operativa al taller; nunca cambia la propiedad del historial ni la confianza del actor que lo emitió.

---

## 4. Principios

| Código | Principio | Consecuencia |
|---|---|---|
| **P-COM-01** | **El vehículo no se monetiza en el MVP.** | No se cobra al propietario por ver la historia que un taller generó. Premium personal: post-MVP. |
| **P-COM-02** | **El Plan habilita features; el Rol habilita permisos.** | Un mecánico sin permiso no cierra una OT aunque el plan incluya `work_orders`; un Owner con permiso no usa `api_access` si el plan no lo incluye. |
| **P-COM-03** | **La deuda del taller no destruye ni oculta el historial.** | La suspensión afecta herramientas operativas y la generación de nuevo historial; lo ya registrado permanece en el vehículo. |
| **P-COM-04** | **No se cobra por evento clínico ni por vehículo.** | Cobrar por CareEpisode incentiva registrar menos historia; cobrar por vehículo castiga al taller por un activo del cliente. |
| **P-COM-05** | **Precio simple y predecible.** | Tres planes, sin add-ons ni metering en el MVP. |
| **P-COM-06** | **La suscripción es del tenant, no de la persona.** | Un usuario puede ser Owner de un taller, mecánico de otro y propietario en PERSONAL. El plan se evalúa en el contexto activo (WORKSHOP). |
| **P-COM-07** | **Estado comercial ≠ estado operativo del taller.** | Una suspensión por impago no cambia `Workshop.isActive` ni borra el taller; solo restringe operación. |
| **P-COM-08** | **Trial ≠ free tier.** | El trial es un período acotado con plan oculto; no hay plan gratuito permanente. |
| **P-COM-09** | **El dominio no decide por plan.** | Features y cuotas se resuelven en la capa de aplicación/guards, antes del dominio (ADR-003, visión 1.8). |
| **P-COM-10** | **Configurabilidad comercial.** | Límites, features y precios son datos administrables por PLATFORM, no código (O-19). |

---

## 5. Estructura de planes y features

### 5.1 Conceptos y reglas de composición

- **Plan:** producto comercial con precio, periodicidad, features y límites. No es un permiso ni un rol.
- **Feature / Entitlement:** capacidad del producto habilitada por un plan (`work_orders`, `api_access`). No es un permiso de seguridad.
- **PlanFeature:** relación plan ↔ feature, con `limitValue` opcional. Es la **única fuente de límites** (O-19).
- **Subscription:** contrato comercial de un `Workshop` con Autentia: plan, estado, período y precio acordado. No es el pago ni la factura.
- **`core_history`:** capacidad base **no gateable**. El historial del vehículo nunca se bloquea por plan; la lectura y exportación del historial se mantienen incluso sin suscripción operativa.

**Invariantes**

1. Una sola suscripción vigente por taller (índice único parcial; incluye `suspended`). Upgrade/downgrade es in-place: nunca una segunda fila.
2. Los estados terminales (`cancelled`, `expired`) no se reactivan: volver implica una **nueva fila** de suscripción.
3. Toda feature citada por un plan existe en el catálogo.
4. `multi_branch` **no es una feature**: se deriva de `limit.branches > 1`.
5. `inventory` y `ai_diagnostics` **no** se incluyen en ningún plan del MVP.

### 5.2 Catálogo de features

El catálogo siguiente es la propuesta de trabajo **[HIPÓTESIS]**; lo vinculante es la separación Feature ≠ Permission y que `core_history` no se gatea.

| Código | Feature | Qué habilita | Módulo actual / previsto | ¿MVP? |
|---|---|---|---|---|
| `core_history` | Historial y atenciones | Crear/editar/cerrar CareEpisodes y ver el timeline del vehículo. **No gateable.** | `care-episodes`, `vehicles` | Sí, siempre |
| `vehicle_registry` | Vehículos | Alta, búsqueda, ficha, fotos, documentos | `vehicles` | Sí |
| `customers` | Clientes | Clientes y contactos del taller | `maintenance` / `workshops` | Sí |
| `appointments` | Turnos | Agenda y turnos | `maintenance` | Sí |
| `estimates` | Presupuestos | Presupuestos y aprobación | `maintenance` | Sí |
| `work_orders` | Órdenes de trabajo | OT, estados y cierre | `maintenance` | Sí |
| `workshop_profile` | Perfil del taller | Datos públicos, logo, sucursales | `workshops` | Sí |
| `team_roles` | Equipo y roles | Miembros, roles y permisos | `workshops` | Sí |
| `dashboard_basic` | Dashboard operativo | Indicadores básicos del taller | `dashboard` | Sí |
| `qr_history` | QR de historial | QR para que el propietario abra la historia del vehículo | `vehicles`, `vehicle-claims` | Sí |
| `custom_roles` | Roles personalizados | Crear roles propios además de los del sistema | `workshops` | Sí (Profesional+) |
| `reports_advanced` | Reportes y exportación | Reportes históricos y exportación | `dashboard` | Sí (Profesional+) |
| `api_access` | API e integraciones | API, webhooks e integraciones | Futuro | Sí (Red) |
| `audit_export` | Auditoría y exportación | Log de auditoría y exportación completa | `workshops` | Sí (Red) |
| `public_profile` | Portal público | Página pública del taller | Futuro | Post-MVP |
| `online_booking` | Reserva online | Turnos desde el portal público | Futuro | Post-MVP |
| `whatsapp_notifications` | WhatsApp | Recordatorios y avisos por WhatsApp | `email-delivery` / Notifications | Post-MVP |
| `inventory` | Inventario | Repuestos y stock | Futuro | **No** |
| `ai_diagnostics` | IA de diagnóstico | Asistencia diagnóstica | Futuro | **No** |

**Reglas**

- Las features **no sustituyen permisos**: ambas condiciones deben cumplirse (plan + permiso del rol).
- Las features post-MVP no se muestran en el comparador hasta estar disponibles; no se prometen en la venta.
- Cuando `public_profile`, `online_booking` o `whatsapp_notifications` se lancen, su asignación a planes será una decisión comercial.

### 5.3 Matriz de planes

Contenido **[HIPÓTESIS]** sujeto a definición comercial. Lo vinculante: nombres aprobados (O-14), trial con features de Profesional y límites 1/5 (O-03), y `limit.vehicles = null` (O-11).

| Plan | Posicionamiento | `limit.branches` | `limit.members` (incluye owner) | Features incluidas | Índice de precio |
|---|---|---|---|---|---|
| **Esencial** | Taller unipersonal que digitaliza su operación y registra historial | 1 | 3 | `vehicle_registry`, `customers`, `appointments`, `estimates`, `work_orders`, `workshop_profile`, `team_roles`, `dashboard_basic`, `qr_history` | 1x |
| **Profesional** | Taller mediano o multi-sucursal que coordina equipo y crece | 3 | 10 | Todo Esencial + `custom_roles`, `reports_advanced` | ≈ 3x |
| **Red** | Red de talleres o gran operación con consolidación | 10 | 30 | Todo Profesional + `api_access`, `audit_export` | ≈ 8x |
| **Trial** (oculto, no vendible) | Período de prueba del taller | **1** | **5** | **Features de Profesional** | Sin precio; 14 días |
| **Enterprise** (fuera de catálogo) | Concesionarias, redes grandes, contratos especiales | A convenir | A convenir | A convenir | Venta consultiva |

**Notas**

- `limit.vehicles = null` (ilimitado) en todos los planes, con medidor informativo. Si se configura un valor, es blando: avisa, nunca bloquea el alta de un vehículo (O-11).
- El **trial** no aparece en el comparador ni se puede contratar. Tiene features de Profesional, pero sus límites propios (1/5) prevalecen sobre los de Profesional.
- **Enterprise** no se lista en el catálogo público: se negocia fuera del sistema.
- Los add-ons no existen en el MVP (O-13): el camino de expansión es el **upgrade de plan**.

### 5.4 Límites y cuotas

| Dimensión | Tipo | Comportamiento | Señal / upsell |
|---|---|---|---|
| **Sucursales** (`limit.branches`) | **Duro** | No se puede crear una sucursal nueva; las existentes siguen operando | 409 `PLAN_LIMIT_REACHED`; upgrade |
| **Miembros** (`limit.members`) | **Duro** | No se puede invitar/aceptar un miembro nuevo; los existentes siguen | 409 `PLAN_LIMIT_REACHED`; upgrade |
| **Vehículos** (`limit.vehicles`) | **Blando / ilimitado** | `null` = ilimitado con medidor; si hay valor, avisa al 80 %/100 % y **nunca** bloquea el alta | Aviso + upgrade |
| **Atenciones / CareEpisodes** | **Sin límite comercial** | No se limita | No aplica |
| **Almacenamiento** (fotos/documentos) | Blando / fair use | Aviso y límite técnico razonable; no se borran datos | Paquete o upgrade post-MVP |
| **Mensajería WhatsApp** | Fair use | Paquete o upgrade post-MVP | Add-on post-MVP |
| **Llamadas API** | Límite técnico | Rate limit por seguridad, no comercial | No aplica |

**Reglas de límites**

- **Fuente única:** `PlanFeature.limitValue` (`null` = ilimitado), administrable por PLATFORM (O-19). La API expone códigos estables: `limit.branches`, `limit.members`, `limit.vehicles`.
- **Downgrade con exceso (O-07):** se permite con aviso; **no se borra nada**. El excedente queda inactivo o a regularizar por el Owner y no se pueden crear recursos nuevos por encima del nuevo tope.
- **Upgrade:** aplica in-place; nunca crea una segunda suscripción. En el MVP asistido el admin puede aplicarlo de inmediato sin movimiento de dinero (auditado) o programarlo para el próximo período.
- **Trial:** 1 sucursal y 5 miembros; al convertir a un plan pago rigen los límites del plan.

### 5.5 Add-ons

**Ninguno en el MVP (O-13).** El upsell es el upgrade de plan, no una tienda de complementos.

Candidatos post-MVP: sucursal adicional, paquete de mensajes WhatsApp, integraciones. No se diseñan ahora.

### 5.6 Espacios no monetizados

- **PERSONAL:** gratuito en el MVP. Features base: mis vehículos, historial, documentos, accesos compartidos y transferencias. Un premium personal es post-MVP.
- **PLATFORM:** no es un plan comercial; es el espacio interno de administración (`administration`), con permisos de plataforma. No se mezcla con los planes de taller.
- **DEALERSHIP:** ver sección 8.

### 5.7 Precio, moneda, impuestos y anual

| Tema | Regla vigente | Fuente |
|---|---|---|
| Moneda | **ARS** como moneda publicada, ajustable | O-08, O-20 |
| IVA | **Incluido en el precio publicado**; discriminado en el comprobante | O-20 |
| Ajuste | **Aviso de 30 días**; precio vigente en la renovación | O-08 |
| Anual | Opcional: **2 meses equivalentes (~17 %)** de descuento con cláusula de ajuste | O-17 |
| Precio numérico | **No definido.** Bandas [HIPÓTESIS] solo para comparar | O-08, O-14 |

**Bandas de referencia [HIPÓTESIS]:** no son precios publicados ni comprometidos.

| Plan | Índice | Banda de referencia [HIPÓTESIS] |
|---|---|---|
| Esencial | 1x | USD 15–25/mes equivalente |
| Profesional | ≈ 3x | USD 45–70/mes equivalente |
| Red | ≈ 8x | USD 120–200/mes equivalente |
| Enterprise | A convenir | Contrato |

> La banda en USD es **solo una referencia comparativa**; el precio se publica en ARS. El valor final y la estructura exacta de bandas son una **DECISIÓN DE PRODUCTO PENDIENTE**.

**Anual:** el descuento aprobado equivale a pagar 10 meses por 12 **[HIPÓTESIS aritmética de la política aprobada]**. El precio anual no es un precio congelado a perpetuidad: la cláusula de ajuste se acepta al contratar y se aplica al renovar. El contrato y el comprobante deben reflejar el mecanismo.

---

## 6. Modalidades de contratación

### 6.1 Sujeto contractual, quién paga y quién lee

| Capacidad | Permiso | Qué incluye |
|---|---|---|
| Lectura de billing | `subscription.read` | Resumen, plan, uso, precios, historial de pagos y comprobantes |
| Gestión de billing | `subscription.manage` | Checkout, cambio de plan, cancelar/reactivar, medios de pago, datos fiscales. **Implica `read`** |
| Estado mínimo de cuenta | `GET /billing/access-status` bajo `WorkshopGuard` | Suspensión, pago rechazado o gracia: cualquier miembro ve el banner, **sin datos comerciales** |
| Administración de plataforma | `admin.billing.read`, `admin.billing.manage`, `admin.billing.refund`, `admin.billing.pricing` | Backoffice, overrides, refunds y catálogo. `super_admin` recibe todos |

- **Paga el `Workshop`.** Ejecuta quien tenga `subscription.manage`.
- El seed asigna `subscription.manage` y `subscription.read` al rol `owner`. Cualquier rol puede recibir `read` (O-05). La UI decide por **capacidades**, nunca por nombre de rol.
- Quien no tiene permiso ve el estado del plan en modo lectura mínima o un mensaje "contactá al administrador".
- Billing durante **impersonación**: mutaciones prohibidas; lectura auditada. El actor real queda registrado.

### 6.2 Modelo de contratación: asistido con trial self-service (O-15)

| Etapa | MVP | Post-MVP |
|---|---|---|
| Registro y trial | **Self-service** | Mantener |
| Elección de plan y contratación | **Asistida** (ventas/onboarding + backoffice) | Checkout self-service |
| Cobro | Mercado Pago o transferencia, conciliación manual/asistida | Recurrencia y conciliación automática |
| Cambio de plan | **Asistido**, programado al próximo período o inmediato por admin | Self-service |
| Cancelación / reactivación | **Asistida** (con solicitud desde la UI) | Self-service |

En el MVP el frontend del taller muestra **resumen, comparador de planes, paywalls y solicitud/contacto**. El checkout self-service queda detrás de feature flag y no se promete hasta estar operativo.

### 6.3 Periodicidad y período

- **Mensual por defecto; anual opcional** (O-17).
- El período es **semiabierto `[start, end)`** y se calcula por mes calendario en `America/Argentina/Buenos_Aires`, con clamp de fin de mes (31/01 → 28/02). No se suman 30 días.
- La UI formatea fechas; el backend calcula. El frontend no infiere días de gracia ni fechas de renovación.

### 6.4 Medios de pago y conciliación

| Medio | ¿MVP? | Nota |
|---|---|---|
| Tarjeta de crédito/débito vía **Mercado Pago** | Sí | Checkout **hospedado** o link de pago; conciliación manual/asistida |
| **Transferencia bancaria / CVU / alias** | Sí | Requiere comprobante y conciliación manual |
| Débito automático CBU/CVU (preapproval) | Post-MVP | Necesario para recurrencia desatendida |
| Efectivo (Rapipago/Pago Fácil) | No | Poco usado en B2B; evaluar solo para talleres pequeños |
| **Factura A / Factura B** | Sí, manual | A/B según condición del taller; integración ARCA post-MVP |

- El backend **nunca** ve PAN/CVV: el checkout es hospedado (PCI SAQ-A).
- La vuelta del checkout es UX: la UI **nunca** activa leyendo query params; consulta el estado al backend y el webhook/conciliación es la verdad.
- Un pago aprobado **no activa por sí solo**: la aplicación del pago valida orden, monto, moneda y período.

### 6.5 Comprobante interno y factura fiscal (O-09)

- `Invoice` es **interna y no fiscal**: período, vencimiento, importe, estado, número interno propio y `receiptUrl`.
- La **Factura A/B** se emite manualmente fuera del sistema; se registra su número fiscal cuando exista. La integración ARCA es post-MVP.
- La UI dice **"comprobante"**, no "factura legal". Los datos fiscales del taller (`legalName`, `taxId`, email) se muestran en solo lectura en el MVP.
- Una factura fiscal emitida no se edita: se corrige con nota de crédito (proceso manual).

### 6.6 Ajuste de precios y clientes existentes

- El importe autoritativo es el del **período** (`Invoice`/`Payment`), con snapshot del plan y precio.
- La renovación toma el precio vigente del plan con **aviso de 30 días** (O-08). El anual respeta el período contratado.
- Un ajuste de precio no se comunica retroactivamente: la fecha de gracia o de renovación ya enviada no se recalcula.
- Cambios de features/límites de un plan existente: **DECISIÓN DE PRODUCTO PENDIENTE** (política propuesta: subas en vivo; bajas con aviso y efecto en renovación).

---

## 7. Ciclo de vida del cliente y casos de uso

### 7.1 Estados

| Estado | ¿Persistido? | Definición |
|---|---|---|
| `none` | No (sin fila) | Taller sin suscripción |
| `trial` | Sí | Período de prueba con plan oculto `trial` |
| `active` | Sí | Suscripción vigente y paga |
| `past_due` | Sí | Período vencido impago; puede estar dentro de la gracia |
| `suspended` | Sí | Gracia vencida o suspensión administrativa; acceso restringido |
| `cancelled` | Sí | Baja voluntaria o administrativa; terminal |
| `expired` | Sí | Trial no convertido o fin por impago; terminal |
| `grace` | **Derivado** | `past_due && now < graceEndsAt` |
| `cancel_scheduled` | **Derivado** | `active && cancelAtPeriodEnd` |

- `pending_payment` es estado de `Invoice`/`Payment`, **no** de la suscripción.
- `suspended` permanece dentro del índice único: un suspendido no puede crear otra suscripción para evadir el bloqueo.
- `cancelled` y `expired` son terminales: para volver se crea una **nueva fila** (mismo taller e historia).

### 7.2 Transiciones

```text
sin suscripción
      │ alta de taller
      ▼
   TRIAL ──(vence sin contratar)──► EXPIRED
      │
      │ contrata / paga
      ▼
   ACTIVE ◄──────── pago ──────── PAST_DUE ──(fin de gracia)──► SUSPENDED
      │                             │                              │
      │ cancelAtPeriodEnd           │ baja/admin                   │ pago
      │ (sigue ACTIVE hasta fin)    ▼                              ▼
      │                         CANCELLED ◄── baja/admin ────── ACTIVE
      │ fin de período
      ▼
   CANCELLED

CANCELLED / EXPIRED son terminales → nueva suscripción (fila nueva)
```

| Origen | Destino | Disparador |
|---|---|---|
| `none` | `trial` | Alta del taller |
| `trial` | `active` | Contratación y pago aplicado |
| `trial` | `expired` | Vence el trial sin conversión |
| `active` | `past_due` | Renovación impaga |
| `active` | `cancelled` | Baja voluntaria al fin del período o baja inmediata admin/fraude |
| `past_due` | `active` | Pago aplicado |
| `past_due` | `suspended` | Fin de la gracia |
| `past_due` | `cancelled` / `expired` | Baja o cierre administrativo por impago |
| `suspended` | `active` | Pago aplicado |
| `suspended` | `cancelled` / `expired` | Baja o cierre por impago |
| `cancelled` / `expired` | nueva fila | Reactivación o contratación |

### 7.3 Experiencia por etapa

| Etapa | Estado | Experiencia deseada | Comunicación | Regla |
|---|---|---|---|---|
| **Descubrimiento** | Sin cuenta | Entender el valor y ver un ejemplo de historial | Marketing / portal público | No se pide tarjeta |
| **Alta del taller** | Sin suscripción | Crear cuenta, reclamar/crear taller, invitar equipo mínimo | Onboarding | El trial se asocia al taller, no a un usuario suelto |
| **Trial** | `trial` | Probar features de Profesional con topes; ver valor en la primera atención | Banner con días restantes | 14 días; sin tarjeta; uno por taller/CUIT; extensión manual una vez |
| **Contratación** | `active` | Elegir plan, pagar, confirmación | Email + comprobante | Quien tenga `subscription.manage` |
| **Uso** | `active` | Operación normal; avisos de límites | In-app | Avisos al 80 %/100 % |
| **Renovación** | `active` / `past_due` | Cobro o aviso previo | Email / WhatsApp | Sin corte si paga en fecha |
| **Falla de pago** | `past_due` | Reintentar; no perder operación durante la gracia | Email + banner | Gracia de 10 días, persistida |
| **Gracia vencida** | `suspended` | Lectura + exportación; cerrar lo abierto; billing | Banner + contacto | El guard evalúa la fecha aunque el job esté demorado |
| **Cancelación programada** | `active` + flag | Sigue operando hasta el fin | Banner | No es un estado persistido |
| **Cancelación** | `cancelled` | Solo lectura; exportación; encuesta | Confirmación con fecha de corte | Terminal; nueva fila para volver |
| **Expiración** | `expired` | Igual que suspensión; sin features operativas | Email | Terminal |
| **Reactivación** | nueva fila `active` | Pagar y volver sin perder datos | Email | "Reactivada", no "misma suscripción" |
| **Retención post-cancelación** | Fuera de la suscripción | Exportación de datos operativos | Aviso | 90 días; el historial del vehículo permanece |

**Acceso en `suspended`, `cancelled` y `expired` (O-02, D-07):**

- Lectura y exportación: **siempre**.
- Sin nuevas altas ni operación.
- Allowlist explícita: (a) billing, (b) **cerrar** CareEpisodes/OT ya abiertos (nunca crear), (c) completar un pago.
- `Workshop.isActive` no cambia.

### 7.4 Casos de uso

#### CU-01 — Alta y trial self-service

**Actor:** usuario que crea/reclama un taller.
**Precondición:** taller reclamado; sin suscripción vigente ni trial previo.
**Flujo:** alta → crear/reclamar taller → invitar equipo (hasta 5) → inicio automático del trial.

**Criterios de aceptación**

- Dado un taller sin suscripción ni trial previo, cuando completa el alta, entonces se crea una suscripción `trial` con plan oculto `trial`, `trialEndsAt = hoy + 14 días`, features de Profesional, `limit.branches = 1` y `limit.members = 5`.
- Dado un taller con trial previo (o CUIT ya asociado), cuando intenta iniciar otro, entonces no se permite y se ofrece contratar. Si `taxId` es nulo, la verificación es manual.
- Dado el trial vencido sin contratación, entonces la suscripción pasa a `expired`: sin features operativas, con lectura, exportación y billing.
- La extensión del trial (una vez) solo la realiza PLATFORM y queda auditada con motivo.
- Durante el trial no se solicita tarjeta.

#### CU-02 — Contratación de plan (MVP asistido)

**Actor:** quien tenga `subscription.manage`.
**Precondición:** taller con trial, `expired` o sin suscripción.
**Flujo:** elegir plan → aceptar precio y condiciones → backoffice genera link de pago o registra transferencia → conciliación → activación.

**Criterios de aceptación**

- Dado un pago aprobado y conciliado, cuando se aplica a la suscripción, entonces queda `active` con el plan contratado y las features se habilitan en el contexto WORKSHOP.
- Dado un pago pendiente o rechazado, entonces no se activa y se informa el motivo.
- Dada una suscripción vigente, cuando se quiere contratar otra, entonces se impide: el cambio es in-place (upgrade/downgrade).
- Toda activación manual deja `SubscriptionEvent` y auditoría con actor y motivo.
- Cuando exista checkout self-service, el retorno de la URL nunca activa: se consulta el estado y el webhook/conciliación es la verdad.

#### CU-03 — Upgrade

**Actor:** quien tenga `subscription.manage`; ejecuta backoffice en MVP.
**Flujo:** elegir plan superior → confirmar → aplicar.

**Criterios de aceptación**

- El upgrade es in-place: no se crea una segunda suscripción ni se recrean recursos.
- Los nuevos topes rigen al aplicarse; si es programado, al inicio del próximo período.
- En MVP el admin puede aplicarlo de inmediato **sin movimiento de dinero** (auditado) o generar un ajuste manual; la diferencia se factura en el próximo período o se cobra aparte. **Sin prorrateo.**
- Queda registro de plan anterior, plan nuevo, fecha y actor.

#### CU-04 — Downgrade

**Actor:** quien tenga `subscription.manage`.
**Flujo:** elegir plan inferior → ver excesos → desactivar opcionalmente sucursales/miembros → confirmar → efecto al final del período (o inmediato por admin).

**Criterios de aceptación**

- Se permite con aviso; **nunca se borran datos automáticamente** (O-07).
- Si el taller queda por encima del tope, no puede crear recursos nuevos excedidos hasta regularizar; el excedente queda inactivo o a regularizar por el Owner.
- Las features no incluidas se apagan al final del período pagado.
- La UI muestra claramente qué se pierde y la fecha de efecto.

#### CU-05 — Cancelación

**Actor:** quien tenga `subscription.manage` (solicitud); ejecución asistida en MVP.
**Flujo:** solicitar → motivo (encuesta) → ofrecer exportación → confirmar → `cancelAtPeriodEnd`.

**Criterios de aceptación**

- La suscripción sigue `active` hasta `currentPeriodEnd`; la UI muestra "cancelación programada" derivada del flag.
- Al vencer: `cancelled` si la baja fue voluntaria/administrativa; `expired` si fue trial no convertido o fin por impago. Se guarda el motivo (`endedReason`).
- El historial del vehículo queda intacto; los datos operativos son exportables durante 90 días.
- La cancelación inmediata es solo por admin o fraude.

#### CU-06 — Reactivación

**Actor:** quien tenga `subscription.manage`.
**Flujo:** iniciar → elegir plan → pagar → activar.

**Criterios de aceptación**

- Desde `cancelled`/`expired` se crea una **nueva fila** de suscripción; se reutiliza el taller y su historia, no se duplican datos.
- La UI muestra solo la suscripción corriente y etiqueta "reactivada".
- Si pasó la ventana de retención de datos operativos, se informa el estado; el historial del vehículo permanece.

#### CU-07 — Dunning: pago fallido, gracia y suspensión

**Actor:** sistema / backoffice.
**Flujo:** renovación impaga → `past_due` → gracia 10 días → suspensión → pago → reactivación.

**Criterios de aceptación**

- Al entrar en mora se persisten `pastDueSince` y `graceEndsAt` (10 días, configurables por entorno; una fecha ya comunicada no cambia retroactivamente).
- Dentro de la gracia el taller opera con avisos; al vencer, el acceso pasa a `suspended` aunque el job esté demorado (el guard evalúa la fecha).
- En suspensión: lectura, exportación, billing, cierre de episodios/OT abiertos y completar pago; nada más.
- Con el pago aplicado vuelve a `active`.
- Se distingue suspensión por dunning de suspensión administrativa.

#### CU-08 — Comprobante y factura manual

**Actor:** quien tenga `subscription.read` (ver) / PLATFORM (emitir).
**Flujo:** período facturado → `Invoice` interna → pago conciliado → comprobante descargable → factura fiscal manual A/B si corresponde.

**Criterios de aceptación**

- El comprobante muestra número interno, período, importe con IVA discriminado, estado y fecha de vencimiento.
- La factura fiscal manual registra su número cuando se emite; la UI no la presenta como electrónica.
- Un comprobante emitido no se edita: se corrige con nota de crédito manual.
- Un pago aprobado no marca la suscripción como activa por sí solo: lo hace la aplicación del pago validando monto, moneda, período y orden.

#### CU-09 — Acciones de plataforma

**Actor:** PLATFORM con `admin.billing.read/manage/refund/pricing`.
**Flujo:** buscar taller/suscripción → ejecutar acción (extender trial, override de plan, aplicar cambio inmediato, reconciliar pago, refund) → motivo → confirmar.

**Criterios de aceptación**

- Toda acción exige motivo y queda en `BillingAuditLog` con before/after.
- Se emite evento para invalidar caches de contexto/entitlements.
- No se puede dejar una suscripción en estado inconsistente.
- Un refund o contracargo se registra como pago de reverso; **nunca** muta la fila original y **no** restaura acceso automáticamente: lo decide el admin (O-18).
- Durante impersonación no se permiten mutaciones de billing.

#### CU-10 — Cambio de medio de pago

**Actor:** quien tenga `subscription.manage`.
**MVP:** un único medio enmascarado + link al portal del proveedor si existe; cambio asistido.
**Post-MVP:** sesión de portal self-service.

**Criterios de aceptación**

- Nunca se almacenan datos de tarjeta.
- No se elimina el medio anterior hasta validar el nuevo.
- El próximo cobro usa el medio nuevo; no se duplica el cobro del período en curso.

---

## 8. Dealership

**Decisión vigente (O-10, D-01): Dealership queda fuera del billing del MVP.**

| Escenario | Qué pasa |
|---|---|
| Concesionaria **vinculada 1:1** a un taller (`Workshop.dealershipId` único) | Opera bajo la suscripción de ese taller. No tiene sección de billing propia. |
| Concesionaria **standalone** (sin taller) | Se atiende como acuerdo **enterprise** fuera del sistema. Sin autoservicio. |
| Contexto DEALERSHIP en el frontend | No muestra sección de suscripción; "no aplica" / contacto enterprise. |

- No se introduce `tenantType` ni `billingAccountId` en el MVP.
- `Subscription.workshopId` alcanza para el MVP.
- Post-MVP, si hay demanda, se evalúa primero un modelo separado (`DealershipSubscription`) antes que un billing polimórfico, para no contaminar la semántica de `Subscription`.

---

## 9. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| **Inflación / devaluación ARS** | Precio real licuado; margen negativo | Precio ARS ajustable, aviso 30 días, snapshot por período, revisión periódica; anual con cláusula de ajuste |
| **Morosidad** | MRR cae; cobranza manual | Gracia 10 días, dunning, suspensión con lectura, nunca cortar historial |
| **Churn temprano** | Baja LTV | Onboarding asistido, valor en la primera atención, trial acotado |
| **Abuso de trial** | Pérdida de ingresos | Un trial por taller/CUIT; verificación manual si `taxId` nulo; límites 1/5; extensión única |
| **Doble suscripción** | Inconsistencia comercial | Índice único parcial + cambio in-place |
| **Canibalización** | Free tier o add-ons baratos frenan upgrades | Sin free tier; sin add-ons; upgrade como camino natural |
| **Complejidad de precios** | Baja conversión y errores de venta | Tres planes, sin metering, sin prorrateo |
| **Costo de soporte** | Margen bajo | Onboarding guiado, documentación, self-service post-MVP |
| **Dependencia del proveedor de pagos** | Cobros caídos | Abstracción de proveedor, transferencia manual como alternativa, conciliación |
| **Facturación fiscal / ARCA** | No poder cobrar formalmente | Comprobante interno + Factura A/B manual; integración post-MVP |
| **Disputa de datos al cancelar** | Conflicto legal/reputacional | Términos claros: historial del vehículo vs datos operativos; exportación 90 días |
| **Percepción "software de talleres"** | Se pierde el diferencial de plataforma | Mensaje centrado en el vehículo; no vender como ERP |
| **Fuga multi-tenant** | Seguridad y confianza | Suscripción y features scoped al contexto WORKSHOP; tests de aislamiento |
| **Cache de entitlements desactualizada** | Usuario ve límites viejos | TTL corto + invalidación explícita por evento |
| **Job caído** | Renovaciones/dunning demorados | Advisory lock, ejecución manual de admin, reconciliación |

---

## 10. Métricas

### 10.1 Comerciales

| Métrica | Definición | Decisión que habilita |
|---|---|---|
| **MRR** | Ingreso recurrente mensual normalizado | Crecimiento e inversión |
| **ARR** | MRR × 12 | Visión anual |
| **ARPA** | MRR / cuentas pagas | Mezcla de planes y precio |
| **Logo churn** | Cuentas que cancelan / cuentas al inicio | Calidad de producto y onboarding |
| **Revenue churn** | MRR perdido / MRR inicial | Impacto real de las bajas |
| **NRR** | (MRR inicial + expansión − contracción − churn) / MRR inicial | Salud de la base instalada |
| **GRR** | Retención bruta sin expansión | Retención pura |
| **Conversión trial → pago** | Trials que pagan / trials terminados | Efectividad del trial |
| **Expansión / contracción** | Upgrades y downgrades | Si los topes y planes son correctos |
| **Dunning recovery** | Pagos recuperados / pagos fallidos | Efectividad de cobranza |
| **LTV / CAC / payback** | Valor de vida, costo de adquisición, recupero | Sostenibilidad |

### 10.2 Producto y salud

| Métrica | Definición | Decisión que habilita |
|---|---|---|
| **Activación** | Taller que registra su primera atención en X días | Onboarding y time-to-value |
| **Sucursales por cuenta** | Distribución | Ajustar topes y precio |
| **Miembros por cuenta** | Distribución | Ajustar `limit.members` |
| **CareEpisodes por taller activo** | Volumen mensual | Salud del uso y generación de historial |
| **Vehículos con historial** | Cobertura | Valor de red |
| **Talleres activos mensuales** | Uso real | Retención |
| **Tickets de soporte por cuenta** | Costo de servicio | Autoservicio y documentación |
| **Tasa de fallas de pago** | Pagos rechazados | Medio de pago y dunning |

**North star [HIPÓTESIS]:** talleres activos que pagan y generan CareEpisodes de forma recurrente. Combina ingreso y misión.

---

## 11. Decisiones resueltas O-01…O-20

Todas fueron aprobadas por el dueño del producto el **2026-12-12**. No se reabren.

| ID | Decisión | Resolución vigente | Impacto en este documento |
|---|---|---|---|
| **O-01** | Días de gracia | **10 días**, configurables, persistidos | §7.3, CU-07 |
| **O-02** | Qué se permite en suspensión | **Cerrar lo abierto**, bloquear lo nuevo, billing y exportación | §7.3 |
| **O-03** | Trial | **14 días, sin tarjeta, plan trial con features Profesional, 1 sucursal/5 miembros** | §5.3, CU-01 |
| **O-04** | Free tier | **No en MVP**; reevaluar post-MVP | §5.1, §5.3 |
| **O-05** | ¿Manager/rol custom puede leer billing? | **Sí, con `subscription.read`**; pagar solo `manage` | §6.1 |
| **O-06** | Upgrade/downgrade | **Próximo período self-service; admin inmediato sin dinero; sin prorrateo** | §5.4, CU-03, CU-04 |
| **O-07** | Downgrade con exceso | **Permitir con aviso, no borrar, bloquear nuevas altas excedidas** | §5.4, CU-04 |
| **O-08** | Precio, moneda, IVA y ajuste | **ARS ajustable, precio publicado con IVA incluido, aviso 30 días**; valor numérico pendiente | §5.7, §6.6 |
| **O-09** | Facturación fiscal MVP | **Comprobante interno + Factura A/B manual**; ARCA post-MVP | §6.5 |
| **O-10** | Dealership | **Fuera del MVP**; vinculada usa taller; standalone enterprise | §8 |
| **O-11** | `maxVehicles` | **Blando con valor inicial `null` (ilimitado) y medidor informativo**; nunca bloquea | §5.4 |
| **O-12** | Retención post-cancelación | **90 días** de datos operativos; historial del vehículo permanece; financieros según plazo legal | §7.3, CU-06 |
| **O-13** | Add-ons MVP | **Ninguno**; upgrade de plan | §5.5 |
| **O-14** | Nombres y precios de planes | **Esencial/Profesional/Red**; bandas relativas [HIPÓTESIS]; precio final pendiente | §5.3, §5.7 |
| **O-15** | Self-service | **Híbrido: trial solo, contratación asistida**; checkout self-service post-MVP | §6.2 |
| **O-16** | Proveedor de pagos | **Mercado Pago + transferencia manual** para MVP | §6.4 |
| **O-17** | Descuento anual | **2 meses equivalentes (~17 %)** con cláusula de ajuste | §5.7 |
| **O-18** | Refunds | **Solo admin** con `admin.billing.refund` | CU-09 |
| **O-19** | Fuente de límites | **`PlanFeature.limitValue`** | §5.1, §5.4 |
| **O-20** | IVA y precio percibido | **Incluido en el precio publicado**, discriminado en comprobante | §5.7, §6.5 |

---

## Anexo A — Supuestos

**Supuestos de trabajo**

- Los talleres son el motor de ingresos del MVP y tienen disposición a pagar por herramientas operativas.
- El propietario particular no paga en el MVP; su valor es la adopción y la generación de demanda.
- Existe un Owner por taller con CUIT y datos fiscales utilizables para facturar.
- Mercado Pago está disponible y es aceptado por el mercado argentino.
- El historial del vehículo no se bloquea por deuda del taller.
- Una suscripción vigente por taller; un trial por taller/CUIT.
- No hay prorrateo en el MVP.

**[HIPÓTESIS] pendientes de validación**

- Bandas de precio por plan y descuento anual (política aprobada, números no).
- Contenido exacto de Esencial/Profesional/Red y topes numéricos distintos del trial (1/5).
- Retención legal de registros financieros: 10 años a confirmar con legal.
- Cadencia de avisos de renovación y dunning (la UI no debe prometerla hasta implementarla).
- Vencimiento del comprobante: inicio o fin del período.
- Semántica del medidor de vehículos: qué cuenta (cartera del taller, vehículos con historial, etc.). No afecta la regla de no bloquear.

**DECISIONES DE PRODUCTO PENDIENTES**

- Precio final numérico y bandas definitivas por plan.
- Distribución definitiva de features y límites por plan.
- Política de features/límites al editar un plan existente (aviso y vigencia).
- Semántica exacta del contador de vehículos.

---

## Anexo B — Glosario

| Término | Definición |
|---|---|
| **Active Context** | Contexto desde el que opera el usuario en una request (PERSONAL, WORKSHOP, PLATFORM; el tenant DEALERSHIP existe en el modelo). Los permisos pertenecen al contexto activo. |
| **Add-on** | Complemento de capacidad o feature contratado aparte. No existe en el MVP. |
| **Billing period** | Intervalo semiabierto `[start, end)` por el que se cobra. |
| **BillingWebhookEvent** | Evento crudo del proveedor de pagos en inbox idempotente. |
| **CareEpisode** | Unidad principal de atención dentro de la historia del vehículo ("Atención" / "Ingreso de Servicio"). |
| **Dunning** | Proceso de reintentos, avisos y suspensión por impago. No es un estado. |
| **Feature / Entitlement** | Capacidad del producto habilitada por un plan. No es un permiso. |
| **Grace** | Ventana entre vencimiento impago y suspensión (`past_due && now < graceEndsAt`). No es estado persistido. |
| **Hard limit** | Tope que bloquea la creación de un recurso. |
| **Invoice** | Documento interno de período: qué se debía pagar, cuándo vencía y en qué estado está. No es la factura fiscal AFIP/ARCA en el MVP. |
| **Payment** | Hecho reportado por el proveedor: una fila inmutable por pago/intento identificado. |
| **Plan** | Producto comercial: precio, periodicidad, features y límites. No es un permiso ni un rol. |
| **PlanFeature** | Relación plan ↔ feature con `limitValue` opcional. |
| **Prorrateo** | Ajuste de importe al cambiar de plan a mitad de período. No se usa en el MVP. |
| **Soft limit** | Tope que avisa y hace upsell sin bloquear la operación crítica. |
| **Subscription** | Contrato comercial de un `Workshop` con Autentia: plan, estado, período y precio. |
| **SubscriptionEvent** | Historial append-only de cambios de la suscripción. |
| **Tenant** | Organización aislada. En billing MVP: `Workshop`. |
| **Trial** | Período de prueba con plan oculto `trial`. No es un plan gratuito permanente. |
| **Workspace** | Espacio de trabajo del producto: Personal, Taller, Plataforma. Tiene identidad, navegación y dashboard propios. |

---

## Anexo C — Trazabilidad al repo

| Elemento | Estado actual en el repo | Necesidad de producto | Nota |
|---|---|---|---|
| `Plan` | `code`, `name`, `description`, `maxMembers`, `maxBranches`, `maxVehicles?`, `monthlyPrice`, `yearlyPrice` (`Decimal(10,2)`), `isActive` | Features, moneda, periodicidad, límites como datos | Columnas `max*` se backfillean y quedan deprecadas cuando `PlanFeature.limitValue` sea la fuente (O-19) |
| `Subscription` | `workshopId`, `planId`, `startsAt`/`endsAt` (`@db.Date`), `status`, `createdAt` | Períodos, pagos, comprobantes, trial, gracia e historial | `workshopId` hoy `CASCADE`; la cadena financiera debe ser `RESTRICT` |
| `PlanPermission` | Ata plan a permiso de seguridad | Catálogo de features | Se reemplaza semánticamente por `Feature`/`PlanFeature`; `Permission` queda para RBAC |
| `SubscriptionStatus` | `trial`, `active`, `suspended`, `cancelled`, `expired` | Agregar `past_due` | Migración separada por `ALTER TYPE ... ADD VALUE` |
| `Workshop.dealershipId` | Único, opcional | Billing de concesionaria | Vinculada 1:1 usa la suscripción del taller |
| `Dealership` | Modelo con roles, miembros e invitaciones | Fuera del billing MVP | Enterprise si es standalone |
| `Workshop.taxId` / `legalName` / `email` | Existen | Base para comprobante y factura manual | Perfil fiscal completo post-MVP |
| `subscription.manage` | Existe en el seed | Asignar a Owner y agregar `subscription.read` | La regla es por permiso, no por rol hardcodeado |
| Módulo Billing | **No existe** en `src/modules` | Módulo de suscripción, pagos, comprobantes y entitlements | Responsabilidad del Tech Lead Backend |
| `src/common/context` | `CurrentContext`, guard, resolver y cache | Integrar invalidación por eventos de billing | `PlanChanged`/`SubscriptionSuspended` → invalidar cache |
| `Permission` / `WorkshopRolePermission` | RBAC del taller | Mantener separado de features | No mezclar plan con autorización |

**Módulos verificados en `src/modules`:** `administration`, `auth`, `care-episodes`, `dashboard`, `dealerships`, `email-delivery`, `maintenance`, `users`, `vehicle-catalog`, `vehicle-claims`, `vehicles`, `workshops`. No hay módulo de billing.

---

## Anexo D — Disensos

**No hay disensos sobre O-01…O-20.** Las resoluciones son vinculantes y este documento las adopta.

Observaciones de seguimiento (no reabren decisiones):

1. **Anual con cláusula de ajuste:** el 17 % de descuento debe quedar redactado en el contrato de forma que no se perciba como precio congelado; la cláusula es parte de la propuesta, no letra chica.
2. **Medidor de vehículos:** antes de implementar el `UsageMeter` hay que definir qué cuenta. La regla de no bloquear no está en discusión.
3. **Contenido de planes:** la matriz Esencial/Profesional/Red es una hipótesis. Debe validarse con clientes antes de fijar precios numéricos.

---

**Fin del documento.** Próximos documentos del conjunto: `02` dominio, `03` base de datos, `04` frontend/UX, `05` pagos, `07` roadmap y `08` otros alcances. `06-DECISION-LOG.md` prevalece ante cualquier contradicción.
