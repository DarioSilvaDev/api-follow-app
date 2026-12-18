# 04 — Diseño Frontend/UX: Planes, Suscripciones y Pagos

> **Proyecto:** Autentia (HCDV) · **Autor:** Technical Lead Frontend
> **Fecha:** 2026-12-18 (recreación del documento final; decisiones aprobadas el 2026-12-12)
> **Estado:** FINAL · **Alcance:** diseño de experiencia y contratos conceptuales de frontend. **No implementa código ni UI.**
> **Contrato vinculante:** `06-DECISION-LOG.md`. Este documento no reabre O-01…O-20; las dudas de autoridad ajena están en §10.3 y los disensos en §11.
> **Reglas de representación:** sin precios reales (`$ XX.XXX`), nombres de plan placeholder (`[Plan N]`), fechas placeholder (`{fecha}`). El documento usa placeholders; la UI nunca los muestra.

---

## 0. Ficha, fuentes y convenciones

### 0.1 Fuentes y jerarquía

| Jerarquía | Fuente | Uso en este documento |
|---|---|---|
| 1 | `docs/subscriptions/06-DECISION-LOG.md` | Contrato vinculante: estados, permisos, alcance MVP, modelos, límites, fechas, errores. |
| 2 | `docs/ADR/ADR-002--Active Context.md` | Contexto activo, `X-Context-*`, caché por contexto e invalidación por eventos. |
| 2 | `docs/ADR/ADR-003--Authorization & Permission Engine.md` | Feature ≠ Permission; la UI decide por capacidades del contexto. |
| 2 | `docs/ADR/ADR-004--Navigation & Workspace.md` | Workspaces PERSONAL / WORKSHOP / PLATFORM; navegación por workspace. |
| 3 | `04-frontend-ux-design.draft.md` y revisiones cruzadas 01–04 | Material de trabajo, hallazgos y ajustes incorporados. |
| 4 | Estado del repo | `Plan`/`Subscription`/`PlanPermission` como esqueleto; el módulo de billing aún no existe. |

`docs/appointments` no se consultó: por instrucción explícita es un diseño distinto y sin relación.

### 0.2 Convenciones

| Símbolo | Significado |
|---|---|
| `O` / `M` / `Me` / `R` / `V` | Owner / Manager / Mechanic / Receptionist / Viewer (roles de producto) |
| ✔ | Puede gestionar (escritura) |
| 👁 | Puede ver (solo lectura) |
| ✖ | Sin acceso |
| `$ XX.XXX` | Importe placeholder: lo define el producto/backend |
| `[Plan N]` | Nombre de plan placeholder |
| `{fecha}` / `{n}` | Dato que provee el backend |
| **MVP** | Alcance decidido en `06` |
| **Flag** | Funcionalidad self-service detrás de feature flag |
| **Post-MVP** | Etapa posterior |

**Regla de nombres:** se usa el glosario de `06` §1 (Plan, Feature, Subscription, Invoice, Payment, Grace, Trial, Dunning). La UI dice “comprobante”, nunca “factura legal” salvo que exista número fiscal emitido fuera del sistema.

### 0.3 Qué cambia respecto del borrador

| Tema | Borrador | Documento final |
|---|---|---|
| Fechas y períodos | `@db.Date` como fecha calendario | `timestamptz`; la UI formatea en `America/Argentina/Buenos_Aires` (D-19). Fecha calendario solo para conceptos fiscales. |
| Cancelación programada | `cancelled` con fin futuro | `active` + `cancelAtPeriodEnd`; `cancel_scheduled` es derivado (D-08, D-13). |
| Estado `expired` | Bloqueo duro de escritura | Lectura + exportación + billing + cierre de lo abierto; sin features operativas (D-07, O-04). |
| Manager e historial de pagos | ✖ sin historial | `subscription.read` incluye historial de pagos y comprobantes (D-22). |
| Downgrade con exceso | Bloqueado hasta regularizar | Permitido con aviso; no se borra nada; se bloquean altas por encima del nuevo tope (O-07). |
| Alcance del checkout | Self-service en MVP | MVP asistido; checkout self-service detrás de flag (O-15, D-04). |
| Objeto `attention` | Incluía límites y features | Solo estados de cuenta; límites y features van al paywall contextual (D-24). |
| Códigos de error | Códigos propios del frontend | Contrato único de D-24 (`402/409/403`). |
| `isRecommended` | Campo en `PlanSummary` | Eliminado: la UI solo marca el plan actual comparando códigos. |
| Datos fiscales | Formulario editable | Lectura de los datos del taller en MVP; edición Post-MVP (`billing_profiles`). |
| Read models de pago | `InvoiceSummary` con estado de pago | `PaymentHistoryItem` normalizado desde `Invoice` + `Payment`. |

---

## 1. Principios de UX

| # | Principio | Implicancia concreta | Prohibido |
|---|---|---|---|
| 1 | **La UI decide por capacidades, nunca por rol** | `can('subscription.read')`, `can('subscription.manage')`, `hasFeature(code)`. | `if (role === 'owner')`. |
| 2 | **Cuatro estados nunca se mezclan** | Sin permiso / no incluido en plan / límite alcanzado / cuenta bloqueada tienen ícono, copy, color y CTA distintos. | Mostrar “mejorá tu plan” ante un problema de permisos. |
| 3 | **Paywall suave para feature y límite; duro solo para cuenta** | La cuenta bloqueada impide escrituras; feature y límite bloquean la acción puntual, no la navegación. | Ocultar el historial del vehículo o bloquear el login por estado comercial. |
| 4 | **El backend decide; la UI muestra y formatea** | Features, límites, uso, precios, prorrateos, fechas de efecto y `attention` vienen resueltos. | Calcular días de gracia, descuentos, prorrateos o features desde el rol. |
| 5 | **Una sola fuente para el estado de cuenta** | Los banners se alimentan de `GET /billing/access-status` (cualquier miembro). | Inferir suspensión desde `workshop.isActive` o desde fechas locales. |
| 6 | **No romper la operación** | En suspensión: lectura, exportación, cierre de lo abierto y billing. | Borrar, ocultar o impedir exportar datos por falta de pago. |
| 7 | **Un banner a la vez, por prioridad** | Bloqueante > pago rechazado/pendiente > cancelación programada > trial. | Apilar cinco banners o mostrar banners comerciales a quien no puede leerlos. |
| 8 | **Asistido por defecto; self-service detrás de flag** | El camino principal es solicitud/contacto; el checkout hospedado se habilita con flag. | Prometer checkout self-service como disponible. |
| 9 | **Dinero y fechas jamás se calculan** | String decimal + moneda; instantes ISO; `Intl` solo para mostrar. | `parseFloat`, `new Date('YYYY-MM-DD')`, sumar 30 días. |
| 10 | **Comunicación accionable** | Qué pasó + qué hacer + cuándo, con la fecha que envía el backend. | “Error 402” o “algo salió mal” sin salida. |
| 11 | **Accesibilidad AA por defecto** | No depender del color; foco visible; diálogos con focus trap; estados anunciados. | Tooltip inaccesible sobre un botón `disabled` nativo. |
| 12 | **No prometer más que el modelo** | “Comprobante interno”, no factura electrónica; sin prorrateo; sin captura de tarjetas. | “Factura AFIP instantánea” o “te cobramos la diferencia”. |
| 13 | **El historial del vehículo nunca se bloquea** | `core_history` es capacidad base no gateable. | Gatear la consulta de historia por plan del taller. |
| 14 | **Toda acción administrativa deja rastro** | Motivo obligatorio, diff antes/después, auditoría visible. | Suspender o cambiar un plan sin motivo ni registro. |
| 15 | **Lectura antes que decoración** | Skeleton con altura estable, tablas con headers, dinero alineado a la derecha. | Layout shift al cargar el banner o el resumen. |

**Orden de resolución en cada pantalla:**

```
capacidad (read / manage)  →  estado de cuenta (access-status)  →  feature del plan  →  límite  →  datos
```

La primera restricción que aplica define el mensaje. Nunca se muestran dos paywalls simultáneos por el mismo motivo.

---

## 2. Mapa de navegación

### 2.1 Regla de ubicación

**Suscripción vive en Configuración del taller → Suscripción y facturación.** No se agrega un ítem propio al sidebar operativo en el MVP: los estados que requieren atención se comunican con banner + deep link. Configuración permanece accesible aunque la cuenta esté suspendida.

PLATFORM mantiene su propia navegación de workspace (ADR-004): **Planes, Suscripciones, Pagos, Auditoría**.

No hay sección de billing en PERSONAL. DEALERSHIP no muestra billing: la concesionaria vinculada 1:1 opera bajo la suscripción del taller y la no vinculada se maneja como acuerdo enterprise fuera del sistema (D-01, O-10).

### 2.2 Mapa de rutas

```
WORKSPACE TALLER
Configuración del taller
└── Suscripción y facturación
    ├── Resumen                    /workshop/settings/subscription
    ├── Planes                     /workshop/settings/subscription/plans
    ├── Checkout (revisión)        /workshop/settings/subscription/checkout          [flag]
    ├── Retorno del checkout       /workshop/settings/subscription/return?orderId=…  [flag]
    ├── Pagos y comprobantes       /workshop/settings/subscription/payments
    ├── Datos fiscales             /workshop/settings/subscription/billing-profile
    └── Medio de pago              /workshop/settings/subscription/payment-method

WORKSPACE PLATAFORMA
├── Planes                         /platform/plans        · /platform/plans/[id]
├── Suscripciones                  /platform/subscriptions · /platform/subscriptions/[id]
├── Pagos                          /platform/payments
└── Auditoría                      /platform/audit?entity=subscription
```

Las rutas exactas son una propuesta de organización; el contrato de permisos y semántica es el de `06`.

### 2.3 Reglas de visibilidad

| Situación | Navegación | Pantalla |
|---|---|---|
| `subscription.manage` | Sección visible, acciones de escritura habilitadas. | Resumen completo. |
| `subscription.read` sin `manage` | Sección visible en modo lectura. | Mismos datos; CTA de gestión reemplazados por “Solo lectura” y el camino de contacto. |
| Sin `read` ni `manage` | Sección oculta de Configuración. | Deep link → “Sin permiso” dentro del shell, **nunca 404**. |
| Cuenta `suspended` / `expired` / `cancelled` | Configuración y billing siguen accesibles. | Banner bloqueante + modo lectura. |
| Módulo no incluido en el plan | Por defecto se oculta del sidebar operativo; producto puede decidir mostrar bloqueados los módulos clave. | Se lista en el comparador como “No incluido”; deep link → paywall suave. |
| Workspace PERSONAL | Sin ítem de billing. | Sin pantalla. |
| Workspace DEALERSHIP | Sin ítem de billing. | Sin pantalla; concesionaria vinculada usa el taller. |
| PLATFORM | Planes · Suscripciones · Pagos · Auditoría según permiso. | Detalle siempre con motivo/diff/auditoría. |

