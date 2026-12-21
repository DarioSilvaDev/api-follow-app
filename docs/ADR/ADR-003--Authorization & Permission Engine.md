ADR-003 — Authorization & Permission Engine
El problema

La mayoría de las aplicaciones hacen esto:

if (user.role === 'OWNER') { ... }

if (user.role === 'ADMIN') { ... }

if (user.permissions.includes('vehicle.create')) { ... }

Después de 6 meses aparecen cientos de if.

Después aparecen excepciones.

Después aparecen hacks.

Y termina siendo imposible entender por qué un usuario puede hacer algo.

Quiero evitar eso desde el primer día.

Nuestra filosofía

El sistema nunca pregunta:

¿Quién sos?

Pregunta:

¿Qué podés hacer en este contexto?

Ese cambio es enorme.

Los permisos no pertenecen al usuario

Pertenecen al Contexto Activo.

Por ejemplo:

Usuario

↓

Contexto

↓

Capabilities

↓

Caso de uso

No:

Usuario

↓

Roles

↓

If

↓

Caso de uso
Las tres capas de autorización

En nuestro sistema existen tres niveles.

Nivel 1 — Plataforma

Define si puede administrar la plataforma.

Ejemplo

SUPER_ADMIN

ADMIN

SUPPORT

USER

Estos jamás afectan al taller.

Nivel 2 — Taller

Define qué puede hacer dentro de un taller.

Ejemplo

Owner

Manager

Mechanic

Receptionist

Viewer
Nivel 3 — Plan

> Estado (2026-12-21): **no implementado**. El plan no gatea features todavía;
> ver «Estado de implementación» al final de este documento.

Esta capa me parece una de las más interesantes.

No otorga permisos.

Habilita funcionalidades.

Ejemplo:

Plan Starter

✔ Vehículos

✔ Turnos

✔ Presupuestos

✘ API

✘ Integraciones

✘ Inventario

Owner y Mechanic pueden tener permiso para usar Inventario...

Pero si el plan no lo incluye...

No existe.

Entonces...

Creo que deberíamos separar dos conceptos que hoy están mezclados en muchas aplicaciones.

Authorization

¿Qué puede hacer el usuario?

Ejemplo

vehicle.update
Feature Availability

¿La plataforma ofrece esa funcionalidad?

Ejemplo

inventory.enabled

Son dos cosas distintas.

Hoy nuestro modelo tiene
Permission

y

PlanPermission

Yo cambiaría ligeramente el enfoque.

No llamaría a eso PlanPermission.

Lo llamaría:

Feature

Porque realmente describe una capacidad del producto, no un permiso de seguridad.

Por ejemplo:

appointments

work_orders

inventory

analytics

public_profile

online_booking

api

qr_history

ai_diagnostics

Luego un plan habilita Features.

Y los Roles conceden Permisos.

Eso separa muy bien el negocio de la seguridad.

¿Implica cambiar la base de datos?

No necesariamente para el MVP.

Podemos mantener PlanPermission como está y tratarlo internamente como un catálogo de features. Si más adelante vemos que conviene renombrarlo a Feature y PlanFeature, la migración será sencilla. Lo importante hoy es separar el concepto, aunque la tabla conserve el nombre.

El motor

Yo diseñaría un componente llamado

AuthorizationEngine

Su única responsabilidad:

Construir las capacidades del contexto.

Ejemplo.

CurrentContext

↓

Role

↓

Permissions

↓

Plan

↓

Features

↓

Capabilities

Devuelve algo parecido a:

{
permissions: [

        'vehicle.create',

        'vehicle.update',

        'appointment.create'

    ],

    features: [

        'inventory',

        'appointments',

        'reports'

    ]

}
Entonces un Guard

No pregunta:

¿es Owner?

Pregunta:

¿tiene vehicle.update?

Y el caso de uso

Ni siquiera pregunta permisos.

Simplemente ejecuta.

Porque el Guard ya hizo el trabajo.

¿Y las reglas de negocio?

Acá aparece algo muy importante.

Supongamos.

Mechanic

Tiene permiso para editar una orden.

Pero solamente si:

está asignado
la orden está abierta

Eso no es autorización.

Eso es negocio.

Entonces:

Guard

↓

Permiso OK

↓

Use Case

↓

Valida reglas

↓

Ejecuta

Nunca mezclaría esas dos cosas.

El resultado final

Me gustaría que cualquier módulo del sistema funcione así:

Request

↓

Authentication

↓

Current Context

↓

Authorization Engine

↓

Guards

↓

Command

↓

Domain Rules

↓

Repository

Todos.

Sin excepción.

Eventos

Cuando algo cambia

Role Updated

↓

Authorization Cache Invalidated
Plan Changed

↓

Authorization Cache Invalidated
Workshop Member Removed