> **Regla de banners:** se renderizan exclusivamente desde `GET /billing/access-status`, disponible para **cualquier miembro** del taller bajo `WorkshopGuard`, sin datos comerciales. El frontend no compara fechas ni deduce suspensión.

---

## 3. Matrices de acceso

### 3.1 Matriz por capacidad

| Capacidad | Quién la recibe | Qué habilita en la UI | Fuente |
|---|---|---|---|
| `subscription.read` | Owner; roles a los que el taller la asigne (Manager por defecto) | Resumen, plan, uso, precios, catálogo, **historial de pagos y comprobantes**, datos fiscales en lectura, medio de pago enmascarado, banners comerciales | `GET /billing/subscription`, `/plans`, `/payments`, `/payments/:id/receipt` |
| `subscription.manage` | Owner por defecto (implica `read`) | Lo anterior + checkout, cambio de plan, cancelar/reactivar, portal de medios de pago, datos fiscales editables, regularizar pago | Mutaciones de `/billing/*` |
| Sin permiso de billing | Cualquier miembro del taller | Solo el banner de estado de cuenta y el bloqueo/aviso contextual | `GET /billing/access-status` (WorkshopGuard) |
| `admin.billing.read` | PLATFORM con rol mapeado | Ver planes, suscripciones, pagos, auditoría | `/admin/billing/*` |
| `admin.billing.manage` | PLATFORM | Editar features/límites, cambiar plan, extender trial, suspender/reactivar, reconciliar pago | `/admin/billing/*` |
| `admin.billing.refund` | PLATFORM | Registrar reembolso o contracargo como movimiento de reverso | `/admin/billing/refunds` |
| `admin.billing.pricing` | PLATFORM | Editar precios del catálogo | `/admin/billing/plans` (campos de precio) |

Reglas:

- `manage` implica `read`; nunca se otorga `manage` sin `read`.
- **`subscription.read` incluye historial de pagos y comprobantes** (D-22). Un rol de solo lectura ve la tabla y descarga comprobantes; no modifica nada.
- `admin.billing.pricing` se separa de `manage` para que editar precios no quede en manos de cualquiera que pueda operar suscripciones.

### 3.2 Matriz por rol de producto (taller)

Los nombres O/M/Me/R/V son **roles de producto**; la UI no los conoce: solo ve permisos. El taller puede crear roles custom con cualquier combinación.

| Pantalla / acción | O | M | Me | R | V |
|---|---|---|---|---|---|
| Entrar a Configuración → Suscripción | ✔ | 👁 | ✖ | ✖ | ✖ |
| Ver resumen, plan, uso y precios | ✔ | 👁 | ✖ | ✖ | ✖ |
| Ver catálogo y comparar planes | ✔ | 👁 | ✖ | ✖ | ✖ |
| **Ver historial de pagos y comprobantes** | ✔ | 👁 | ✖ | ✖ | ✖ |
| Descargar comprobante | ✔ | 👁 | ✖ | ✖ | ✖ |
| Ver datos fiscales | ✔ | 👁 | ✖ | ✖ | ✖ |
| Editar datos fiscales (si el modelo lo permite) | ✔ | ✖ | ✖ | ✖ | ✖ |
| Iniciar checkout / solicitar contratación | ✔ | ✖ | ✖ | ✖ | ✖ |
| Cambiar de plan / programar downgrade | ✔ | ✖ | ✖ | ✖ | ✖ |
| Cancelar / reactivar (flag) | ✔ | ✖ | ✖ | ✖ | ✖ |
| Gestionar medio de pago (portal) | ✔ | ✖ | ✖ | ✖ | ✖ |
| Ver banner bloqueante de cuenta | ✔ | ✔ | ✔ | ✔ | ✔ |
| Ver banner comercial (trial/cancelación programada) | ✔ | ✔ | ✖ | ✖ | ✖ |
| Ver aviso de feature no incluida o límite al operar | ✔ | ✔ | ✔ | ✔ | ✔ |
| Ver precio en un paywall | ✔ | ✔ | ✖ | ✖ | ✖ |
| CTA de contratación desde un paywall | ✔ | ✖ | ✖ | ✖ | ✖ |
| CTA “Ver planes” (solo lectura) desde un paywall | ✔ | ✔ | ✖ | ✖ | ✖ |

Notas:

- Si quien se topa con el límite no puede gestionar, el copy dice “Pedile al Owner del taller que amplíe el plan”, sin precios ni CTA de compra.
- El cierre de una atención/OT abierta durante suspensión depende de permisos operativos, no de billing: la UI lo muestra como acción de la pantalla de trabajo, no como acción de suscripción (D-07).
- Un rol custom con `read` pero sin `manage` se comporta como M en esta matriz, aunque se llame “Owner”.

### 3.3 Matriz de plataforma (PLATFORM)

| Acción | Permiso requerido | super_admin | admin | support |
|---|---|---|---|---|
| Ver planes, suscripciones, pagos, auditoría | `admin.billing.read` | ✔ | ✔ | 👁 |
| Editar features y límites de un plan | `admin.billing.manage` | ✔ | ✔ | ✖ |
| Editar precios | `admin.billing.pricing` | ✔ | ✖ | ✖ |
| Cambiar plan de un taller | `admin.billing.manage` | ✔ | ✔ | ✖ |
| Extender trial | `admin.billing.manage` | ✔ | ✔ | ✖ |
| Suspender / reactivar taller | `admin.billing.manage` | ✔ | ✔ | ✖ |
| Reconciliar pago / reintentar cobro | `admin.billing.manage` | ✔ | ✔ | ✖ |
| Registrar reembolso / contracargo | `admin.billing.refund` | ✔ | ✔ | ✖ |
| Ver auditoría | `admin.billing.read` | ✔ | ✔ | 👁 |

> El mapeo `admin`/`support` es **propuesta** de mínimo privilegio: `06` D-22 solo fija que `super_admin` recibe todos los permisos. La columna “Permiso requerido” es la regla autoritativa; los roles son una asignación configurable.

---

## 4. Restricciones por plan y estados de cuenta

### 4.1 Estados de cuenta

Estados **persistidos**: `trial`, `active`, `past_due`, `suspended`, `cancelled`, `expired`. Derivados: `none` (sin fila), `grace` (`past_due && now < graceEndsAt`), `cancel_scheduled` (`active && cancelAtPeriodEnd`).

El backend expone `access` resuelto (`full` | `grace` | `read_only`) para que la UI no haga aritmética de fechas.

| Estado (persistido o derivado) | Etiqueta UI | Banner | Escrituras nuevas | Lectura / exportación | Billing | CTA del Owner | CTA de otros |
|---|---|---|---|---|---|---|---|
| `trial` | Prueba | Solo si `TRIAL_ENDING`, descartable por sesión | Permitidas (límites del plan trial) | Sí | Sí | Elegir plan | Pedile al Owner |
| `active` | Activo | Ninguno | Permitidas | Sí | Sí | Gestionar | — |
| `active + cancelAtPeriodEnd` (`cancel_scheduled`) | Cancelación programada | Informativo, descartable | Permitidas hasta fin del período | Sí | Sí | Reactivar | Solo si `read`: informativo |
| `past_due` en gracia (`grace`) | Pago rechazado | Warning persistente, no descartable | Permitidas durante la gracia | Sí | Sí | Actualizar medio de pago | Avisá al Owner |
| `past_due` con gracia vencida (job demorado) | Pago vencido | Bloqueante | Bloqueadas (el guard evalúa fechas) | Sí | Sí | Regularizar pago | Contactá al Owner |
| `suspended` | Suspendido | Bloqueante, no descartable | Bloqueadas; allowlist: billing, cerrar lo abierto | Sí + exportar | Sí | Regularizar pago | Contactá al Owner |
| `cancelled` (terminal) | Cancelada | Bloqueante | Bloqueadas | Sí + exportar | Sí | Volver a suscribirse | Contactá al Owner |
| `expired` (terminal) | Vencida | Bloqueante | Bloqueadas | Sí + exportar | Sí | Volver a suscribirse | Contactá al Owner |
| `none` (sin suscripción) | Sin suscripción | Informativo | Bloqueadas (sin plan) | Sí + exportar | Sí | Elegir plan | Contactá al Owner |

Notas:

- La gracia es de **10 días** (O-01), la fecha exacta la envía el backend. El copy nunca hardcodea días.
- `suspended` no cambia `Workshop.isActive`: el taller sigue existiendo; cambia el acceso comercial (D-07).
- En estados terminales no se reactiva la misma fila: se crea una suscripción nueva (D-09). La UI dice “nueva suscripción”, no “reactivada”.
- El banner de cuenta se muestra a todos los miembros para estados bloqueantes; los comerciales (trial/cancelación) solo a `subscription.read` (§2.3).

### 4.2 Los cuatro estados visuales

| Estado | Origen | Ícono / color | Copy base | CTA con `manage` | CTA sin `manage` | Nunca |
|---|---|---|---|---|---|---|
| **Sin permiso** | `403 PERMISSION_DENIED` | Candado · neutro | “Tu rol no permite administrar la suscripción.” | — | “Volver” | Upsell, precio, “pedile al Owner” si el que mira es el Owner. |
| **No incluido en el plan** | `402 FEATURE_NOT_IN_PLAN` | Chispa · azul informativo | “{Feature} no está incluida en tu plan actual.” | “Ver planes” | “Consultá con el Owner.” | Mostrar precio a quien no puede leerlo. |
| **Límite alcanzado** | `409 PLAN_LIMIT_REACHED` | Medidor · ámbar | “Alcanzaste el límite de {n} {recurso} de tu plan.” | “Ampliar plan” | “Pedile al Owner.” | Contar desde listas paginadas o borrar datos. |
| **Cuenta bloqueada** | `403 SUBSCRIPTION_ACCESS_BLOCKED` | Alerta · rojo | “La suscripción del taller está {suspendida/vencida}.” | “Regularizar pago” / “Volver a suscribirse” | “Contactá al Owner.” | Ocultar la lectura o el historial. |

**Regla anti-confusión:** el mismo problema nunca se muestra con dos estados. Si la cuenta está bloqueada, el paywall de límite no aparece: primero se regulariza la cuenta. Si falta permiso, no se muestra paywall de plan.

### 4.3 Límites

| Límite | Tipo | Al alcanzar | UI | Fuente |
|---|---|---|---|---|
| Sucursales (`limit.branches`) | **Duro** | `409 PLAN_LIMIT_REACHED` al crear | Medidor + modal con `{current, limit}` del servidor | `PlanFeature.limitValue` |
| Miembros (`limit.members`) | **Duro** | `409 PLAN_LIMIT_REACHED` al invitar | Medidor + modal con `{current, limit}` | `PlanFeature.limitValue` |
| Vehículos (`limit.vehicles`) | **Blando** | Nunca bloquea: `200` + warning | Medidor informativo + aviso inline | `PlanFeature.limitValue` (`null` inicial = ilimitado) |
| Atenciones / CareEpisodes | **Sin límite comercial** | Nunca bloquea | Sin medidor de plan | D-02 / O-11 |

Reglas:

- `max = null` se muestra “∞ / ilimitado”; nunca “0”.
- La UI puede dibujar la proporción `used / max` para el medidor (80% ámbar informativo, 100% ámbar con CTA), pero **nunca decide si se puede crear**: decide el backend.
- Carrera de concurrencia: el segundo request recibe `409` con `{ resource, limit, current }`; el modal muestra esos valores, no los de la pantalla.
- En downgrade programado con exceso, lo existente sigue operando; desde la fecha de efecto, las altas por encima del nuevo tope reciben `409` (O-07).
- Vehículos: el aviso de límite blando no impide guardar; se muestra después de guardar o inline, con “No afecta tu operación”.

### 4.4 Reglas por plan

1. **El plan habilita features; el rol habilita permisos.** La UI compone `can(permission)` + `hasFeature(code)`; una no sustituye a la otra.
2. **Sin free tier.** `none`/`expired` no tienen features operativas; conservan lectura, exportación y billing (O-04, D-03).
3. **`core_history` no se gatea nunca.** El historial del vehículo se consulta aunque el taller no tenga plan.
4. **`multi_branch` no es feature separada:** se deriva de `limit.branches`.
5. **El plan de trial es oculto:** no aparece en el comparador; sus features y límites llegan como datos efectivos de la suscripción (D-11).
6. **El precio de la suscripción es un snapshot del período.** Si difiere del catálogo, el comparador muestra una nota; la UI no calcula la diferencia.
7. **Descuento anual:** solo se muestra si el backend envía ambos precios. La UI no calcula porcentajes ni “ahorrás X”.
8. **Ajuste de precio:** la UI muestra el precio vigente que envía el backend; el aviso de 30 días es comunicación del backend/PM, no un cálculo local (O-08).
9. **Un plan discontinuado** se muestra como “Plan actual (discontinuado)” y se ofrece cambiar; nunca se rompe la pantalla.

### 4.5 Paywall suave vs duro

| Tipo | Cuándo | Qué bloquea | Qué deja | Patrón |
|---|---|---|---|---|
| **Suave** | Feature no incluida o límite | La acción puntual (crear sucursal, abrir inventario) | Navegación, lectura, otras acciones | Inline notice o modal |
| **Duro** | `suspended`, `expired`, `cancelled` | Escrituras nuevas (con allowlist) | Lectura, exportación, billing, cierre de lo abierto | Banner + modo lectura |

Nunca se bloquea el login, el pago, la consulta del historial del vehículo ni la exportación por estado comercial.

---

## 5. Flujos y wireframes conceptuales (taller)

Cada pantalla vive dentro del workspace WORKSHOP. Los wireframes son conceptuales: no fijan componentes visuales ni medidas. Las acciones visibles dependen de la capacidad (§3), y el estado de cuenta siempre prevalece sobre el estado del plan.

### P1 · Resumen de suscripción

**Objetivo:** que el Owner entienda en cinco segundos qué plan tiene, cuánto paga, hasta cuándo y qué está en riesgo.

```
┌─ Configuración del taller ────────────────────────────────────────────┐
│ General · Sucursales · Miembros · Roles · [Suscripción y facturación] │
├───────────────────────────────────────────────────────────────────────┤
│ Suscripción y facturación                                             │
│                                                                       │
│ ┌─ Plan actual ─────────────────────────────────────────────────────┐ │
│ │ [Plan 2] · Facturación mensual                     ● Activo       │ │
│ │ $ XX.XXX / mes · Próximo cobro: {fecha}                            │ │
│ │ Sucursales 2/3 · Miembros 8/10 · Vehículos 120/∞                  │ │
│ │ [Cambiar de plan]   [Gestionar medio de pago]                      │ │
│ └───────────────────────────────────────────────────────────────────┘ │
│                                                                       │
│ ┌─ Pagos recientes ──────────────────────┐ ┌─ Datos fiscales ───────┐ │
│ │ {fecha}  $ XX.XXX  Pagado   [Ver]     │ │ Taller Central S.A.    │ │
│ │ {fecha}  $ XX.XXX  Pagado   [Ver]     │ │ CUIT 30-XXXXXXXX-X     │ │
│ │ [Ver todos]                           │ │ [Ver datos]            │ │
│ └───────────────────────────────────────┘ └────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────┘
```

**Estados:** loading (skeleton de tarjetas) · sin suscripción · trial · activa · cancelación programada · pago rechazado (gracia) · suspendida · vencida · error de carga con reintento.

**Reglas:**

- Owner ve acciones; Manager con `read` ve los mismos datos con badge “Solo lectura” y sin botones de gestión; sin `read` la ruta responde “Sin permiso”.
- El precio es el snapshot del período que envía el backend; no se compara con el catálogo en esta pantalla.
- Uso y límites vienen del backend: la UI nunca cuenta desde listas.
- Si la cuenta está bloqueada, el resumen sigue mostrando los datos y el banner explica la salida.

### P2 · Comparador de planes

```
Elegí el plan para tu taller
[ Mensual | Anual ]   ← solo si el backend envía ambos precios

┌─ [Plan 1] ────────┐ ┌─ [Plan 2] ────────┐ ┌─ [Plan 3] ────────┐
│ $ XX / mes        │ │ $ XX / mes        │ │ $ XX / mes        │
│ 1 sucursal        │ │ 3 sucursales      │ │ 10 sucursales     │
│ 3 miembros        │ │ 10 miembros       │ │ 30 miembros       │
│ ✓ Turnos          │ │ ✓ Turnos          │ │ ✓ Turnos          │
│ ✓ Historia        │ │ ✓ Historia        │ │ ✓ Historia        │
│ – Inventario      │ │ ✓ Inventario      │ │ ✓ Inventario      │
│ – API             │ │ – API             │ │ ✓ API             │
│ [Elegir]          │ │ [Plan actual]     │ │ [Elegir]          │
└───────────────────┘ └───────────────────┘ └───────────────────┘

Leyenda: ✓ Incluido · – No incluido · los límites se muestran siempre.
```

**Reglas:**

- El plan actual se marca comparando `summary.plan.code` con el catálogo (`aria-current`), sin campo `isRecommended`.
- No se muestran porcentajes de ahorro ni descuentos que el backend no envíe.
- El plan trial no aparece en el catálogo.
- Si el plan actual no está en el catálogo: nota “Tu plan actual ya no se ofrece; podés mantenerlo o elegir otro”.
- Catálogo vacío = error de configuración con reintento; nunca “no hay planes disponibles” como estado normal.
- Sin precios, no se muestra `$0`: se muestra “Precio a confirmar”.
- Manager con `read` puede comparar; los botones de contratación no aparecen y se indica “Solo el Owner puede contratar”.

**Estados:** loading · catálogo · vacío/error · plan actual ausente · sin precios.

### P3 · Contratación: asistida (MVP) y checkout (flag)

**Camino principal del MVP: solicitud asistida.** El Owner elige plan y envía una solicitud de contacto; el equipo comercial coordina el cobro.

```
┌─ Solicitar [Plan 2] ──────────────────────────────────────────────────┐
│ Facturación: mensual                    Importe: $ XX.XXX / mes       │
│ El precio incluye IVA. El IVA se discrimina en el comprobante.        │
│                                                                        │
│ Datos fiscales para la factura                                         │
│ Razón social: Taller Central S.A. · CUIT: 30-XXXXXXXX-X               │
│ [Corregir en Configuración del taller]                                  │
│                                                                        │
│ Cómo querés que te contactemos                                         │
│ (•) Email   ( ) WhatsApp   [________________________________]         │
│                                                                        │
│ [Volver]                           [Enviar solicitud de contratación]  │
└────────────────────────────────────────────────────────────────────────┘
```

Respuesta:

```
┌─ Solicitud enviada ───────────────────────────────────────────────────┐
│ Recibimos tu solicitud para [Plan 2]. Te escribimos a {email} para    │
│ coordinar el pago. Mientras tanto seguís en {estado actual}.          │
│ Referencia: REQ-XXXX                                                   │
│ [Volver a mi suscripción]                                              │
└────────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- Si el backend no expone un endpoint de solicitud, el CTA abre el canal de contacto con el plan preseleccionado; **nunca** se simula un éxito local.
- No se piden datos de tarjeta ni se promete activación inmediata.
- El plan y el importe salen del catálogo del backend.

**Checkout self-service (detrás de flag).** Pantalla de revisión antes de redirigir al proveedor:

```
┌─ Confirmá tu contratación ────────────────────────────────────────────┐
│ Plan: [Plan 2] · Mensual                                               │
│ Importe: $ XX.XXX   (impuestos: se muestran en el checkout)           │
│ Vigencia: desde la confirmación del pago                               │
│ Datos fiscales: Taller Central S.A. · 30-XXXXXXXX-X   [Usar estos]     │
│ Medio de pago: se elige en el siguiente paso                           │
│                                                                        │
│ [Volver]                                     [Continuar al pago →]     │
└────────────────────────────────────────────────────────────────────────┘
```

**Reglas del checkout:**

- El botón se deshabilita al primer clic (“Redirigiendo…”) y no se rehabilita hasta recibir un error.
- Si ya existe una orden pendiente, el backend la reutiliza (`reused: true`) y la UI muestra “Ya iniciaste un pago. [Continuar]”.
- El importe siempre es el del backend; la UI no calcula prorrateos ni impuestos.
- Sin flag activo, la pantalla no existe en la navegación y la ruta responde “No disponible”.

### P4 · Retorno del checkout verificado

Ruta: `/workshop/settings/subscription/return?orderId=…`. Los parámetros del proveedor son **pistas**, nunca verdad.

```
┌────────────────────────────────────────────────────────────────────┐
│ Verificando el estado de tu pago…                                   │
│ (aria-live="polite")                                               │
│                                                                    │
│ paid    → Pago confirmado. [Plan 2] está activo.                   │
│           [Ir a mi suscripción]                                    │
│ pending → Estamos confirmando tu pago. Puede demorar unos minutos. │
│           [Volver a verificar]                                     │
│ failed  → No pudimos procesar el pago.                              │
│           [Reintentar]  [Cambiar medio de pago]                    │
│ expired → La sesión de pago expiró.                                 │
│           [Iniciar de nuevo]                                       │
│ unknown → No pudimos verificar el estado.                           │
│           [Ver mi suscripción]  [Contactar soporte]                │
└────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- Se consulta `GET /billing/orders/:orderId`; nunca se activa el plan leyendo `status=success` de la URL.
- Polling con backoff (2 s → 3 s → 5 s, hasta ~60 s) y botón manual; se detiene al estado terminal.
- `aria-live="polite"` anuncia cambios; el foco va al título al montar.
- Si la sesión expiró durante el redirect, se pide login y se vuelve a esta ruta conservando `orderId`.
- Si no hay `orderId` o es inválido: “No pudimos identificar el pago” + link al resumen.
- Al confirmarse, se invalidan `['billing']` y `['session']`.