↓

Authorization Cache Invalidated
Lo que cambiaría respecto al modelo actual

Hay una decisión que me gustaría tomar ahora porque todavía estamos a tiempo.

Separar Permission de Feature

Hoy en tu esquema ambas ideas viven indirectamente bajo Permission y PlanPermission.

Creo que a largo plazo vamos a tener funcionalidades que no tienen sentido como permiso de seguridad.

Ejemplos:

IA para diagnóstico.
Portal público del taller.
API pública.
WhatsApp Business.
Integración con Mercado Pago.
Exportación avanzada.
Reportes BI.

No son acciones como vehicle.update.

Son módulos del producto.

Yo los modelaría aparte.

Por ejemplo:

Feature
PlanFeature

Y dejaría Permission exclusivamente para operaciones sobre recursos (vehicle.create, work_order.close, appointment.cancel, etc.).

Una propuesta para simplificar aún más los permisos

Después de revisar varias implementaciones de RBAC y de mirar nuevamente tu modelo, hay una idea que creo que puede convertirse en uno de los diferenciales técnicos del proyecto.

En lugar de definir permisos únicamente por módulo/recurso/acción, agregaría una cuarta dimensión: Scope.

Por ejemplo:

vehicle.read:self
vehicle.read:any

work_order.update:assigned
work_order.update:any

member.manage:branch
member.manage:workshop

Con esto evitamos crear decenas de permisos casi idénticos y ganamos mucha expresividad.

El AuthorizationEngine seguiría resolviendo qué permisos tiene el contexto, mientras que una Policy (o el propio caso de uso cuando corresponda) interpretaría el alcance (self, assigned, branch, workshop, any).

No lo implementaría en el primer sprint del MVP, pero sí dejaría el diseño preparado porque encaja muy bien con la visión de una plataforma donde un mismo usuario puede ser propietario en un taller, mecánico en otro y propietario de vehículos en su contexto personal. Cuando lleguemos a módulos como Órdenes de Trabajo, Inventario o Garantías, ese concepto de scope nos va a dar mucha flexibilidad sin multiplicar la cantidad de permisos.

---

## Estado de implementación (P1-08, 2026-12-21)

### Decisión

**El Nivel 3 (Plan → Features) NO existe en el código actual.** El plan o la
suscripción no gatean funcionalidades: la autorización se resuelve únicamente por
permisos de rol. No se implementa gating en esta tarea.

### Qué existe hoy (verificado en `development`)

- `prisma/schema.prisma` define `Plan`, `Subscription` y `PlanPermission`.
  `PlanPermission` relaciona un `Plan` con un `Permission` (no con un concepto
  separado de Feature).
- Ningún guard, resolver ni servicio lee `Plan`, `Subscription` o `PlanPermission`
  para autorizar. El único uso en `src/` es un `_count` en
  `administration/commands/delete-permission/delete-permission.handler.ts`, que
  impide borrar un permiso referenciado por un plan.
- `PermissionResolver` (`src/common/authorization/permission-resolver.service.ts`)
  compone solo permisos de roles de sistema y del rol del miembro en el contexto
  activo. No hay filtro por plan.
- No existe `Feature`/`PlanFeature`, ni un guard de features, ni eventos de cambio
  de plan/suscripción.
- El código de billing/suscripciones no forma parte de `development`; hay diseño y
  documentación en `docs/subscriptions/`.

### Consecuencia operativa

- Un permiso efectivo hoy = unión de los permisos de los roles del usuario en el
  contexto activo, sin ninguna restricción por plan.
- Mientras el Nivel 3 no exista, no debe agregarse gating ad-hoc en controllers o
  handlers: cualquier límite por plan debe implementarse en el motor de
  autorización y con una política explícita.

### Criterio para implementarlo en el futuro

1. **Separar los conceptos**: modelar `Feature`/`PlanFeature` (o tratar
   `PlanPermission` como catálogo de features) sin mezclar Feature con Permission
   de seguridad.
2. **Motor**: que la resolución de capacidades devuelva
   `{ permissions, features }` para el contexto activo.
3. **Gating**: un guard de feature (`@RequiresFeature(...)`) o la integración en
   `PermissionsGuard`, con decisión explícita y fail-closed para talleres sin
   suscripción activa (política de producto pendiente: ¿sin plan = sin features o
   plan mínimo por defecto?).
4. **Invalidación**: al cambiar plan o suscripción debe invalidarse la caché de
   permisos/capacidades (hoy no existe ese evento).
5. **Tests**: rol con permiso + plan sin feature ⇒ 403; plan con feature + rol sin
   permiso ⇒ 403; cambio de plan invalida la caché.
6. **Multi-instancia**: la caché de capacidades comparte el límite in-process
   documentado en `docs/designs/permission-cache-store.md`.