### P5 · Cambio de plan

```
┌─ Cambiar de plan ───────────────────────────────────────────────────┐
│ Plan actual: [Plan 2] · $ XX.XXX / mes                               │
│ Plan nuevo:  [Plan 3] · $ XX.XXX / mes                               │
│                                                                      │
│ El cambio se aplica el {fecha} (fin del período actual).            │
│ Hasta esa fecha seguís con [Plan 2]. No hay cobro prorrateado.      │
│ Próximo importe desde {fecha}: $ XX.XXX / mes.                       │
│                                                                      │
│ [Cancelar]                                    [Confirmar cambio]     │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- `effectiveAt` y `nextAmount` los calcula el backend (D-10, O-06). La UI nunca muestra “diferencia prorrateada”.
- Si la respuesta es `requiresCheckout: true`, se continúa en P3 (flag) o en el canal asistido.
- Aplicación inmediata: solo PLATFORM, sin movimiento de dinero y auditada; el taller no ve ese botón.
- Si el plan nuevo es inferior, se pasa por P6.

### P6 · Downgrade con exceso

```
┌─ Cambiar a [Plan 1] ─────────────────────────────────────────────────┐
│ Se aplica el {fecha}. No se borra ningún dato.                       │
│                                                                      │
│ ⚠ Tu uso actual supera [Plan 1]                                       │
│   • Sucursales: 2 en uso / máximo 1    [Ver sucursales]              │
│   • Miembros:   8 en uso / máximo 3    [Ver miembros]                │
│                                                                      │
│ Las sucursales y miembros existentes siguen operando. A partir del   │
│ {fecha} no vas a poder crear nuevos por encima del límite. Podés     │
│ desactivar los que quieras antes de esa fecha.                        │
│                                                                      │
│ [Cancelar]                              [Confirmar cambio de plan]   │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- El downgrade **no se bloquea** (O-07). El botón de confirmar permanece habilitado.
- El exceso lo calcula el backend (preview del cambio). La UI no compara listas.
- Los links llevan a las pantallas operativas (sucursales, miembros); desde billing no se borra ni desactiva nada.
- Después de confirmar: banner “Cambio a [Plan 1] programado para {fecha}” + indicador de exceso.
- Desde la fecha de efecto, las altas por encima del tope reciben `409`; lo existente sigue operando.

### P7 · Cancelación programada

```
┌─ Cancelar suscripción ───────────────────────────────────────────────┐
│ Vas a mantener el acceso hasta el {fecha}.                            │
│ Después de esa fecha:                                                │
│  • Se desactivan las funciones del plan.                              │
│  • Tus datos NO se eliminan: el historial de vehículos permanece.    │
│  • Los datos operativos se conservan 90 días.                         │
│                                                                      │
│ Motivo (opcional): [No la uso ▾] [______________________________]   │
│                                                                      │
│ [Volver]                        [Cancelar suscripción]   (rojo)      │
└──────────────────────────────────────────────────────────────────────┘
```

Después de confirmar:

```
┌─ Cancelación programada ─────────────────────────────────────────────┐
│ Tu suscripción se cancela el {fecha}. Vas a mantener el acceso hasta │
│ esa fecha.                                          [Reactivar]      │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- Cancela al fin del período (`cancelAtPeriodEnd = true`); no hay cancelación inmediata self-service en el MVP. La inmediata es una acción de PLATFORM.
- La UI no muestra “Cancelada” mientras el flag esté activo y el período siga vigente: muestra “Cancelación programada”.
- En estados terminales no aparece “Cancelar”: aparece “Volver a suscribirse”.
- `90 días` de retención operativa y el historial permanente vienen de O-12; el copy no promete plazos distintos.

### P8 · Reactivación y nueva suscripción

Antes del fin del período (flag activo):

```
┌─ Reactivar suscripción ──────────────────────────────────────────────┐
│ Tu plan [Plan 2] se renueva el {fecha}. ¿Querés reactivarlo?         │
│ [Volver]                                      [Reactivar]            │
└──────────────────────────────────────────────────────────────────────┘
```

Estado terminal (`cancelled` / `expired`):

```
┌─ Tu suscripción anterior terminó ────────────────────────────────────┐
│ El {fecha} finalizó [Plan 2]. Podés empezar una nueva: los datos     │
│ de tu taller y el historial de vehículos se mantienen.               │
│ [Ver planes]                                                         │
└──────────────────────────────────────────────────────────────────────┘
```

Cuenta suspendida:

```
┌─ La suscripción está suspendida ─────────────────────────────────────┐
│ Para volver a operar hay que regularizar el pago.                    │
│ [Regularizar pago]                    [Contactar al Owner]           │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- `cancelAtPeriodEnd` se revierte con un clic (`POST .../reactivate`) y confirmación del backend.
- Estados terminales: se crea una **suscripción nueva** (D-09); la UI no dice “reactivada”, dice “nueva suscripción”.
- `suspended` no se reactiva con un botón del Owner si la causa es impago: se regulariza el pago. La reactivación administrativa (con motivo) es de PLATFORM.
- Toda reactivación invalida `['billing','subscription']`, `['billing','access-status']` y `['session']`.

### P9 · Historial de pagos y comprobantes

`subscription.read` incluye esta pantalla y la descarga de comprobantes (D-22).

```
Pagos y comprobantes                                     [Filtro: Todos ▾]
┌─ Fecha ─────────── Concepto ───────────────── Importe ── Estado ─── Comprobante ┐
│ 12/12/2026 10:30   [Plan 2] · 12/11–12/12      $ XX.XXX   Pagado    [Descargar]  │
│ 12/11/2026 09:12   [Plan 2] · 12/10–12/11      $ XX.XXX   Pagado    [Descargar]  │
│ 12/10/2026 18:40   [Plan 2] · 12/09–12/10      $ XX.XXX   Rechazado —            │
└────────────────────────────────────────────────────────────────────────────────┘
Mostrando 1–10 de {n}                           [Anterior]  [Siguiente]
```

Detalle de comprobante:

```
┌─ Comprobante interno N.º 000123 ─────────────────────────────────────┐
│ Taller Central S.A. · CUIT 30-XXXXXXXX-X                             │
│ Período: 12/11/2026 – 12/12/2026 · Emitido: {fecha}                  │
│ [Plan 2] mensual                                    $ XX.XXX        │
│ IVA incluido: $ XX.XXX            Total: $ XX.XXX                   │
│ [Descargar PDF]                                    [Cerrar]          │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- El número es **interno**, no fiscal. Si existe factura A/B manual, se muestra aparte con su número fiscal.
- Estados de pago: `pending`, `approved`, `rejected`, `refunded`, `charged_back`; un reverso es una fila nueva, nunca una edición.
- Si `receiptAvailable = false`: “El comprobante se envía por email a {email}”.
- El link de descarga es firmado y expira; si expira, se vuelve a pedir.
- Sin acciones de borrar ni editar. Los reembolsos son de PLATFORM.
- Paginación del backend; no se carga todo el historial.

**Estados:** loading (filas skeleton) · vacío (“Todavía no hay pagos registrados”) · error con reintento · paginado · sin comprobante.

### P10 · Datos fiscales

MVP: solo lectura desde los datos del taller; la edición completa es Post-MVP.

```
Datos fiscales
Razón social:   Taller Central S.A.
CUIT:           30-XXXXXXXX-X
Email:          facturacion@taller.com
Origen:         Datos del taller (Configuración del taller)

La factura A/B se emite manualmente fuera del sistema.
Para corregir estos datos: [Ir a Configuración del taller] o contactá al Owner.
```

Post-MVP, si existe `billing_profiles`:

```
┌─ Editar datos fiscales ──────────────────────────────────────────────┐
│ Razón social     [__________________________]                         │
│ CUIT             [__________________]                                 │
│ Condición fiscal [Responsable inscripto ▾]                           │
│ Dirección        [______________________________________]            │
│ Email de facturación [_______________________________]               │
│ Los cambios aplican a los próximos comprobantes, no a los emitidos. │
│ [Cancelar]                                      [Guardar]           │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- Leer requiere `subscription.read`; editar requiere `subscription.manage` y que el modelo lo soporte.
- Validación de formato en frontend; la validez fiscal la decide el proceso manual del backend/administración.
- Nunca se promete factura electrónica ni integración ARCA (O-09, D-16).
- ¿Qué es “factura A/B manual”? La emite el área de administración fuera de Autentia; Autentia solo muestra el número fiscal si fue cargado.

### P11 · Medio de pago

```
Medio de pago
┌──────────────────────────────────────────────────────────────────────┐
│ Mercado Pago · Visa •••• 1234 · Vence 08/2028   (predeterminado)      │
│ [Gestionar en Mercado Pago ↗]                                         │
│                                                                      │
│ Autentia no guarda datos de tarjeta.                                  │
└──────────────────────────────────────────────────────────────────────┘
```

Sin medio guardado:

```
No tenés un medio de pago guardado.
[Gestionar medio de pago]   ← abre el portal del proveedor
Si preferís transferencia: {instrucciones del backend}
```

**Reglas:**

- Se muestra un único medio enmascarado si el proveedor lo expone; nunca marca + últimos 4 inventados.
- El alta/edición se hace en el portal hospedado (`POST /billing/payment-method/portal-session` → `{ url }`).
- Si el portal no está disponible: “Contactá al equipo para actualizar tu medio de pago”.
- Sin formulario propio de tarjeta (PCI SAQ-A, D-25).

### P12 · Banners de cuenta (trial / gracia / suspensión)

Se renderizan desde `GET /billing/access-status` (§2.3). Un solo banner visible, por prioridad.

```
┌─ ⚠ No pudimos cobrar el pago del {fecha}. Regularizá antes del      ─┐
│    {fecha} para evitar la suspensión.          [Actualizar pago]      │
└──────────────────────────────────────────────────────────────────────┘
```

| Banner | Nivel | Copy | CTA Owner | CTA otros | Descartable |
|---|---|---|---|---|---|
| Trial por vencer | info | “Tu prueba termina el {fecha}. Elegí un plan para no perder acceso.” | Elegir plan | Pedile al Owner | Sesión |
| Pago rechazado / gracia | warning | “No pudimos cobrar el pago del {fecha}. Podés regularizar hasta el {fecha}.” | Actualizar pago | Avisá al Owner | **No** |
| Suspendida | blocking | “La suscripción está suspendida. Podés seguir consultando y exportando; no se pueden crear registros nuevos. Tus datos siguen guardados.” | Regularizar pago | Contactá al Owner | **No** |
| Vencida / cancelada | blocking | “Tu suscripción terminó el {fecha}. Tus datos están guardados.” | Volver a suscribirse | Contactá al Owner | **No** |
| Cancelación programada | info | “Tu suscripción se cancela el {fecha}. Vas a mantener el acceso hasta esa fecha.” | Reactivar | Informativo (solo `read`) | Sesión |
| Pago pendiente | info | “Estamos confirmando tu pago. Te avisamos por email cuando se acredite.” | Ver estado | — | Sesión |

**Prioridad:** suspendida/vencida > pago rechazado > pago pendiente > cancelación programada > trial por vencer.

**Reglas:**

- Las fechas y los días restantes vienen del backend; el frontend no cuenta.
- Los banners comerciales (trial, cancelación) solo se muestran a quien tiene `subscription.read`; los bloqueantes, a todos los miembros.
- Sin precio en el banner; el detalle está en la pantalla de suscripción.
- Un banner bloqueante usa `role="alert"` al aparecer; los informativos, `role="status"`.
- Si `access-status` falla, no se inventa un banner: se reintenta en segundo plano y la operación sigue. El bloqueo real lo aplica el backend.

### P13 · Paywalls contextuales

**Feature no incluida** (inline en la pantalla afectada):

```
┌──────────────────────────────────────────────────────────────────────┐
│ 🔒 Inventario no está incluido en tu plan actual.                    │
│ Está disponible en [Plan 2] en adelante.                              │
│ [Ver planes] (con read) · [Ampliar plan] (solo con manage)           │
└──────────────────────────────────────────────────────────────────────┘
```

**Límite alcanzado** (modal, con valores del servidor):

```
┌─ Límite de sucursales alcanzado ─────────────────────────────────────┐
│ Tu plan permite 3 sucursales y ya tenés 3 activas.                   │
│ Para agregar otra, ampliá tu plan.                                    │
│ [Cancelar]                                    [Ver planes]           │
└──────────────────────────────────────────────────────────────────────┘
```

**Cuenta bloqueada** (banner + modo lectura):

```
┌─ La suscripción del taller está suspendida ──────────────────────────┐
│ Podés seguir consultando y exportando tu información.                │
│ No se pueden crear registros nuevos.                                  │
│ [Regularizar pago]        (Owner)                                     │
│ [Contactá al Owner]       (otros)                                     │
└──────────────────────────────────────────────────────────────────────┘
```

**Sin permiso** (página o inline):

```
┌─ Sin permiso ────────────────────────────────────────────────────────┐
│ Tu rol no permite administrar la suscripción.                         │
│ [Volver]                                                              │
└──────────────────────────────────────────────────────────────────────┘
```

**Botón bloqueado accesible:**

```
[+ Nueva sucursal]
   aria-disabled="true" aria-describedby="limite-sucursales"
<p id="limite-sucursales">Alcanzaste el límite de 3 sucursales del plan.</p>
```

**Reglas:**

- Nunca se mezclan dos estados: si la cuenta está bloqueada, no se muestra además el paywall de límite.
- Ante falta de permiso no hay upsell, ni precio, ni “mejorá tu plan”.
- El nombre de la feature y los valores `{current, limit}` vienen del error o del backend.
- Vehículos (límite blando): el aviso no bloquea el guardado.
- Se usa `aria-disabled` (focuseable) en lugar de `disabled` nativo para que teclado y lector accedan al motivo.

---

## 6. PLATAFORMA: planes, suscripciones, pagos y auditoría

Todo el workspace PLATFORM es por permisos (§3.3). Ninguna pantalla permite editar un pago histórico, borrar una suscripción o mover dinero sin permiso de reembolso. Toda mutación exige motivo y deja evento auditable.

### 6.1 Planes

**Listado** `/platform/plans`:

```
Planes                                                    [+ Nuevo plan]
[Buscar plan…]   [Estado: Todos ▾]
┌─ Código ───── Nombre ─────── Mensual ── Anual ──── Suc. Miemb. Suscr. Estado ─┐
│ esencial       Esencial      $ XX.XXX   $ XX.XXX     1    3      12    Activo  │
│ profesional    Profesional   $ XX.XXX   $ XX.XXX     3   10      48    Activo  │
│ red            Red           $ XX.XXX   $ XX.XXX    10   30       6    Activo  │
└───────────────────────────────────────────────────────────────────────────────┘
```

Acciones por fila: **Ver**, **Editar** (`manage`), **Editar precio** (`pricing`), **Desactivar** (`manage`).

**Detalle** `/platform/plans/[id]` con tabs: General · Features · Límites · Precios · Suscripciones · Auditoría.

```
[Plan 2] Profesional                                            ● Activo
[General] [Features] [Límites] [Precios] [Suscripciones] [Auditoría]

Features
☑ Turnos          ☑ Historia          ☑ Inventario
☐ API             ☐ Reportes BI       ☐ WhatsApp

Límites
Sucursales [ 3 ]     Miembros [ 10 ]     Vehículos [ ∞ ]

[Cancelar]                                            [Guardar cambios]
```

**Modal de impacto al guardar:**

```
┌─ Guardar cambios del plan ───────────────────────────────────────────┐
│ Este plan tiene {n} suscripciones vigentes.                           │
│ Impacto informado por el servidor:                                   │
│  • Features y límites: se aplican en vivo (puede demorar 60 s).      │
│  • Precio: no cambia el período en curso; se aplica en la próxima    │
│    renovación con aviso de 30 días.                                   │
│                                                                      │
│ Motivo * [_______________________________________________]          │
│                                                                      │
│ [Cancelar]                                             [Confirmar]   │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- El texto de impacto lo entrega el backend (`affectedSubscriptions`, `priceEffect`, `featuresEffect`). La UI no decide si un cambio aplica a suscripciones existentes.
- El campo de precio solo se edita con `admin.billing.pricing`.
- Desactivar un plan no elimina suscripciones: quedan “Plan discontinuado” y se ofrece migración.
- Cada edición muestra antes/después en auditoría.
- Si el backend no informa impacto, se muestra un aviso genérico y **no** se afirma qué se aplicará.

### 6.2 Suscripciones

**Listado** `/platform/subscriptions`:

```
Suscripciones
[Buscar taller…]  [Estado: Todos ▾]  [Plan: Todos ▾]  [☑ Requiere atención]
┌─ Taller ──────────── Plan ─────── Estado ───── Período ────────── Próx. cobro ─┐
│ Taller Central      Profesional  ● Activo      01/12 → 01/01      01/01/2027   │
│ Lubricentro Norte   Esencial     ⚠ Gracia      01/12 → 01/01      01/01/2027   │
│ Mecánica Pérez      Red          ● Suspendido  01/11 → 01/12      —            │
└───────────────────────────────────────────────────────────────────────────────┘
```

Filtros: estado, plan, “requiere atención”, búsqueda por taller. Sin acciones masivas destructivas.

**Detalle** `/platform/subscriptions/[id]`:

```
Taller Central                                            [Ver taller ↗]
[Plan 2] · Mensual · ● Activo
Período: 01/12/2026 → 01/01/2027 · Próximo cobro: 01/01/2027
Trial: — · Gracia: hasta 19/12/2026
Uso: 2/3 sucursales · 8/10 miembros · 120/∞ vehículos

Acciones
[Cambiar de plan] [Extender trial] [Suspender] [Reactivar] [Reconciliar pago]

[Pagos] [Eventos] [Auditoría] [Datos del taller]
───────────────────────────────────────────────────────────────────────
12/12/2026 10:30  admin@…   Suspendió   Motivo: “Falta de pago”
11/12/2026 18:02  webhook    Pago aprobado
10/12/2026 09:14  admin@…   Cambió plan  Esencial → Profesional · Motivo: “Upgrade pedido”
```

**Reglas:**

- Las acciones disponibles dependen del estado y del permiso; no se muestran acciones imposibles (por ejemplo “Reactivar” sobre una fila terminal o “Suspender” ya suspendida).
- Toda acción manual abre el modal de §6.5 con motivo obligatorio y diff.
- El detalle no expone payloads crudos del proveedor ni datos de tarjeta.

### 6.3 Pagos

```
Pagos
[Desde] [Hasta]  [Taller]  [Estado ▾]  [Proveedor ▾]
┌─ Fecha ────── Taller ───────── Importe ── Estado ─── Proveedor ── Ref. ── Comprobante ┐
│ 12/12 10:30   Taller Central   $ XX.XXX   Aprobado   mercadopago  pre_…   [Ver]        │
│ 12/12 10:28   Taller Central   $ XX.XXX   Rechazado  mercadopago  pre_…   —            │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

Detalle normalizado: orden ↔ transacción ↔ evento ↔ comprobante. Nunca se muestra el payload del proveedor. El importe no se edita. Un reembolso o contracargo se registra como movimiento nuevo con `admin.billing.refund`, motivo y confirmación; jamás mutando la fila original.

### 6.4 Auditoría

```
Auditoría de billing
[Entidad ▾]  [Actor]  [Desde]  [Hasta]
12/12/2026 10:31 · admin@… · Suspendió suscripción · Taller Central
  Motivo: “Falta de pago”                              [Ver diff ▾]
  ┌─ Antes ──────────────── Después ────────────────┐
  │ status: active         │ status: suspended      │
  └────────────────────────┴────────────────────────┘
```

**Reglas:**

- Solo lectura: el frontend nunca escribe auditoría.
- Filtros por entidad, actor y rango de fechas; orden descendente.
- Diff expandible antes/después; si falta el motivo, se muestra como anomalía a reportar (no se oculta).
- Los datos fiscales/PII del diff se muestran según permiso, minimizados.

### 6.5 Acciones manuales: motivo, diff y confirmación

Modal estándar para cambiar plan, extender trial, suspender, reactivar, reconciliar pago, aplicar cambio inmediato o registrar reembolso:

```
┌─ Suspender suscripción ─────────────────────────────────────────────┐
│ Taller: Taller Central                                               │
│ Estado:  ● Activo        →        ● Suspendido                       │
│ Efecto: bloquea escrituras nuevas; mantiene lectura y exportación;  │
│ permite cerrar atenciones abiertas y regularizar el pago.            │
│                                                                      │
│ Motivo * (mínimo 10 caracteres)                                       │
│ [______________________________________________________]            │
│                                                                      │
│ [Cancelar]                              [Confirmar suspensión]      │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas:**

- Motivo obligatorio en **toda** acción manual; el botón de confirmar permanece deshabilitado hasta cumplir el mínimo.
- Diff antes/después y resumen de efecto; para cambio de plan, `effectiveAt` y `nextAmount` vienen del backend.
- Un submit por modal: se deshabilita al enviar y se espera la respuesta; al cerrar se refrescan datos y auditoría.
- No se ofrecen overrides ad-hoc de límites en el MVP: se cambia de plan o se extiende el trial.
- No se edita un pago ni se borra una suscripción; los reembolsos son movimientos nuevos.
- El toast se deriva de la respuesta del servidor, nunca de una suposición local.

### 6.6 Impersonación

```
┌─ Estás operando como Taller Central (impersonación) ────────────────┐
│ Las acciones de billing están deshabilitadas.                        │
│ Podés consultar; cada lectura queda auditada al actor real.          │
└──────────────────────────────────────────────────────────────────────┘
```

**Reglas (D-25):** durante impersonación se prohíben mutaciones de billing; las lecturas se permiten y se auditan atribuidas al actor real. La UI deshabilita los botones con motivo visible; no los oculta para simular que no existen.

---

## 7. Modelo de datos del frontend y contratos

### 7.1 Resolución de capacidades

```
Contexto activo (ADR-002)
  ├── permissions[]              → can('subscription.read' | 'subscription.manage' | 'admin.billing.*')
  └── workshopId / platform
GET /billing/access-status       → estado de cuenta + banners (cualquier miembro)
GET /billing/subscription       → plan, features efectivas, límites, uso, precios, attention
GET /billing/plans              → catálogo (sin trial)
                 ↓
UI: can(permission) + hasFeature(code) + access + limits/usage
```

Reglas:

- `can('subscription.manage')` decide botones de escritura; **nunca** `role === 'owner'`.
- `hasFeature(code)` decide si el módulo existe para el taller. `core_history` siempre es verdadero.
- `access` (`full` / `grace` / `read_only`) decide el modo de la pantalla; lo resuelve el backend.
- Si el backend responde un error de gating, la UI confía en el **código** (§7.5), no en inferencias.

### 7.2 Contratos API

Las rutas son una propuesta de contrato; `06` fija la semántica y los permisos. Contexto WORKSHOP con headers `X-Context-*` (ADR-002).

**Taller**

| Método y ruta | Permiso | Respuesta | Uso |
|---|---|---|---|
| `GET /billing/access-status` | WorkshopGuard (cualquier miembro) | `AccessStatus` | **Banners**, modo lectura, bloqueo visual. Sin datos comerciales. |
| `GET /billing/subscription` | `subscription.read` | `SubscriptionSummary` | Resumen, comparador, paywalls |
| `GET /billing/plans` | `subscription.read` | `PlanSummary[]` | Comparador |
| `POST /billing/contract-request` | `subscription.manage` | `{ requestId }` | P3 asistida (si existe; si no, canal de contacto) |
| `POST /billing/checkout` | `subscription.manage` + flag | `{ orderId, checkoutUrl, expiresAt, reused }` | P3 checkout |
| `GET /billing/orders/:orderId` | `subscription.manage` | `CheckoutOrderStatus` | P4 retorno verificado |
| `POST /billing/subscription/change-plan/preview` | `subscription.manage` | `ChangePlanPreview` | P5/P6 impacto y exceso |
| `POST /billing/subscription/change-plan` | `subscription.manage` | `ChangePlanResult` | P5/P6 |
| `POST /billing/subscription/cancel` | `subscription.manage` | `SubscriptionSummary` | P7 |
| `POST /billing/subscription/reactivate` | `subscription.manage` | `SubscriptionSummary` | P8 |
| `GET /billing/payments` | `subscription.read` | `Paginated<PaymentHistoryItem>` | P9 |
| `GET /billing/payments/:id/receipt` | `subscription.read` | `{ url, expiresAt }` | P9 |
| `GET /billing/billing-profile` | `subscription.read` | `BillingProfile` | P10 (MVP lectura) |
| `PUT /billing/billing-profile` | `subscription.manage` | `BillingProfile` | P10 edición (Post-MVP) |
| `GET /billing/payment-method` | `subscription.read` | `PaymentMethodSummary` | P11 (enmascarado) |
| `POST /billing/payment-method/portal-session` | `subscription.manage` | `{ url }` | P11 |

**Plataforma**

| Método y ruta | Permiso | Uso |
|---|---|---|
| `GET /admin/billing/plans` | `admin.billing.read` | Listado y detalle de planes |
| `POST /admin/billing/plans` · `PATCH /admin/billing/plans/:id` | `admin.billing.manage` (+ `pricing` para precios) | Crear/editar plan, features y límites |
| `GET /admin/billing/subscriptions` · `/:id` | `admin.billing.read` | Listado y detalle |
| `POST /admin/billing/subscriptions/:id/change-plan` | `admin.billing.manage` | Cambio de plan |
| `POST /admin/billing/subscriptions/:id/extend-trial` | `admin.billing.manage` | Extender trial |
| `POST /admin/billing/subscriptions/:id/suspend` | `admin.billing.manage` | Suspender |
| `POST /admin/billing/subscriptions/:id/reactivate` | `admin.billing.manage` | Reactivar |
| `POST /admin/billing/subscriptions/:id/apply-plan-change` | `admin.billing.manage` | Aplicar cambio inmediato sin dinero |
| `POST /admin/billing/payments/:id/reconcile` | `admin.billing.manage` | Reconciliar pago |
| `POST /admin/billing/refunds` | `admin.billing.refund` | Registrar reembolso/contracargo |
| `GET /admin/billing/payments` | `admin.billing.read` | Pagos |
| `GET /admin/billing/audit` | `admin.billing.read` | Auditoría |

Toda mutación devuelve el estado resultante (o el recurso actualizado) para refrescar sin adivinar.

### 7.3 Tipos TypeScript propuestos

```ts
// ── Capacidades y acceso ────────────────────────────────────────────────
type SubscriptionStatus =
  | 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';
type SubscriptionViewStatus = 'none' | SubscriptionStatus;
type AccessState = 'full' | 'grace' | 'read_only';   // resuelto por backend

interface AccessStatus {
  status: SubscriptionViewStatus;
  access: AccessState;
  graceEndsAt: string | null;      // ISO 8601 con offset
  accessUntil: string | null;      // instante resuelto por backend
  cancelAtPeriodEnd: boolean;      // "cancelación programada" se deriva de acá
  attention: AttentionItem[];
}

// ── Dinero, límites y uso ───────────────────────────────────────────────
interface Money { amount: string; currency: string }   // decimal string + ISO-4217

type LimitKey = 'limit.branches' | 'limit.members' | 'limit.vehicles';
type Limits = Record<LimitKey, number | null>;          // null = ilimitado
type Usage  = Record<LimitKey, number>;                 // solo "usado"

// ── Banners ─────────────────────────────────────────────────────────────
type AttentionCode =
  | 'NO_SUBSCRIPTION' | 'TRIAL_ENDING' | 'PAYMENT_FAILED' | 'PAYMENT_PENDING'
  | 'SUSPENDED' | 'EXPIRED' | 'CANCELLED_SCHEDULED';
type AttentionLevel = 'info' | 'warning' | 'blocking';
type AttentionAction =
  | 'CHOOSE_PLAN' | 'MANAGE_PAYMENT' | 'RESUME_CHECKOUT'
  | 'REACTIVATE' | 'CONTACT_SUPPORT' | null;

interface AttentionItem {
  code: AttentionCode;
  level: AttentionLevel;
  title: string;
  message: string;
  action: AttentionAction;
  // sin actionUrl (la UI mapea a rutas internas) ni dismissible
  // (la política de descarte es de UI, por sesión)
}

// ── Suscripción y planes ────────────────────────────────────────────────
interface SubscriptionSummary {
  id: string | null;
  status: SubscriptionViewStatus;
  access: AccessState;
  plan: PlanSummary | null;
  billingCycle: 'monthly' | 'yearly' | null;
  currentPeriodStart: string | null;   // instante
  currentPeriodEnd: string | null;     // instante; período [start, end)
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  accessUntil: string | null;
  cancelAtPeriodEnd: boolean;
  nextPaymentAt: string | null;
  price: Money | null;                // snapshot del período
  usage: Usage;
  limits: Limits;
  features: string[];                 // códigos efectivos; core_history siempre
  attention: AttentionItem[];
  paymentPending: boolean;
}

interface PlanFeatureItem {
  code: string;
  name: string;
  description?: string;
  included: boolean;
}

interface PlanSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  prices: { monthly: Money; yearly: Money };
  features: PlanFeatureItem[];
  limits: Limits;
  // sin isCurrent ni isRecommended: la UI compara códigos
}

// ── Checkout y cambio de plan ───────────────────────────────────────────
interface CheckoutOrderStatus {
  orderId: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled';
  paymentStatus: PaymentStatus | null;
  subscription: SubscriptionSummary | null;
}

interface ChangePlanPreview {
  planCode: string;
  effectiveAt: string;
  nextAmount: Money;
  requiresCheckout: boolean;
  excess: Array<{ resource: LimitKey; used: number; limit: number | null }>;
}

interface ChangePlanResult {
  effectiveAt: string;
  requiresCheckout: boolean;
  checkoutUrl?: string;
  summary: SubscriptionSummary;
}

// ── Pagos y comprobantes ────────────────────────────────────────────────
type PaymentStatus =
  | 'pending' | 'approved' | 'rejected' | 'refunded' | 'charged_back';

interface PaymentHistoryItem {
  id: string;
  occurredAt: string;                 // instante
  kind: 'payment' | 'refund' | 'chargeback';
  status: PaymentStatus;
  amount: Money;
  periodStart: string | null;
  periodEnd: string | null;
  planName: string | null;
  invoiceNumber: string | null;        // interno; nunca fiscal
  fiscalInvoiceNumber: string | null;  // factura A/B manual, si existe
  receiptAvailable: boolean;
}

interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ── Datos fiscales y medio de pago ──────────────────────────────────────
interface BillingProfile {
  legalName: string;
  taxId: string;
  taxCondition: string | null;
  address: string | null;
  billingEmail: string;
  source: 'workshop' | 'billing_profile';
  editable: boolean;
}

interface PaymentMethodSummary {
  provider: string;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
  isDefault: boolean;
  portalAvailable: boolean;
}

// ── Plataforma ──────────────────────────────────────────────────────────
interface PlatformSubscriptionRow {
  id: string;
  workshopId: string;
  workshopName: string;
  planCode: string;
  planName: string;
  status: SubscriptionStatus;
  cancelAtPeriodEnd: boolean;
  access: AccessState;
  currentPeriodEnd: string | null;
  nextPaymentAt: string | null;
  lastPaymentAt: string | null;
  attentionCodes: AttentionCode[];
}

interface SubscriptionEventItem {
  id: string;
  occurredAt: string;
  type: string;
  actorName: string | null;
  reason: string | null;
  fromStatus: SubscriptionStatus | null;
  toStatus: SubscriptionStatus | null;
  fromPlanCode: string | null;
  toPlanCode: string | null;
  diff: Record<string, { before: unknown; after: unknown }> | null;
}

interface BillingAuditEntry {
  id: string;
  occurredAt: string;
  actorName: string;
  action: string;
  entity: 'plan' | 'subscription' | 'payment' | 'invoice';
  entityId: string;
  reason: string | null;
  before: unknown | null;
  after: unknown | null;
}

interface PlatformSubscriptionDetail extends PlatformSubscriptionRow {
  billingCycle: 'monthly' | 'yearly';
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  usage: Usage;
  limits: Limits;
  price: Money;
  events: SubscriptionEventItem[];
}

interface PlanImpactPreview {
  affectedSubscriptions: number;
  featuresEffect: 'live' | 'next_renewal' | 'new_only' | 'unknown';
  priceEffect: 'current_period_unchanged' | 'next_renewal' | 'new_only' | 'unknown';
}

interface ManualActionInput {
  reason: string;   // mínimo 10 caracteres, validado también en backend
}
```

### 7.4 Query keys e invalidación

| Query key | Stale | Refetch on focus | Se invalida cuando |
|---|---|---|---|
| `['billing','access-status',workshopId]` | 30 s | Sí | Cambia cualquier estado de cuenta, plan, pago o contexto |
| `['billing','subscription',workshopId]` | 60 s | Sí | Cambio de plan, cancelación, reactivación, retorno de checkout |
| `['billing','plans']` | 5 min | No | El admin edita planes (solo PLATFORM) |
| `['billing','payments',workshopId,params]` | 60 s | Sí | Se confirma un pago |
| `['billing','payment-method',workshopId]` | 5 min | No | Se actualiza en el portal |
| `['billing','billing-profile',workshopId]` | 5 min | No | Se guarda el perfil |
| `['billing','order',orderId]` | 0 (polling) | No | Se detiene al estado terminal |
| `['platform','billing',…]` | 30 s | Sí | Cualquier acción manual de plataforma |

Reglas:

- Toda mutación que devuelve `SubscriptionSummary` reemplaza la caché y además invalida `access-status`.
- El retorno del checkout invalida `['billing']` y `['session']` al confirmar `paid`.
- Cambiar de contexto (ADR-002) limpia todas las cachés del contexto anterior.
- La caché de entitlements del backend puede tardar hasta 60 s: si la UI acaba de cambiar algo y aún muestra el estado anterior, muestra “Actualizando…” y ofrece reintento, sin inventar el estado nuevo.

### 7.5 Contrato de errores

| Caso | HTTP | `code` | `errors` | Estado visual |
|---|---|---|---|---|
| Sin permiso RBAC | 403 | `PERMISSION_DENIED` | `{}` | Sin permiso |
| Feature no incluida | 402 | `FEATURE_NOT_IN_PLAN` | `{ feature, planCode }` | No incluido |
| Límite duro alcanzado | 409 | `PLAN_LIMIT_REACHED` | `{ resource, limit, current }` | Límite |
| Cuenta suspendida/vencida/cancelada | 403 | `SUBSCRIPTION_ACCESS_BLOCKED` | `{ reason, accessUntil? }` | Cuenta bloqueada |
| Sesión expirada | 401 | — | — | Redirect a login conservando retorno |
| Conflicto de estado (doble submit, cambio concurrente) | 409 | código de dominio | detalle | Mensaje + refrescar datos |
| Error desconocido | 5xx / red | — | — | Error con reintento; nunca “tu pago falló” sin certeza |

```ts
interface ApiErrorBody {
  statusCode: 402 | 403 | 409;
  code:
    | 'PERMISSION_DENIED'
    | 'FEATURE_NOT_IN_PLAN'
    | 'PLAN_LIMIT_REACHED'
    | 'SUBSCRIPTION_ACCESS_BLOCKED';
  message: string;
  errors?: {
    feature?: string;
    planCode?: string;
    resource?: LimitKey;
    limit?: number | null;
    current?: number;
    reason?: 'suspended' | 'expired' | 'cancelled';
    accessUntil?: string;
  };
}

type PaywallError =
  | { kind: 'permission' }
  | { kind: 'feature'; feature: string; planCode?: string }
  | { kind: 'limit'; resource: LimitKey; current: number; limit: number | null }
  | { kind: 'account'; reason: 'suspended' | 'expired' | 'cancelled'; accessUntil?: string };
```

Reglas:

- `402` no lleva precio ni link de pago generado por el backend; la UI decide la ruta interna.
- `409` de límite siempre muestra `current` y `limit` devueltos por el servidor, no los de la pantalla.
- Un `403` de RBAC nunca se transforma en `402` ni al revés.
- Si un proxy rompe el `402`, se puede mapear a `403` con código propio en backend; la UI solo consume el contrato final.

---

## 8. Copy y comunicación

### 8.1 Reglas

- Español es-AR neutro, segunda persona (“tu taller”), sin culpa ni alarmismo.
- Fórmula: **qué pasó + qué hacer + cuándo**. La fecha y los días los envía el backend; el frontend nunca hardcodea “5 días” ni “10 días”.
- El precio se muestra solo a quien tiene `subscription.read`.
- “Comprobante” = documento interno; “factura A/B” = emisión manual fuera del sistema. Nunca se mezclan.
- No se promete: factura electrónica, prorrateo, activación instantánea, captura de tarjeta, prórroga automática.
- Los mensajes de error del backend se muestran con su código y una salida; no se reemplazan por “algo salió mal”.

### 8.2 Catálogo de copy

| Contexto | Copy | CTA |
|---|---|---|
| Feature no incluida (Owner) | “**{Feature}** no está incluida en tu plan actual. Está disponible en [Plan 2] en adelante.” | Ver planes |
| Feature no incluida (otros) | “Esta función no está disponible en el plan actual del taller. Consultá con el Owner.” | Entendido |
| Límite de sucursales (Owner) | “Alcanzaste el límite de **{n} sucursales** de tu plan. Para agregar otra, ampliá tu plan.” | Ampliar plan |
| Límite de sucursales (otros) | “El taller alcanzó el límite de sucursales de su plan. Pedile al Owner que lo amplíe.” | Entendido |
| Límite de miembros (Owner) | “Alcanzaste el límite de **{n} miembros** de tu plan. Para invitar a otra persona, ampliá tu plan.” | Ampliar plan |
| Límite de miembros (otros) | “El taller alcanzó el límite de miembros de su plan. Pedile al Owner que lo amplíe.” | Entendido |
| Límite blando de vehículos | “Estás cerca del límite de vehículos de tu plan. Podés seguir cargando vehículos: no se bloquea el alta.” | Entendido |
| Trial por vencer | “Tu prueba termina el **{fecha}**. Elegí un plan para no perder acceso.” | Elegir plan |
| Pago rechazado | “No pudimos cobrar el pago del **{fecha}**. Regularizá antes del **{fecha}** para evitar la suspensión.” | Actualizar pago |
| Suspendida | “La suscripción está **suspendida**. Podés consultar y exportar; no se pueden crear registros nuevos. Tus datos siguen guardados.” | Regularizar pago / Contactá al Owner |
| Cancelación programada | “Tu suscripción se cancela el **{fecha}**. Mantenés el acceso hasta esa fecha.” | Reactivar |
| Vencida / cancelada | “Tu suscripción terminó el **{fecha}**. Tus datos están guardados; activá un plan para seguir operando.” | Volver a suscribirse |
| Reactivada | “Tu suscripción volvió a estar activa.” | — |
| Cambio de plan | “El cambio a [Plan 3] se aplica el **{fecha}**. No hay cobro prorrateado.” | Entendido |
| Downgrade con exceso | “El cambio a [Plan 1] se aplica el **{fecha}**. No se elimina nada. Desde esa fecha no podrás crear {recurso} por encima de {n}.” | Entendido |
| Checkout confirmado | “Pago confirmado. [Plan 2] está activo.” | Ir a mi suscripción |
| Checkout pendiente | “Estamos confirmando tu pago. Puede demorar unos minutos.” | Volver a verificar |
| Checkout fallido | “No pudimos procesar el pago. Podés reintentar o cambiar el medio de pago.” | Reintentar |
| Checkout desconocido | “No pudimos verificar el estado del pago. Revisá tu suscripción antes de reintentar.” | Ver suscripción |
| Sin permiso | “Tu rol no permite administrar la suscripción.” | Volver |
| Precio snapshot vs catálogo | “El precio de tu plan actual puede diferir del catálogo.” | — |
| Comprobante interno | “Comprobante interno N.º {n}. No es comprobante fiscal.” | Descargar |
| Sin comprobante descargable | “El comprobante se envía por email a {email}.” | — |
| Datos fiscales | “La factura A/B se emite manualmente fuera del sistema.” | Ver datos |
| Impersonación | “No disponible mientras impersonás.” | — |

### 8.3 Emails y notificaciones

| Evento | In-app | Email | Destinatario |
|---|---|---|---|
| Trial por vencer | Banner | Sí (backend) | Owner |
| Pago rechazado / gracia | Banner persistente | Sí (backend) | Owner |
| Suspensión | Banner bloqueante | Sí (backend) | Owner |
| Cancelación programada | Banner | Confirmación | Owner |
| Reactivación | Toast + banner desaparece | Confirmación | Owner |
| Pago exitoso | Toast | Comprobante | Owner / email fiscal |
| Cambio de plan | Toast + resumen | Confirmación con fecha de efecto | Owner |

La cadencia y el contenido de los emails son responsabilidad de Backend/PM: la UI no los promete en copy si no están implementados. Son transaccionales (no marketing, no baja). Los links de email vuelven a `/workshop/settings/subscription` o al checkout correspondiente.

---

## 9. Accesibilidad y robustez

### 9.1 Accesibilidad

| Regla | Implementación |
|---|---|
| Nunca solo color | Ícono + texto + color en chips, banners y estados. |
| Contraste AA | Chips y banners con texto oscuro sobre ámbar; verificar cada combinación. |
| Acciones bloqueadas | `aria-disabled="true"` (focuseable) + `aria-describedby` con el motivo; tooltip accesible por teclado. |
| Diálogos | `role="dialog"`/`alertdialog` con título, focus trap, `Esc`, retorno de foco al disparador. |
| Tablas | `caption`, `th scope`, dinero alineado a la derecha con cifras tabulares. |
| Selección de plan | `fieldset`/`legend` o `radiogroup` con nombre accesible por tarjeta. |
| Features | “Incluido” / “No incluido” en texto (o `sr-only`), no solo ✓/–. |
| Polling de checkout | Región `aria-live="polite"`; foco al título al montar. |
| Banners | `role="alert"` solo para bloqueantes; `role="status"` para informativos. |
| Formularios | `label` asociado, resumen de errores, error inline con `aria-describedby`, contador para motivo mínimo. |
| Teclado | Todo accesible sin mouse; orden de tab lógico; sin trampas fuera de diálogos. |
| Movimiento | `prefers-reduced-motion` respetado. |
| Tamaño y zoom | Objetivos ≥ 44×44 px; reflow a 200% sin pérdida. |
| Idioma | `lang="es-AR"`. |

### 9.2 Formato de dinero y fechas

- **Dinero:** el backend envía `{ amount: "12345.67", currency: "ARS" }`. La UI formatea con `Intl.NumberFormat('es-AR', { style: 'currency', currency })`. Prohibido operar, redondear o hardcodear `$`/`ARS`.
- **Fechas:** instantes ISO 8601 con offset (períodos `[start, end)`). Se formatean con `Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })`. Prohibido `new Date('YYYY-MM-DD')` (corrimiento UTC) y sumar días.
- **Fecha calendario** solo para conceptos fiscales (si existieran).
- “Acceso hasta”, “gracia hasta”, “próximo cobro” se muestran formateando el instante que envía el backend; no se calcula un countdown local. Si el backend envía el mensaje con días restantes, se usa tal cual.
- Porcentajes, descuentos y prorrateos: solo si el backend los envía.

### 9.3 Robustez

| Escenario | Comportamiento |
|---|---|
| Doble submit | El CTA se deshabilita al primer clic (“Procesando…”), una sola request, se rehabilita solo ante error. |
| Timeout de checkout | “No sabemos si el pago se completó. Verificá tu suscripción antes de reintentar” + link; sin reintento automático. |
| Orden pendiente | Se reutiliza (`reused: true`); nunca se crea una segunda suscripción. |
| Retorno antes que webhook | Estado `pending` con polling acotado y botón manual; email como respaldo. |
| Carrera de límite | El segundo request recibe `409`; el modal usa `{current, limit}` del error. |
| Cambio de plan concurrente | Se muestra la respuesta del servidor; no se afirma “aplicado” sin confirmación. |
| Sesión expirada | Login y retorno a la ruta conservando `orderId`. |
| Sin conexión | Lectura desde caché; mutaciones deshabilitadas con aviso; reintento al volver. |
| 5xx | Error genérico + reintento; nunca concluir “tu pago falló”. |
| Cambio de contexto | Se limpian datos y cachés del contexto anterior (ADR-002). |
| Caché de entitlements desactualizada | “Actualizando…” + reintento; sin inventar el estado nuevo. |

### 9.4 Responsive y rendimiento

- Mobile: tarjetas de plan apiladas, CTA sticky inferior, tablas convertidas en cards, diálogos full-screen; el orden de lectura se mantiene.
- Sin layout shift: skeletons con la altura final del banner y de las tarjetas.
- El cambio de suscripción invalida queries, no re-renderiza todo el shell.
- Secciones pesadas de PLATFORM (tablas, auditoría) se cargan por ruta y se paginan en el backend.
- El polling del checkout se detiene al salir de la pantalla o alcanzar estado terminal.

---

## 10. Riesgos y decisiones

### 10.1 Riesgos

| # | Riesgo | Severidad | Mitigación de diseño | Responsable |
|---|---|---|---|---|
| R1 | Los roles de producto no coinciden con los roles sembrados | Alta | UI por capacidades; nunca hardcodear nombres de rol | FE + BE |
| R2 | `subscription.read` no asignado en el seed | Alta | Seed asigna `read`/`manage`; si falta, la sección se oculta y el banner sigue | BE |
| R3 | Contratos de billing incompletos o no implementados | Bloqueante | Contratos mínimos en §7; pantalla depende de backend | BE |
| R4 | `past_due` con gracia vencida y job de dunning demorado | Alta | `access` resuelto por backend; el guard evalúa fechas, no solo `status` | BE |
| R5 | Carrera entre retorno del checkout y webhook | Alta | Estado `pending` con polling acotado, botón manual y email de respaldo | FE + BE |
| R6 | Doble checkout / doble suscripción | Alta | Reutilización de orden pendiente e idempotencia del backend | BE + FE |
| R7 | Caché de entitlements desactualizada (60 s) | Media | Invalidación explícita; “Actualizando…” y reintento | BE + FE |
| R8 | Precio snapshot distinto del catálogo | Media | Nota en comparador; nunca se calcula la diferencia | FE |
| R9 | Moneda/IVA/prorrateo mal mostrados | Media | Solo valores del backend; `Intl`; nunca asumir ARS | FE |
| R10 | Downgrade con exceso operativo | Media | Aviso, no borrar, bloquear altas sobre el tope | FE + BE |
| R11 | Fatiga de banners/paywalls | Media | Un banner por prioridad, reglas por capacidad | FE |
| R12 | Acciones de plataforma sin trazabilidad | Alta | Motivo obligatorio, diff y auditoría visible | FE + BE |
| R13 | Billing durante impersonación | Alta | Mutaciones prohibidas; lecturas auditadas | BE + FE |
| R14 | Prometer facturación fiscal inexistente | Media | “Comprobante interno”; sin ARCA; factura A/B manual | FE + PM |
| R15 | `access-status` caído | Media | Sin banner inventado; reintento en segundo plano; la operación sigue | FE |
| R16 | Tooltip inaccesible en acciones bloqueadas | Baja | `aria-disabled` + `aria-describedby` | FE |
| R17 | Retención financiera de 10 años [HIPÓTESIS] | Baja | Confirmar con legal; la UI no muestra plazos financieros | PM + Legal |
| R18 | Abuso de trial | Media | Control de backend por taller/CUIT; la UI solo muestra el trial vigente | BE + PM |

### 10.2 Decisiones O-01…O-20 resueltas

| ID | Decisión | Resolución aprobada | Efecto en la UI |
|---|---|---|---|
| O-01 | Días de gracia | **10 días**, configurables y persistidos | Banner y fechas del backend; nunca se hardcodean días |
| O-02 | Qué se permite en suspensión | Cerrar lo abierto, bloquear lo nuevo, billing y exportación | Modo lectura + CTA de cierre en la pantalla operativa |
| O-03 | Trial | 14 días, sin tarjeta, plan trial con features de Profesional, 1 sucursal / 5 miembros | Header de trial, límites efectivos, sin tarjeta |
| O-04 | Free tier | **No en MVP** | `expired` sin features operativas; CTA a plan |
| O-05 | Manager y billing | Sí con `subscription.read`; pagar solo con `manage` | Matriz §3.2; botones de gestión solo Owner |
| O-06 | Upgrade/downgrade | Próximo período self-service; admin inmediato sin dinero; sin prorrateo | Fecha de efecto y próximo importe del backend |
| O-07 | Downgrade con exceso | Permitir con aviso, no borrar, bloquear altas excedidas | Modal P6 sin bloqueo; indicador de exceso |
| O-08 | Precio, moneda, IVA y ajuste | ARS ajustable, IVA incluido, aviso 30 días | Precio del backend; sin cálculos; nota de ajuste |
| O-09 | Facturación fiscal MVP | Comprobante interno + Factura A/B manual; sin ARCA | Copy “comprobante”; número fiscal separado |
| O-10 | Dealership | Fuera del MVP; vinculada usa el taller; standalone enterprise | Sin sección de billing en DEALERSHIP |
| O-11 | `maxVehicles` | Blando, inicial `null` (ilimitado), medidor informativo | Nunca bloquea; aviso no intrusivo |
| O-12 | Retención post-cancelación | 90 días operativos; historial permanece; financieros según ley | Copy de cancelación; sin cuenta regresiva |
| O-13 | Add-ons | Ninguno; upgrade de plan | Comparador solo con planes |
| O-14 | Nombres y precios de planes | Esencial / Profesional / Red; precio final pendiente | Nombres y precios del backend; placeholders en el doc |
| O-15 | Self-service | Híbrido: trial solo, contratación asistida; checkout post-MVP | Asistido por defecto; checkout detrás de flag |
| O-16 | Proveedor de pagos | Mercado Pago + transferencia manual | Redirect/portal hosted; sin formulario de tarjeta |
| O-17 | Descuento anual | 2 meses equivalentes (~17%) con cláusula | Solo se muestra si el backend envía ambos precios; sin % calculado |
| O-18 | Refunds | Solo admin con `admin.billing.refund` | Sin acción de reembolso en el taller |
| O-19 | Fuente de límites | `PlanFeature.limitValue` | `limits: { 'limit.*': n \| null }`; la UI no conoce columnas |
| O-20 | IVA y precio percibido | Incluido en el precio publicado, discriminado en comprobante | Copy “precio final con IVA”; detalle en comprobante |

### 10.3 Pendientes fuera de la autoridad del Frontend Tech Lead

| Tema | Por qué no se decide acá | Quién decide |
|---|---|---|
| Mapeo exacto de `admin.billing.*` a `admin`/`support` | `06` solo fija `super_admin` con todos | PM + Backend |
| Existencia de `billing_profiles` editable en MVP | Depende del modelo de datos | PM + Database |
| Confirmación legal de retención financiera | Asunción de 10 años [HIPÓTESIS] | Legal + PM |
| Endpoint de solicitud asistida | Puede no existir en MVP | Backend |
| Conteo exacto de `limit.vehicles` | La política (blando) está resuelta; el conteo es semántica de dominio | Backend + PM |
| Nombres finales de rutas | Propuesta de este documento | Backend + Frontend en implementación |
| Revisión visual, iconografía y copy final | Fuera del alcance técnico | UX/UI + PM |

---

## 11. Anexo de disensos

Disensos registrados durante el proceso. Todos quedaron resueltos por `06`; se conservan para trazabilidad. Ninguno reabre la decisión.

| Tema | Posición inicial | Resolución vigente | Estado |
|---|---|---|---|
| Downgrade con exceso | El borrador frontend lo bloqueaba hasta regularizar | Se permite con aviso; no se borra; se bloquean altas sobre el tope (O-07) | Resuelto |
| Cancelación programada | El borrador la trataba como `cancelled` con fin futuro | Es `active` + `cancelAtPeriodEnd`; `cancel_scheduled` es derivado (D-08, D-13) | Resuelto |
| Acceso en `expired` | El borrador aplicaba bloqueo duro | Lectura + exportación + billing + cierre de lo abierto; sin features (D-07, O-04) | Resuelto |
| Manager e historial de pagos | El borrador lo excluía | `subscription.read` incluye historial y comprobantes (D-22) | Resuelto |
| `attention` | El borrador metía límites y features | Solo estados de cuenta; lo demás es paywall contextual (D-24) | Resuelto |
| `isRecommended` en `PlanSummary` | El borrador lo esperaba | Eliminado: la UI compara códigos | Resuelto |
| Tipo de fechas | El borrador usaba `@db.Date` calendario | `timestamptz`; la UI formatea (D-19) | Resuelto |
| Fuente de límites | Database defendía columnas `Plan.max*`; Backend, `PlanFeature.limitValue` | `PlanFeature.limitValue` (O-19); el disenso del TL Backend quedó registrado en `06` | Resuelto |
| Duración de la gracia | Backend proponía 5 días; PM 10 | 10 días (O-01) | Resuelto |
| Precio a clientes existentes | Backend proponía snapshot permanente; PM, repricing | Precio ARS ajustable con aviso de 30 días (O-08) | Resuelto |
| Free tier | Backend proponía plan `free` de fallback | Sin free tier (O-04) | Resuelto |
| Checkout self-service en MVP | El borrador lo asumía en MVP | Asistido por defecto; checkout detrás de flag (O-15) | Resuelto |
| Entidad de cobro | Backend: `PaymentOrder`; Database: `Invoice`; Frontend: comprobantes | `Invoice` + `Payment` + `BillingWebhookEvent` (D-15) | Resuelto |
| Retención financiera | Asunción de 10 años | Sigue como [HIPÓTESIS] hasta confirmación legal | Abierto fuera de autoridad |

---

**Fin del documento.**
