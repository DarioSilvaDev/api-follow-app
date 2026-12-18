# HCDV â€” Decision Register

> Registro Ãºnico de decisiones de producto, dominio, arquitectura y UX que condicionan la evoluciÃ³n de Historia ClÃ­nica Digital Vehicular (HCDV).

**Estado del documento:** Activo
**Ãšltima actualizaciÃ³n:** 2026-10-09
**Producto:** Historia ClÃ­nica Digital Vehicular (HCDV)
**Alcance:** MVP y decisiones estructurales que condicionan su evoluciÃ³n

---

## 1. PropÃ³sito

Este documento mantiene el registro oficial de decisiones que afectan:

- producto y journeys;
- modelo funcional;
- dominio;
- arquitectura;
- persistencia;
- autenticaciÃ³n y autorizaciÃ³n;
- contratos Backend â†” Frontend;
- seguridad;
- evoluciÃ³n futura del sistema.

Su objetivo es evitar que decisiones importantes queden implÃ­citas en cÃ³digo, documentaciÃ³n aislada o conversaciones entre agentes.

Una decisiÃ³n registrada aquÃ­ debe ser considerada **fuente de verdad** para los agentes de desarrollo, salvo que exista posteriormente una decisiÃ³n explÃ­cita que la modifique o superseda.

---

# 2. Estados

| Estado       | Significado                                          |
| ------------ | ---------------------------------------------------- |
| `PROPOSED`   | Propuesta inicial pendiente de evaluaciÃ³n            |
| `PENDING`    | Requiere una decisiÃ³n adicional antes de implementar |
| `ACCEPTED`   | DecisiÃ³n aprobada y aplicable                        |
| `REJECTED`   | DecisiÃ³n explÃ­citamente descartada                   |
| `SUPERSEDED` | Fue reemplazada por una decisiÃ³n posterior           |

### Regla fundamental

Los agentes **NO deben implementar silenciosamente una decisiÃ³n `PENDING`**.

Si una implementaciÃ³n requiere resolver una decisiÃ³n pendiente, el agente debe:

1. identificar la decisiÃ³n;
2. explicar por quÃ© bloquea el trabajo;
3. proponer una resoluciÃ³n;
4. esperar aprobaciÃ³n cuando corresponda.

---

# 3. JerarquÃ­a de fuentes de verdad

En caso de contradicciÃ³n, utilizar el siguiente orden:

1. Decisiones `ACCEPTED` de este documento.
2. ADRs aceptados.
3. Product Blueprint / especificaciÃ³n funcional vigente.
4. Baselines tÃ©cnicos.
5. DocumentaciÃ³n de agentes.
6. CÃ³digo existente.
7. Suposiciones o convenciones.

El cÃ³digo existente **no prevalece automÃ¡ticamente** sobre una decisiÃ³n aceptada.

Cuando el cÃ³digo contradiga una decisiÃ³n aceptada, debe considerarse legacy, bug o deuda tÃ©cnica hasta determinar lo contrario.

---

# 4. Principios transversales

## 4.1 MVP pragmÃ¡tico

El MVP debe priorizar:

- claridad funcional;
- seguridad;
- consistencia de datos;
- mantenibilidad;
- velocidad de evoluciÃ³n.

No se introducen abstracciones o patrones Ãºnicamente por anticipaciÃ³n de necesidades futuras.

---

## 4.2 Modular Monolith

El backend del MVP utiliza un **modular monolith**.

No se introducen microservicios, brokers o comunicaciÃ³n distribuida salvo decisiÃ³n explÃ­cita posterior.

---

## 4.3 DDD no es requisito del MVP

El MVP no adopta DDD tÃ¡ctico como metodologÃ­a obligatoria.

Se pueden utilizar conceptos de dominio cuando aporten claridad, pero no deben introducirse:

- aggregates artificiales;
- value objects innecesarios;
- domain events complejos;
- bounded contexts formales;
- capas adicionales sin beneficio concreto.

---

## 4.4 Historial como informaciÃ³n protegida

La informaciÃ³n histÃ³rica del vehÃ­culo debe preservarse.

Las relaciones histÃ³ricas importantes utilizan `RESTRICT` cuando corresponde, evitando que eliminar una entidad actual destruya o invalide artificialmente el historial.

---

# 5. Registro de decisiones

## D-001 â€” Estrategia de autenticaciÃ³n

**Estado:** `ACCEPTED`
**Tipo:** Architecture / Security
**Prioridad:** P0

### DecisiÃ³n

Para clientes web/browser, HCDV utilizarÃ¡ **HttpOnly Cookies** como mecanismo oficial de autenticaciÃ³n.

El backend mantiene soporte para:

- `access_token` mediante cookie HttpOnly;
- `refresh_token` mediante cookie HttpOnly;
- Bearer tokens para clientes no-browser que explÃ­citamente los necesiten.

### Regla

El frontend web oficial **no debe administrar tokens de acceso mediante JavaScript**.

El flujo browser utiliza:

```text
Browser
   â†“
HttpOnly Cookies
   â†“
NestJS API
   â†“
JWT authentication
```

NextAuth puede utilizarse como mecanismo de integraciÃ³n de sesiÃ³n del frontend, pero **no reemplaza la autoridad de autenticaciÃ³n del backend**.

### Bearer

Bearer no queda eliminado del sistema.

Su uso queda destinado a:

- clientes machine-to-machine;
- integraciones;
- testing;
- futuros clientes no-browser;
- otros consumidores explÃ­citamente autorizados.

No debe utilizarse como mecanismo alternativo implÃ­cito para el frontend web.

### Implicaciones

Backend:

- mantener rotaciÃ³n de refresh tokens;
- mantener detecciÃ³n de reuse;
- revisar configuraciÃ³n de cookies;
- corregir CORS;
- activar protecciÃ³n contra abuso en login/refresh;
- eliminar configuraciÃ³n JWT obsoleta.

Frontend:

- utilizar `credentials: include`;
- no almacenar access/refresh tokens en `localStorage`;
- mantener refresh automÃ¡tico;
- documentar correctamente el flujo real.

### Seguridad

SameSite ayuda a mitigar CSRF, pero no debe considerarse la Ãºnica protecciÃ³n.

La configuraciÃ³n final debe contemplar:

- CORS explÃ­cito;
- validaciÃ³n de `Origin`/mecanismo equivalente cuando corresponda;
- polÃ­tica correcta de cookies;
- protecciÃ³n especÃ­fica de endpoints sensibles.

---

# D-002 â€” Fuente de verdad para `isVehicleOwner`

**Estado:** `ACCEPTED`
**Tipo:** Domain / Authorization / UX
**Prioridad:** P0

### DecisiÃ³n

La propiedad de un vehÃ­culo se determina exclusivamente a partir de **VehicleOwnership**.

No debe inferirse mediante:

```text
role === "user"
AND
workshopMemberships.length === 0
```

ni mediante cualquier combinaciÃ³n equivalente de roles, memberships o heurÃ­sticas de frontend.

### Regla

`VehicleOwnership` es la fuente de verdad.

El frontend puede utilizar un flag derivado como:

```text
isVehicleOwner
```

cuando sea Ãºtil para UX, pero dicho flag es una **proyecciÃ³n**, no una fuente de autorizaciÃ³n.

### AutorizaciÃ³n

Las operaciones sobre un vehÃ­culo deben evaluarse utilizando las relaciones reales:

```text
VehicleOwnership
VehicleAccess
WorkshopMembership
Platform permissions
Active Context
```

segÃºn corresponda.

### `/auth/me`

El contrato de `/auth/me` puede exponer informaciÃ³n derivada Ãºtil para la sesiÃ³n, pero **no se obliga a incluir la lista completa de vehÃ­culos/ownerships del usuario**.

La informaciÃ³n vehicle-specific debe obtenerse desde los recursos correspondientes.

Por lo tanto:

- `/auth/me` representa capacidades/contexto de sesiÃ³n;
- Vehicle endpoints representan ownership/access concreto.

### Regla de seguridad

El frontend nunca debe utilizar `isVehicleOwner` como mecanismo de autorizaciÃ³n.

La autorizaciÃ³n definitiva ocurre en backend.

### Amendment 1 â€” Contrato de sesiÃ³n (2026-09-04)

`GET /auth/me` expone:

```text
isVehicleOwner: boolean
```

como campo **requerido** del contrato, proyecciÃ³n derivada de la existencia de al menos un `VehicleOwnership` activo (`endsAt: null`), de cualquier tipo (`owner`, `co_owner`, `company`).

Reglas:

- Es proyecciÃ³n de UX/routing Ãºnicamente; **nunca** autorizaciÃ³n.
- `VehicleAccess` **no** alimenta el flag (sigue siendo ownership-based exclusivamente).
- No se agrega a la sesiÃ³n NextAuth (sesiÃ³n permanece lean).
- Es **context-independiente**: verdadero aunque el Active Context sea WORKSHOP.
- EvoluciÃ³n del contrato aditiva Ãºnicamente. `ownershipCount`/`ownershipIds` no se exponen por ahora (aditivo futuro si mobile lo requiere).
- `co_owner`/`company` alimentan el flag; los **derechos** de co-owner quedan sujetos a D-018 sin alterar necesariamente la proyecciÃ³n.

---

# D-003 â€” Identity vs User

**Estado:** `ACCEPTED`
**Tipo:** Domain / Architecture
**Prioridad:** P0

### DecisiÃ³n

El MVP **NO introduce una entidad `Identity` separada**.

Se ratifica la decisiÃ³n conceptual de ADR-001 T1:

> Durante el MVP, `User` representa tanto la cuenta autenticada como el actor del sistema.

### Implicaciones

No se migrarÃ¡n relaciones actuales desde `User` hacia una entidad `Identity`.

No se agregarÃ¡ una abstracciÃ³n paralela Ãºnicamente para anticipar escenarios futuros.

Las relaciones actuales continuarÃ¡n utilizando `User` donde corresponda.

### SeparaciÃ³n conceptual

Aunque no exista una tabla `Identity`, conceptualmente deben distinguirse:

```text
Authentication
    â†“
User / Account
    â†“
Actor
```

Esta separaciÃ³n conceptual permite evolucionar posteriormente sin forzar al MVP a implementar el modelo completo.

### Triggers para introducir Identity

La decisiÃ³n deberÃ¡ revisarse cuando aparezca una necesidad real como:

- actores sin cuenta;
- representaciÃ³n de organizaciones como actores;
- perfiles de confianza independientes de cuentas;
- integraciÃ³n multi-tenant mÃ¡s compleja;
- actores externos/API;
- relaciones histÃ³ricas que no correspondan exclusivamente a usuarios registrados.

Hasta entonces, `Identity` permanece como concepto futuro.

---

# D-004 â€” Active Context

**Estado:** `ACCEPTED`
**Tipo:** Architecture / Authorization / Product
**Prioridad:** P0

### DecisiÃ³n parcial aceptada

El concepto de **Active Context** es vÃ¡lido y debe formar parte del modelo de autorizaciÃ³n y resoluciÃ³n de recursos.

Sin embargo, la semÃ¡ntica funcional definitiva todavÃ­a depende de resolver D-019 y D-021.

### Principio

Active Context es una **dimensiÃ³n/input para autorizaciÃ³n y resoluciÃ³n de recursos**.

No es, por sÃ­ mismo, un sistema de autorizaciÃ³n.

Ejemplo:

```text
Authorization
    +
Active Context
    +
Resource
    â†“
Decision
```

### Contextos previstos

```text
PERSONAL
WORKSHOP
PLATFORM
```

Un contexto puede tener un identificador asociado:

```text
X-Context-Type: WORKSHOP
X-Context-Id: workshop-id
```

### Reglas preliminares

- El contexto explÃ­cito tiene prioridad sobre inferencias.
- Un `WORKSHOP` debe corresponder a un Workshop Membership vÃ¡lido.
- `PLATFORM` requiere privilegios de plataforma.
- `PERSONAL` representa el Ã¡mbito personal del usuario.
- Un contexto invÃ¡lido no debe degradarse silenciosamente a otro contexto.

### Pendientes

D-019 define quÃ© significa consultar vehÃ­culos bajo `WORKSHOP`.

D-021 define la relaciÃ³n entre contexto de sesiÃ³n, navegaciÃ³n y URL.

Por lo tanto, **no implementar todavÃ­a el modelo frontend definitivo de Active Context** hasta cerrar esas decisiones.

---

# D-005 â€” CareEpisode

**Estado:** `ACCEPTED`
**Tipo:** Domain / Product / Architecture
**Prioridad:** P0

### DecisiÃ³n conceptual

Se acepta la existencia de **CareEpisode** como una entidad nueva y central del dominio.

No se trata de renombrar `ServiceRecord`.

Modelo conceptual:

```text
Vehicle
   â”‚
   â””â”€â”€ CareEpisode
          â”œâ”€â”€ Diagnosis
          â”œâ”€â”€ Estimate
          â”œâ”€â”€ WorkOrder
          â””â”€â”€ ServiceRecord
```

### SemÃ¡ntica

Un `CareEpisode` representa una instancia concreta de atenciÃ³n de un vehÃ­culo.

Puede originarse mediante:

- Appointment;
- walk-in;
- otra entrada explÃ­citamente definida por el producto.

El episodio comienza cuando el vehÃ­culo es efectivamente recibido/ingresado al proceso de atenciÃ³n.

### ServiceRecord

`ServiceRecord` permanece como entidad existente.

No debe realizarse un search/replace conceptual:

```text
ServiceRecord â†’ CareEpisode
```

En el modelo objetivo:

```text
CareEpisode
    â†“
ServiceRecord
```

El ServiceRecord representa el resultado/documentaciÃ³n final de la atenciÃ³n.

### WorkOrder / Estimate

En el modelo objetivo:

```text
CareEpisode
    â”œâ”€â”€ Estimate
    â””â”€â”€ WorkOrder
```

Las relaciones legacy existentes deberÃ¡n migrarse progresivamente.

### Pendiente

El schema definitivo y lifecycle exacto quedan sujetos a:

- D-022 â€” MVP CareEpisode policies;
- D-023 â€” Appointment cancellation after CareEpisode starts.

No implementar todavÃ­a el lifecycle completo basÃ¡ndose Ãºnicamente en la propuesta inicial.

---

# D-006 â€” Repositorios

**Estado:** `ACCEPTED`
**Tipo:** Architecture

### DecisiÃ³n

Los repositories permanecen dentro de sus respectivos mÃ³dulos.

Las interfaces se exponen mediante tokens de inyecciÃ³n.

Ejemplo conceptual:

```text
Module
â”œâ”€â”€ application
â”œâ”€â”€ domain
â”œâ”€â”€ infrastructure
â”‚   â””â”€â”€ repositories
â””â”€â”€ presentation
```

No se crea un repository global transversal salvo necesidad explÃ­cita.

---

# D-007 â€” Commands y Queries

**Estado:** `ACCEPTED`
**Tipo:** Architecture

### DecisiÃ³n

El backend separarÃ¡ conceptualmente:

```text
Commands
Queries
```

No se utilizarÃ¡ `@nestjs/cqrs` para implementar esta separaciÃ³n en el MVP.

La separaciÃ³n es organizacional y semÃ¡ntica, no una obligaciÃ³n de infraestructura.

---

# D-008 â€” Domain Events / Application Events

**Estado:** `ACCEPTED`
**Tipo:** Architecture

### DecisiÃ³n

Los eventos internos del MVP utilizarÃ¡n:

```text
@nestjs/event-emitter
```

mediante `EventEmitter2`.

Los eventos representan hechos ocurridos dentro de la aplicaciÃ³n.

No se introduce Kafka, NATS, RabbitMQ u otro broker para el MVP.

---

# D-009 â€” Ownership vs Access

**Estado:** `ACCEPTED`
**Tipo:** Domain / Authorization

### DecisiÃ³n

Ownership y Access son conceptos diferentes.

```text
Ownership
    =
relaciÃ³n de propiedad sobre un vehÃ­culo

Access
    =
capacidad de operar/consultar un recurso
```

Una persona puede:

- ser owner sin pertenecer a un workshop;
- tener acceso sin ser owner;
- pertenecer a un workshop sin ser owner;
- tener mÃºltiples relaciones simultÃ¡neas.

Nunca debe inferirse:

```text
Access == Ownership
```

ni:

```text
Workshop Membership == Ownership
```

---

# D-010 â€” Workshop Membership

**Estado:** `ACCEPTED`
**Tipo:** Domain / Authorization

### DecisiÃ³n

La pertenencia de un usuario a un workshop se representa mediante **Workshop Membership**.

Membership no debe mezclarse conceptualmente con:

- ownership;
- plataforma;
- autenticaciÃ³n;
- permisos globales.

Los permisos efectivos dependen del contexto y del rol correspondiente.

---

# D-011 â€” Timeline

**Estado:** `ACCEPTED`
**Tipo:** Domain / Read Model / UX

### DecisiÃ³n

La Timeline se considera una **proyecciÃ³n de informaciÃ³n histÃ³rica**.

No es la fuente primaria de verdad.

Puede combinar informaciÃ³n proveniente de:

- CareEpisodes;
- ServiceRecords;
- WorkOrders;
- Estimates;
- otros eventos histÃ³ricos relevantes.

La Timeline no debe convertirse en un aggregate o entidad transaccional central.

---

# D-012 â€” Vehicle First

**Estado:** `ACCEPTED`
**Tipo:** Product

### DecisiÃ³n

La experiencia del producto se organiza alrededor del vehÃ­culo.

El vehÃ­culo constituye el eje principal de:

- historial;
- mantenimiento;
- atenciÃ³n;
- documentos;
- ownership;
- acceso;
- timeline.

El usuario es importante como actor, pero la unidad funcional principal del producto es el vehÃ­culo.

---

# D-013 â€” Identidad del vehÃ­culo

**Estado:** `ACCEPTED`
**Tipo:** Domain / Product

### DecisiÃ³n

El vehÃ­culo posee una identidad interna canÃ³nica.

Los identificadores externos, como:

- patente;
- VIN/chassis;
- otros identificadores,

son atributos/identificadores externos del vehÃ­culo y no deben convertirse automÃ¡ticamente en la identidad primaria interna.

La patente puede utilizarse como mecanismo de bÃºsqueda/identificaciÃ³n operativa, pero no debe asumirse que es la identidad inmutable del vehÃ­culo.

---

# D-014 â€” Historical Data Protection

**Estado:** `ACCEPTED`
**Tipo:** Data / Domain

### DecisiÃ³n

Los datos histÃ³ricos deben preservarse incluso cuando cambien las relaciones actuales.

Esto aplica especialmente a:

- ownership;
- transfers;
- service history;
- CareEpisodes;
- WorkOrders;
- Estimates;
- ServiceRecords.

Las relaciones histÃ³ricas relevantes utilizarÃ¡n `RESTRICT` cuando corresponda.

No deben introducirse cascades que destruyan silenciosamente informaciÃ³n histÃ³rica.

---

# D-015 â€” MVP como Modular Monolith

**Estado:** `ACCEPTED`
**Tipo:** Architecture

### DecisiÃ³n

El backend del MVP serÃ¡ un modular monolith construido con NestJS.

No se introducen microservicios como mecanismo de separaciÃ³n funcional.

La modularidad debe lograrse mediante lÃ­mites claros entre mÃ³dulos.

---

# D-016 â€” Refresh durante impersonation

**Estado:** `ACCEPTED`
**Tipo:** Security / Architecture
**Prioridad:** P0

### DecisiÃ³n

Durante una sesiÃ³n de impersonation, el refresh automÃ¡tico **no debe prolongar indefinidamente la impersonation**.

La sesiÃ³n impersonada tiene una duraciÃ³n limitada de:

```text
1 hora
```

Una vez expirada:

- el token impersonado deja de ser vÃ¡lido;
- no se genera automÃ¡ticamente otro token impersonado;
- el administrador debe iniciar nuevamente la impersonation si necesita continuar.

### RazÃ³n

Esto limita el tiempo de exposiciÃ³n de una sesiÃ³n privilegiada y evita convertir el refresh mechanism en una extensiÃ³n indefinida de privilegios.

El token/sesiÃ³n original del administrador permanece almacenado segÃºn el mecanismo seguro existente para permitir `stop impersonation`.

### Amendment 1 â€” Ventana absoluta y comportamiento de refresh (2026-09-04)

La impersonaciÃ³n posee una **ventana absoluta de 1 hora** (`impersonateAt + 1h`), enforced server-side contra la fila `impersonation_session` (no contra un simple JWT `exp`).

Comportamiento:

| Evento | AcciÃ³n |
|---|---|
| `impersonate` | Borra **todas** las filas previas del admin y crea una sola (mÃ¡ximo 1 impersonaciÃ³n activa por admin). Cookie access = token impersonado `expiresIn 1h`. |
| `refresh` dentro de la ventana | Re-emite token impersonado (`{sub: target, impersonated, impersonatedBy}`) con `exp = fin de la ventana absoluta`, **siempre** que `expiresAt > now` y el admin siga `active`. Rota el refresh session del admin (reuse-detection intacto). |
| `refresh` fuera de la ventana | Re-issue de token admin (sin impersonaciÃ³n). El admin debe re-impersonar. |
| `refresh` con admin no activo | `401`, sin re-issue, sin prolongaciÃ³n. |
| `stop-impersonate` | Re-firma un access token admin **fresco** (nunca devuelve el token almacenado, que puede estar vencido). Busca la fila sin filtro temporal (funciona incluso post-expiraciÃ³n). Borra la fila. Requiere admin `active`. |
| ExpiraciÃ³n natural | La fila permanece hasta el prÃ³ximo `impersonate` del admin (sin job de limpieza en MVP; limpieza oportunista). |

La ventana de 1h **nunca** se supera, sin importar el comportamiento del cliente: el servidor no re-firma mÃ¡s allÃ¡ de `expiresAt`.

Frontend:

- Snapshot de admin en `sessionStorage` incorpora `impersonatedAt` (mirror de UX, no autoridad).
- ExpiraciÃ³n â†’ pÃ¡gina explÃ­cita `/impersonation-expired` con "volver a sesiÃ³n de administrador" y "cerrar sesiÃ³n". Sin auto-restore.
- El backend expone cÃ³digo estable de expiraciÃ³n: `401` + `IMPERSONATION_EXPIRED` (ver D-025).

Mobile futuro: la impersonaciÃ³n en MVP es cookie-only (browser). Los handlers devuelven tokens transport-agnostic; el soporte mobile Bearer se implementarÃ¡ cuando exista el cliente, sin cambios de diseÃ±o estructural (limitaciÃ³n documentada).

### Amendment 2 â€” Flujo de recovery post-expiraciÃ³n (2026-09-04, Security Review)

La Security Review encontrÃ³ un **P0 de recovery**: el viaje "impersonaciÃ³n expirada â†’ volver a sesiÃ³n de administrador" estaba roto porque el cliente **no refrescaba** ante `401 IMPERSONATION_EXPIRED` (tratÃ¡ndolo como ventana cerrada) y "volver a admin" dependÃ­a de `stop-impersonate`, inalcanzable con access expirado.

Regla de producto (corrige la interpretaciÃ³n):

- El cliente refresca ante **cualquier `401`**, incluido `IMPERSONATION_EXPIRED`: dentro de la ventana el refresh es legÃ­timo y re-emite token impersonado (`impersonated: true`, D-016 A1).
- La ventana cerrada se detecta **por la respuesta del refresh**: `impersonated: false` + snapshot de admin vigente â†’ mostra `/impersonation-expired`; `401` en refresh â†’ login.
- `/impersonation-expired` â†’ "volver a sesiÃ³n de administrador" = **refresh** (obtiene token admin si la ventana cerrÃ³) y navegar a `/admin/users`; logout = cerrar sesiÃ³n. `stop-impersonate` queda para la terminaciÃ³n **dentro** de la ventana (access vÃ¡lido), no para recovery.
- El cÃ³digo `IMPERSONATION_EXPIRED` se conserva para SSR y telemetrÃ­a; no es el disparador del flujo de expiraciÃ³n.

DecisiÃ³n de seguridad asociada (Security Review P1): **eliminar la persistencia del `adminToken` en claro** en `impersonation_sessions`. Desde D-016 A1 el `stop-impersonate` re-firma token fresco y nunca reutiliza el almacenado; la columna deja de ser necesaria (drop vÃ­a migraciÃ³n â€” coordina TL/Database). La ventana y rotaciÃ³n siguen enforced server-side por la fila.

---

# D-017 â€” Bearer en producciÃ³n

**Estado:** `ACCEPTED`
**Tipo:** Security / Architecture

### DecisiÃ³n

**No se deshabilita globalmente Bearer en producciÃ³n.**

La API puede necesitar Bearer para:

- machine clients;
- integraciones;
- clientes no-browser.

Por lo tanto, no se debe implementar una regla global del tipo:

```text
production => ignore Authorization header
```

### Regla

El frontend web oficial utiliza exclusivamente cookies.

Bearer debe estar explÃ­citamente asociado a clientes no-browser autorizados.

Si en el futuro existe una necesidad fuerte de separar ambos mecanismos, se evaluarÃ¡:

- audience;
- client type;
- rutas;
- scopes;
- auth strategies independientes.

La coexistencia no debe convertirse en una vÃ­a accidental de autenticaciÃ³n para el frontend browser.

---

# D-018 â€” Co-owner rights

**Estado:** `PENDING`
**Tipo:** Product / Domain

### Problema

VehicleOwnership permite representar ownership histÃ³rico, pero todavÃ­a no se ha definido completamente:

- mÃºltiples propietarios simultÃ¡neos;
- derechos de co-owner;
- diferencia entre owner principal y co-owner;
- capacidad de transferir;
- acceso automÃ¡tico derivado de ownership.

### Pendiente

Definir las capacidades concretas de:

```text
Owner
Co-owner
Former Owner
Authorized User
```

antes de construir workflows avanzados de ownership.

---

# D-019 â€” SemÃ¡ntica de vehÃ­culos en WORKSHOP context

**Estado:** `ACCEPTED`
**Tipo:** Product / Domain

### Pregunta

Â¿QuÃ© significa:

```text
GET /vehicles
```

cuando:

```text
Active Context = WORKSHOP
```

### Opciones consideradas

1. VehÃ­culos que actualmente pertenecen explÃ­citamente al workshop.
2. VehÃ­culos derivados de historial de atenciÃ³n del workshop.
3. Una entidad explÃ­cita `WorkshopVehicle`.
4. Una combinaciÃ³n de ownership/access/history.

### RecomendaciÃ³n provisional

Para el MVP se favorece una semÃ¡ntica derivada de la relaciÃ³n histÃ³rica con el workshop, evitando introducir prematuramente una entidad `WorkshopVehicle`.

Esta recomendaciÃ³n requiere aprobaciÃ³n antes de convertirse en contrato definitivo.

---

# D-020 â€” Contexto invÃ¡lido

**Estado:** `ACCEPTED`
**Tipo:** Architecture / Security

### DecisiÃ³n

Un Active Context invÃ¡lido, inexistente o no autorizado debe producir:

```text
403 Forbidden
```

No se debe realizar fallback silencioso hacia:

```text
PERSONAL
```

ni hacia ningÃºn otro contexto.

### RazÃ³n

El fallback puede provocar:

- confusiÃ³n funcional;
- exposiciÃ³n accidental de informaciÃ³n;
- autorizaciÃ³n incorrecta;
- problemas difÃ­ciles de detectar.

Un contexto invÃ¡lido debe ser explÃ­cito y observable.

### Amendment 1 â€” ImplementaciÃ³n (2026-09-04)

ImplementaciÃ³n concreta en `ContextResolver`:

- **Header `X-Context-Type` ausente** â†’ default `PERSONAL` (no hay contexto explÃ­cito solicitado; permitido).
- **Header presente e invÃ¡lido** â†’ `403 Forbidden` duro, sin fallback. Caminos: tipo desconocido; `WORKSHOP` sin `X-Context-Id`; workshop inexistente o sin membership activa; `PLATFORM` sin rol de plataforma; `PERSONAL` con `X-Context-Id` (contrato estricto).
- **Se elimina el path-fallback** del `ContextResolver` (ninguna ruta con `ContextGuard` tiene un workshopId legÃ­timo en `:id`; solo enmascaraba ambigÃ¼edad).
- `PLATFORM` exige `systemRoleAssignment` con rol `(super_admin, admin, support)`. El rol de sistema `user` **no** califica.
- Error estÃ¡ndar para el contrato: `ForbiddenException('Invalid or unauthorized active context')`.

CoordinaciÃ³n de release (cambio breaking asociado):

- Los flujos de taller que hoy "funcionan por accidente" (IDOR) dejarÃ¡n de hacerlo. El frontend debe enviar `X-Context-Type: WORKSHOP` + `X-Context-Id` en los flujos de taller **a partir de este fix**, mediante propagaciÃ³n mÃ­nima basada en el taller actualmente seleccionado por la navegaciÃ³n (sin ContextSwitcher, sin queryKeys por contexto, sin persistencia â€” eso es parte de D-004/D-021).
- El despliegue del P0 de seguridad se coordina Backend + Frontend.

---

# D-021 â€” Session-driven vs route-driven Active Context

**Estado:** `ACCEPTED`
**Tipo:** Product / Architecture

### Problema

Debe definirse quÃ© elemento representa la autoridad del contexto activo:

```text
Session
URL
Route
Query parameter
Header
```

### Principio provisional

La navegaciÃ³n puede reflejar el contexto mediante URL, pero la URL **no debe convertirse automÃ¡ticamente en autoridad de autorizaciÃ³n**.

La arquitectura favorece:

```text
Session / explicit context
        â†“
API request
        â†“
Authorization
```

La URL puede actuar como mecanismo de navegaciÃ³n/persistencia UX.

### Decisión

Se adopta la **Opción A (sesión-driven)** como modelo de autoridad del Active Context:

- El contexto activo vive en la sesión/backend y se envía por headers `X-Context-Type` / `X-Context-Id` en cada request.
- La URL es solo navegación/persistencia UX, **nunca** autoridad de autorización.
- El backend revalida el contexto por request mediante `ContextResolver` + `ContextGuard` (contexto inválido → `403`, sin fallback silencioso a `PERSONAL`, ver D-020).
- El frontend persiste la selección UX en `sessionStorage` (clave `autentia:active-context:v1`, por pestaña, sin persistencia entre reinicios ni multi-pestaña).
- SSR/deep links: el contexto se resuelve del header de request, no de la URL; los deep links no fuerzan contexto por sí solos.
- Cookie HttpOnly: la sesión de autenticación vive en cookies HttpOnly (D-001); el contexto activo es una dimensión de autorización separada.

Esto queda registrado como `ACCEPTED`. Los puntos restantes (persistencia entre reinicios, múltiples pestañas) quedan como mejoras post-MVP sin bloquear la implementación.

### Pendiente

Definir:

- persistencia entre refresh;
- comportamiento SSR;
- deep links;
- cambio de workshop;
- logout/login;
- mÃºltiples pestaÃ±as;
- sincronizaciÃ³n frontend/backend.

### Resolución parcial del frontend (2026-10-29)

El frontend resolvió el caso de mayor impacto (pérdida de contexto en rutas
no-detalle, ej. F5 en `/vehicles/new`) con persistencia **UX** en
`sessionStorage`, sin cambiar el modelo de autoridad:

- clave versionada `autentia:active-context:v1`, payload mínimo `{type, id}`
  (`WORKSHOP` | `DEALERSHIP`); nunca datos de usuario, permisos ni tokens
  (D-001: la sesión vive en cookies HttpOnly);
- por-pestaña (muere con la pestaña): sin sincronización multi-pestaña ni
  persistencia entre reinicios del navegador;
- precedencia: ruta explícita (`/workshops/<uuid>`, `/dealerships/<uuid>`) >
  contexto persistido > PERSONAL;
- el contexto persistido se valida contra las membresías de la sesión
  (`workshopMemberships` / `dealershipMemberships` de `GET /auth/me`) en toda
  ruta bajo el layout `(dashboard)` antes de emitir `X-Context-*`; se limpia en
  logout, refresh fallido y membresía revocada;
- PERSONAL se sigue expresando como **ausencia** de headers (o
  `X-Context-Type: PERSONAL` sin id); el cliente solo emite `WORKSHOP` o
  `DEALERSHIP` acompañado de `X-Context-Id`. Valores aceptados por el backend:
  `PERSONAL` | `WORKSHOP` | `DEALERSHIP` | `PLATFORM`;
- **no es frontera de seguridad**: `ContextResolver` sigue revalidando por
  request —en todo endpoint protegido por `ContextGuard`— contra la membresía
  activa (`workshopMember` / `dealershipMember`, `status = 'active'`). Header
  ausente ⇒ PERSONAL; contexto no autorizado ⇒ `403` con
  `code: "INVALID_CONTEXT"` (`src/common/context/services/context-resolver.service.ts`,
  `src/common/exceptions/coded.exception.ts`). El storage solo recuerda la
  selección UX.

Riesgo residual aceptado (no es bypass): entre la hidratación y el primer
`GET /auth/me` la pestaña puede emitir un `X-Context-*` de una membresía ya
revocada ⇒ `403 INVALID_CONTEXT` (falso negativo de UX). Riesgo simétrico
observado: al limpiar el contexto por membresía revocada la pestaña continúa en
semántica PERSONAL y el backend no puede distinguir "sin intención de operar en
taller" de "taller revocado"; la degradación debe ser visible en la UI para no
repetir el fallo original (alta guardada en PERSONAL en silencio) y para
respetar D-020 (un contexto inválido no se degrada en silencio).

**Decisión registrada:** `ACCEPTED` (Opción A sesión-driven). Los puntos de alcance amplio (SSR/deep links, persistencia entre reinicios, múltiples pestañas, cookie HttpOnly/SEC-002) quedan como mejoras post-MVP sin bloquear la implementación.

---

# D-022 â€” MVP CareEpisode policies

**Estado:** `ACCEPTED`
**Tipo:** Product / Domain

### Debe definirse

Antes de implementar completamente CareEpisode se deben resolver:

- quiÃ©n puede crear un episodio;
- cuÃ¡ndo exactamente nace;
- si siempre requiere Appointment;
- walk-ins;
- quiÃ©n puede modificarlo;
- quÃ© significa `waiting_approval`;
- quÃ© eventos cambian su estado;
- quÃ© estados son obligatorios;
- quiÃ©n puede cerrar un episodio;
- quÃ© datos son obligatorios para cerrar;
- permisos por actor/contexto.

### Principio

CareEpisode debe representar una atenciÃ³n real del vehÃ­culo y no convertirse en un simple wrapper tÃ©cnico alrededor de las entidades existentes.

---

# D-023 â€” Appointment cancelado despuÃ©s de iniciar CareEpisode

**Estado:** `PENDING`
**Tipo:** Product / Domain

### Problema

Un Appointment puede ser cancelado despuÃ©s de que el vehÃ­culo ya haya ingresado.

La semÃ¡ntica correcta debe distinguir:

```text
Appointment
    =
reserva/intenciÃ³n de atenciÃ³n

CareEpisode
    =
atenciÃ³n efectivamente iniciada
```

### RecomendaciÃ³n provisional

Una vez creado un CareEpisode:

```text
Appointment.cancelled
```

no debe destruir ni cancelar automÃ¡ticamente:

```text
CareEpisode
```

El episodio representa un hecho operativo ya ocurrido.

El comportamiento exacto de los estados debe resolverse junto con D-022.

---

# D-024 â€” ValidaciÃ³n de acceso a recursos vehiculares (VehicleAccessService)

**Estado:** `ACCEPTED`
**Tipo:** Security / Architecture / Authorization
**Prioridad:** P0

### Contexto

VerificaciÃ³n de seguridad (2026-09-04) confirmÃ³ IDORs activos:

- `GET /maintenance/appointments/:id`, `work-orders/:id`, `estimates/:id`, `vehicles/:vehicleId/history` **no validan** ownership/access del llamador (causa raÃ­z: path-fallback del ContextResolver, corregido en D-020).
- `GET /maintenance/appointments` y `work-orders` (listados) en PERSONAL aceptan `?workshopId=` libre â†’ listados tambiÃ©n IDOR.
- `POST /vehicles/:id/mileage` no valida acceso â†’ IDOR de escritura.
- `POST /maintenance/estimates/:id/convert` sin validaciÃ³n.
- `POST /maintenance/work-orders/:id/items` sin guard de permisos.
- `GET /dashboard/super-admin` sin PermissionsGuard validado (P1).

### DecisiÃ³n

Introducir **`VehicleAccessService`** en `src/common/authorization/` como validaciÃ³n reutilizable de acceso a un vehÃ­culo, con regla de evaluaciÃ³n (corto-circuito):

```text
1. Ownership activo (vehicle_ownerships, endsAt: null)
2. VehicleAccess vigente (revokedAt: null, sin expirar)
3. Workshop membership del contexto WORKSHOP (si contexto es WORKSHOP)
4. Privilegio de plataforma (super_admin)
```

Si ninguna aplica â†’ `ForbiddenException`.

### Implicaciones

- Las rutas de lectura y escritura de maintenance validan acceso al `vehicleId` del recurso (13+ endpoints).
- Listados en contexto PERSONAL exigen `vehicleId` validado o contexto WORKSHOP; el `workshopId` del contexto **gana** sobre el del query (mismatch â†’ 403).
- `POST /vehicles/:id/mileage` incorpora validaciÃ³n de acceso (P0).
- `GET /vehicles/:id` (detalle) **permanece** con ownership/access/super_admin hasta D-019 (no se incorpora workshop-membership en este P0).
- Deuda P1 registrada: `DELETE /vehicles/:id` y `POST /vehicles/:id/access` deben exigir **ownership** (hoy un usuario con solo access puede borrar/otorgar); `GET /dashboard/super-admin` requiere PermissionsGuard.
- El P0 crea el primer scaffold de testing (jest existente; unit de ContextResolver + VehicleAccessService + integration Supertest por endpoint).

### Amendment 1 â€” Alcance mÃ­nimo exacto y regla de taller verificada (2026-09-04, desglose tÃ©cnico)

El desglose tÃ©cnico verificÃ³ la lista real de endpoints (12, no 13+ â€” `GET /maintenance/estimates/:id` no existe). Se corrigen y complementan las implicaciones:

1. **Regla 3 (workshop membership) requiere asociaciÃ³n de vehÃ­culo con el taller.** La membership activa del contexto WORKSHOP **no alcanza** para acceder a cualquier vehÃ­culo del sistema: el vehÃ­culo debe ademÃ¡s tener **al menos un registro de mantenimiento del taller** (appointment, work-order, estimate o service-record con ese `workshopId`). Sin asociaciÃ³n â†’ `ForbiddenException`. Evita sobre-exposiciÃ³n de lectura ("cualquier miembro puede leer cualquier vehÃ­culo del sistema"). Regla **provisional** sujeta a D-019; no reabre el IDOR de listados.
2. **Los creates de maintenance entran al P0.** `POST /maintenance/appointments|work-orders|estimates|service-records` deben validar acceso al `vehicleId` del DTO: en PERSONAL, ownership/access/super_admin; en WORKSHOP, membership activa **+ asociaciÃ³n** con el taller. Sin esto, un usuario autenticado podrÃ­a crear recursos sobre un vehÃ­culo ajeno y **contaminar el historial** (viola D-012/D-014). Extiende la lista de endpoints cubiertos (12 â†’ 16).
3. **Hallazgo adicional confirmado:** `POST /maintenance/estimates/:id/convert` y `POST /maintenance/work-orders/:id/items` entran al P0 como escrituras validadas con `assertVehicleAccess` (el `PermissionsGuard` del items y del dashboard super-admin permanecen deuda P1).
4. **`/vehicles/*`** (findOne, update, remove, photos, documents, history, grantAccess): reemplaza el `assertVehicleAccess` privado por el servicio en **modo estricto** (ownership/access/super_admin, sin membership), comportamiento idÃ©ntico al actual hasta D-019.

### Amendment 2 â€” Maintenance writes son exclusivos de taller (WORKSHOP-only) (2026-09-08, QA post-merge, decisiÃ³n PM confirmada)

**Amenda el punto 2 del Amendment 1** y resuelve la regresiÃ³n detectada en el QA post-merge: los `@Permissions` de taller sobre los writes de maintenance hacÃ­an que un owner en contexto PERSONAL recibiera 403 sobre su propio vehÃ­culo, contradiciendo el punto 2 del Amendment 1 (que validaba los creates en PERSONAL por ownership/access/super_admin).

**DecisiÃ³n (OpciÃ³n A):**

- El registro de atenciones/servicios (CareEpisode y sus derivados: appointments, work-orders, service-records, estimates, items, approve, convert) es actividad **del taller**. Los writes de maintenance **requieren contexto WORKSHOP** con permisos de taller (`appointment.*`, `workorder.*`, `service-record.*`, `estimate.*`).
- En contexto **PERSONAL**, los writes de maintenance estÃ¡n **denegados por diseÃ±o**: el backend responde `403 PERMISSION_DENIED` sin depender de ownership/access. Aplica tambiÃ©n a `super_admin` (debe operar desde un contexto WORKSHOP con permisos de taller registrados; no se concede privilegio de plataforma para writes de maintenance).
- El owner en PERSONAL conserva: consultas de maintenance con ownership/access, `POST /vehicles/:id/mileage`, y las operaciones de `/vehicles/*` (strict mode). Puede **consultar** el historial, pero **no crear/cancelar/convertir** atenciones desde su contexto personal.
- Frontend: en contexto PERSONAL, la UI de maintenance activo (crear, cancelar, convertir, agregar items, cambiar estado) se oculta o se presenta en modo solo-consulta, con aviso de que la gestiÃ³n requiere operar desde un taller. Backend permanece estricto (nunca se confÃ­a en la UI).
- El enforcement actual (`PermissionsGuard` + `@Permissions`) ya produce este comportamiento en la prÃ¡ctica; esta enmienda lo convierte en **decisiÃ³n explÃ­cita de producto** y elimina la contradicciÃ³n con el Amendment 1.

**Nota de implementaciÃ³n (2026-09-08, cierre de QA post-merge):**

- **Escape de seguridad corregido:** el bypass incondicional de `super_admin` en `PermissionsGuard` (lÃ­neas 56-58) hacÃ­a que un `super_admin` en contexto PERSONAL pudiera escribir maintenance si ownership/access lo permitÃ­a (el bypass se dispara antes de cargar permisos de taller). Se introdujo `WorkshopOnlyGuard` (`src/common/guards/workshop-only.guard.ts`), aplicado **antes de** `PermissionsGuard` en los **10 endpoints write** de maintenance: exige `ctx.type === 'WORKSHOP'` y lanza `ForbiddenException` (403 â†’ envelope `PERMISSION_DENIED` vÃ­a D-025) en PERSONAL/PLATFORM/contexto ausente. Los endpoints read de maintenance conservan validaciÃ³n por ownership/access.
- **Cobertura de tests:** la matriz de la OpciÃ³n A quedÃ³ cubierta en `maintenance.controller.spec.ts` (45 casos nuevos sobre esa spec; suite total 127 tests). Incluye: owner en PERSONAL â†’ 403 en writes; `super_admin` en PERSONAL â†’ 403 en writes; miembro en WORKSHOP con permiso â†’ pasa; owner en PERSONAL â†’ reads pasan.
- **UI (frontend):** en contexto PERSONAL (usuario sin membresÃ­a de taller activa) la UI de maintenance queda **solo-consulta**: se ocultan controles de create/cancel/convert/item/status y las pÃ¡ginas `/new` muestran un aviso ("La gestiÃ³n de mantenimiento requiere operar desde un taller"). La barra lateral conserva el vÃ­nculo "Mantenimiento" (decisiÃ³n PM: el owner debe poder consultar su historial; se evita ocultar navegaciÃ³n), con las vistas read-only + aviso. Un usuario con â‰¥1 membresÃ­a mantiene el comportamiento previo (contexto WORKSHOP vÃ­a fallback `workshopMembers[0]`).

---

# D-025 â€” Contrato de errores estandarizado (Error envelope)

**Estado:** `ACCEPTED`
**Tipo:** Backend Contract / Frontend / Security
**Prioridad:** P0

### DecisiÃ³n

El backend estandariza el envelope de error:

```json
{
  "statusCode": 403,
  "message": "No tenÃ©s acceso a este recurso",
  "code": "PERMISSION_DENIED",
  "errors": {}
}
```

Conjunto mÃ­nimo de cÃ³digos estables:

```text
INVALID_CREDENTIALS
SESSION_EXPIRED
IMPERSONATION_EXPIRED
PERMISSION_DENIED
INVALID_CONTEXT
NOT_FOUND
VALIDATION_ERROR
CONFLICT
INTERNAL_ERROR
```

`INTERNAL_ERROR` (500) se agrega al set como cÃ³digo **de fallback genÃ©rico** (excepciones no capturadas: envelope sin stack, log interno). No se usa como cÃ³digo de negocio; el cliente lo trata como error de servidor rethrow al error boundary.

### Reglas frontend

- **`403` nunca implica logout**: sin refresh, sin redirect a `/login`. Renderiza estado de acceso denegado.
- **`401`** es el Ãºnico cÃ³digo que dispara refresh â†’ retry â†’ redirect.
- SSR: `401` â†’ redirect `/login`; `403` â†’ `ForbiddenState`; `404` â†’ `notFound()`; 5xx â†’ error boundary.
- `code === "INVALID_CONTEXT"` queda reservado para la UX de recuperaciÃ³n de contexto cuando D-004/D-021 aterricen (diseÃ±ado ahora, implementado despuÃ©s).
- `code === "IMPERSONATION_EXPIRED"` (401) dispara la flujo `/impersonation-expired` (ver D-016).

### Mobile futuro

El envelope es portable por transporte (cookies web / Bearer mobile): el cliente dispone sobre los mismos `code`, independientemente del transporte.

---

# D-026 â€” Password reset: token hashing

**Estado:** `ACCEPTED`
**Tipo:** Security / Data
**Prioridad:** P0

### DecisiÃ³n

El token de password reset se almacena en base de datos Ãºnicamente como **hash SHA-256**, nunca en texto plano.

```text
Token en memoria/email: randomBytes(32).toString('hex')  (64 chars hex, 256 bits)
Token en BD:            SHA-256(token)                   (column token_hash)
```

### Reglas

- `PasswordReset.tokenHash` es el Ãºnico campo persistido (columna `token_hash`, unique).
- El token en claro solo existe transitoriamente en el handler y en el email enviado al usuario.
- El hash se calcula con el mismo mecanismo que `refreshToken` (`hashPasswordResetToken`).
- Aplica tambiÃ©n como patrÃ³n obligatorio para cualquier token de verificaciÃ³n futuro (p. ej. `email_verifications`), evitando reintroducir texto plano.

### Implicaciones

Database:

- MigraciÃ³n `20260909000000_hash_password_reset_token`: agrega `token_hash`, migra datos existentes con `pgcrypto` (`encode(digest(token,'sha256'),'hex')`), Ã­ndice Ãºnico, drop de `token`.

Seguridad:

- Un volcado de BD no permite usar tokens de reset.
- No se requiere cifrado reversible; el hash es suficiente porque el token tiene 256 bits de entropÃ­a.

---

# D-027 â€” Password reset: flujo seguro (revocaciÃ³n, atomicidad, lockout)

**Estado:** `ACCEPTED`
**Tipo:** Security / Product
**Prioridad:** P0

### DecisiÃ³n

El flujo de password reset incorpora las siguientes reglas de seguridad:

1. **Un solo token activo por usuario:** al crear un nuevo token de reset, se revocan (`usedAt = now`) todos los tokens previos no utilizados del usuario.
2. **Atomicidad:** la actualizaciÃ³n de la contraseÃ±a, el marcado del token como usado y la revocaciÃ³n de sesiones se ejecutan dentro de una Ãºnica transacciÃ³n (`prisma.$transaction`). No puede quedar un estado intermedio (token reutilizable o sesiones no revocadas).
3. **Limpieza de lockout:** un reset exitoso reinicia `failedAttempts = 0` y `lockedUntil = null` junto con el cambio de contraseÃ±a.
4. **RevocaciÃ³n de sesiones:** todas las sesiones activas del usuario (`revokedAt IS NULL`) se revocan al completar un reset.
5. **Token de un solo uso:** el `usedAt` se establece dentro de la misma transacciÃ³n; un token ya usado es rechazado.

### Regla

El reset de contraseÃ±a es un evento de alta seguridad: modifica credenciales, limpieza de bloqueo y sesiones de forma atÃ³mica. No puede degradarse ninguna de estas tres operaciones a un paso opcional.

### Implicaciones

Backend:

- `reset-password.handler` ejecuta todo en `$transaction`.
- `request-password-reset.handler` revoca tokens anteriores antes de crear el nuevo.

---

# D-028 â€” Reset password: link del email apunta al frontend

**Estado:** `ACCEPTED`
**Tipo:** Product / Architecture / Backend Contract
**Prioridad:** P0

### DecisiÃ³n

El email de password reset genera un link hacia la **aplicaciÃ³n frontend**, no hacia el backend API.

```text
Link en email: ${FRONTEND_URL}/reset-password?token=${token}
```

### Reglas

- Se introduce la variable de entorno `FRONTEND_URL` (URI, default `http://localhost:3000`), independiente de `API_URL`.
- El frontend consume el token desde el query param y lo elimina de la URL (`history.replaceState`) tras leerlo.
- `forgot-password` y `reset-password` son endpoints pÃºblicos (sin auth); el token es la autorizaciÃ³n del reset.

### Implicaciones

Backend:

- `mail.service.ts` usa `envs.FRONTEND_URL` para construir el link.

Frontend:

- Ruta canÃ³nica de reset: `/reset-password?token=...` (ruta pÃºblica, grupo `(auth)`).
- PÃ¡gina `forgot-password` implementa anti-enumeraciÃ³n: respuesta idÃ©ntica exista o no el email.

---

# D-029 â€” Email de confirmaciÃ³n post-reset

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

### DecisiÃ³n

Se envÃ­a un **email de confirmaciÃ³n** al usuario cuando su contraseÃ±a es restablecida exitosamente.

### Reglas

- Se emite el evento `auth.password_reset.completed` despuÃ©s de la transacciÃ³n exitosa.
- El listener `SendPasswordResetCompletedEmailListener` busca al usuario y le envÃ­a el email de notificaciÃ³n.
- Incluye advertencia de seguridad: "Si no realizaste este cambio, contacta al soporte inmediatamente".
- Un usuario inexistente (borrado entre reset y envÃ­o) no produce error ni email.

### RazÃ³n

Permite que la vÃ­ctima de un reset malicioso detecte el compromiso de su cuenta sin depender de otros canales.

---

# D-030 â€” Rate limiting diferenciado en auth pÃºblico

**Estado:** `ACCEPTED`
**Tipo:** Security / Backend Contract
**Prioridad:** P1

### DecisiÃ³n

Los endpoints pÃºblicos de recuperaciÃ³n de contraseÃ±a tienen lÃ­mites de throttling especÃ­ficos, diferenciados del throttle global:

```text
POST /auth/forgot-password   3 requests / 10 minutos por IP
POST /auth/reset-password    5 requests /  5 minutos por IP
```

`change-password` (autenticado) conserva el throttle global existente.

### ObservaciÃ³n QA registrada

Queda como deuda menor agregar el cÃ³digo `RATE_LIMITED` para HTTP 429 al catÃ¡logo D-025 (`error-codes.ts` + `statusToCode`); hoy el 429 cae en `INTERNAL_ERROR` (funcional pero engaÃ±oso para el frontend).

---

# 6. Dependency Graph

Las decisiones tienen las siguientes dependencias principales:

```text
D-001
 â”œâ”€â”€ D-016
 â””â”€â”€ D-017


D-003
 â””â”€â”€ D-002


D-002
 â””â”€â”€ D-004
       â”œâ”€â”€ D-019
       â””â”€â”€ D-021


D-005
 â”œâ”€â”€ D-022
 â””â”€â”€ D-023


D-020
  â””â”€â”€ D-024
        â””â”€â”€ D-025


D-026
  â””â”€â”€ D-027
        â””â”€â”€ D-029


D-028
  â””â”€â”€ D-030
```

---

# 7. Orden recomendado de resoluciÃ³n

## Fase 0 â€” CorrecciÃ³n inmediata (P0)

### Build blocker

Corregir:

```text
src/hooks/use-vehicles.ts
```

eliminando el import inexistente:

```text
getAuthHeaders
```

Esta correcciÃ³n no requiere una decisiÃ³n arquitectÃ³nica.

### Seguridad P0 (coordinado Backend + Frontend)

Cerrar los hallazgos de seguridad verificados:

```text
D-020  ContextResolver â†’ 403 hard, eliminar path-fallback, PLATFORM con rol
D-024  VehicleAccessService + validaciÃ³n en rutas de maintenance/record-mileage
D-025  Error envelope + 403 nunca = logout (frontend)
D-016  Refresh mantenido dentro de ventana + stop-impersonate re-firma admin
D-002  /auth/me expone isVehicleOwner (contrato de sesiÃ³n)
```

Requisito de release coordinado: el frontend envÃ­a `X-Context-Type`/`X-Context-Id` en flujos de taller (propagaciÃ³n mÃ­nima, D-020 Amendment 1). Sin este requisito, el fix de contexto romperÃ­a flujos de taller existentes.

---

## Fase 1 â€” Auth

Resolver implementaciÃ³n/documentaciÃ³n de:

```text
D-001
D-016
D-017
```

Prioridad mÃ¡xima por impacto transversal y seguridad.

---

## Fase 2 â€” Actor / Ownership

Consolidar:

```text
D-003
D-002
D-018
```

D-018 puede mantenerse pendiente si el MVP no requiere co-ownership explÃ­cito.

---

## Fase 3 â€” Active Context

Resolver:

```text
D-019
D-021
```

y luego implementar definitivamente:

```text
D-004
D-020
```

D-020 ya estÃ¡ aceptada y debe respetarse desde el comienzo.

---

## Fase 4 â€” CareEpisode

Resolver:

```text
D-022
D-023
```

y posteriormente cerrar la implementaciÃ³n derivada de:

```text
D-005
```

---

# 8. Reglas para agentes

Todos los agentes del proyecto deben seguir estas reglas.

### 8.1 No sobrescribir decisiones aceptadas

Un agente no puede modificar el comportamiento definido por una decisiÃ³n `ACCEPTED` sin:

1. registrar una nueva decisiÃ³n;
2. marcar la anterior como `SUPERSEDED` cuando corresponda;
3. documentar la razÃ³n del cambio.

---

### 8.2 No resolver silenciosamente decisiones pendientes

Una decisiÃ³n `PENDING` no debe ser convertida implÃ­citamente en una decisiÃ³n tÃ©cnica mediante cÃ³digo.

---

### 8.3 Diferenciar legacy de target architecture

El cÃ³digo existente puede no coincidir con la arquitectura objetivo.

Cuando exista contradicciÃ³n:

```text
Accepted Decision
        â†“
Target Architecture
        â†“
Migration Plan
        â†“
Legacy Code
```

No se debe adaptar la arquitectura objetivo al legacy automÃ¡ticamente.

---

### 8.4 Frontend no es autoridad de seguridad

El frontend puede ocultar:

- botones;
- rutas;
- acciones;
- elementos de navegaciÃ³n.

Pero nunca reemplaza las verificaciones backend.

---

### 8.5 No introducir abstracciones especulativas

No crear:

- Identity;
- WorkshopVehicle;
- microservicios;
- event broker;
- CQRS framework;
- aggregates formales;

solo porque podrÃ­an ser necesarios en el futuro.

Deben existir necesidades concretas y una decisiÃ³n explÃ­cita.

---

# 9. Template para nuevas decisiones

Las nuevas decisiones deben utilizar como mÃ­nimo:

```markdown
# D-XXX â€” Nombre

**Estado:** `PROPOSED`
**Tipo:** Product / Domain / Architecture / Security / Data / UX
**Prioridad:** P0 / P1 / P2

## Problema

Â¿QuÃ© problema necesita resolverse?

## Contexto

Â¿QuÃ© informaciÃ³n relevante existe?

## Opciones

### OpciÃ³n A

...

### OpciÃ³n B

...

## DecisiÃ³n

...

## Consecuencias

...

## Implicaciones

### Backend

...

### Frontend

...

### Database

...

### Security

...

## Dependencias

...

## Estado

...
```

---

# 10. Estado actual

### Accepted

```text
D-001  Auth
D-002  Vehicle ownership source of truth
D-003  Identity vs User
D-006  Repository pattern
D-007  Commands / Queries
D-008  Application events
D-009  Ownership vs Access
D-010  Workshop Membership
D-011  Timeline as projection
D-012  Vehicle First
D-013  Vehicle identity
D-014  Historical data protection
D-015  Modular Monolith
D-016  Impersonation refresh policy
D-017  Bearer production policy
D-020  Invalid Active Context â†’ 403
D-024  VehicleAccessService / access validation (P0)
D-025  Error envelope contract
D-026  Password reset token hashing
D-027  Password reset flow seguro (revocaciÃ³n, atomicidad, lockout)
D-028  Reset password link â†’ FRONTEND_URL
D-029  Email de confirmaciÃ³n post-reset
D-030  Rate limiting diferenciado en auth pÃºblico
```

### Pending

```text
D-004  Active Context final semantics
D-005  CareEpisode implementation/lifecycle
D-018  Co-owner rights
D-019  WORKSHOP vehicle semantics
D-021  Session-driven vs route-driven context
D-022  MVP CareEpisode policies
D-023  Appointment cancellation after CareEpisode
```

---

# 11. Resumen ejecutivo

El MVP queda alineado alrededor de los siguientes principios:

```text
                    HCDV
                     â”‚
                 Vehicle First
                     â”‚
              â”Œâ”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”
              â”‚             â”‚
         Ownership        Access
              â”‚             â”‚
              â””â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”˜
                     â”‚
              Active Context
                     â”‚
             â”Œâ”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”
             â”‚               â”‚
         PERSONAL         WORKSHOP
             â”‚               â”‚
             â””â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”˜
                     â”‚
                 CareEpisode
                     â”‚
          â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
          â”‚          â”‚          â”‚
      Diagnosis   Estimate   WorkOrder
                                  â”‚
                            ServiceRecord
                                  â”‚
                               Timeline
```

Y en tÃ©rminos de arquitectura:

```text
Browser
  â”‚
  â”‚ HttpOnly Cookies
  â–¼
NestJS Modular Monolith
  â”‚
  â”œâ”€â”€ Authentication
  â”œâ”€â”€ Authorization
  â”œâ”€â”€ Active Context
  â”œâ”€â”€ Vehicles
  â”œâ”€â”€ Ownership
  â”œâ”€â”€ Workshops
  â”œâ”€â”€ Appointments
  â””â”€â”€ Maintenance
          â”‚
          â””â”€â”€ CareEpisode
                â”œâ”€â”€ Diagnosis
                â”œâ”€â”€ Estimate
                â”œâ”€â”€ WorkOrder
                â””â”€â”€ ServiceRecord
  â”‚
  â–¼
PostgreSQL + Prisma
```

El registro debe permanecer deliberadamente pequeÃ±o y orientado a decisiones. Las decisiones de implementaciÃ³n menores no deben convertirse automÃ¡ticamente en entradas del Decision Register.

---

# 12. Wave P2 â€” ImplementaciÃ³n registrada (2026-09-08)

## Implementado (QA post-onda: APROBADO CON OBSERVACIONES; 0 defectos corregibles)

| Ãtem | Detalle |
| ---- | ------- |
| D-016 A2 completado | Drop de `adminToken` en claro: migraciÃ³n `prisma/migrations/20260908000000_drop_admin_token_from_impersonation_sessions` (DROP COLUMN) + schema + `impersonate.handler` ya no persiste token. `stop-impersonate` sigue re-firmando token fresco (D-016 A1). Cero lecturas residuales de DB (verificado por QA). |
| exp explÃ­cita | `login`, `refresh` (normal), `impersonate` y `stop-impersonate` firman con exp determinada; impersonaciÃ³n usa exp absoluta de la ventana de 1h. |
| Throttler | `ThrottlerModule` habilitado (envs `THROTTLE_TTL`/`THROTTLE_LIMIT` con defaults) en login, refresh, forgot/reset-password e impersonate. Sin APP_GUARD global (SPA). Sin dependencias nuevas. |
| B2 | `status` tipado a `AppointmentStatus`/`WorkOrderStatus` en maintenance. Sin cambio de contrato runtime. |
| B3 | `fileFilter` MIME en fotos (jpeg/png/webp/avif) y documentos (+pdf), consistente con `isImage` de storage. 400 â†’ envelope D-025. |
| B5 | `jwt.strategy.spec.ts` instancia la estrategia real (elimina `validatePayload` que replicaba lÃ³gica). |
| AsociaciÃ³n vehÃ­culo-taller | Appointments con `status = 'cancelled'` ya NO generan asociaciÃ³n (SQL en `assertWorkshopVehicleAccess`). |
| Dead code | Eliminado `src/common/exceptions/domain.exception.ts` (sin imports). |

VerificaciÃ³n: `tsc --noEmit` exit 0 Â· `npm test` 132 PASS Â· `npm run build` exit 0 (backend y frontend).

## DecisiÃ³n de producto aplicada

- **D-024 A1 regla 3 (asociaciÃ³n, enmienda parcial):** los appointments **cancelados no constituyen atenciÃ³n real** y por lo tanto no generan asociaciÃ³n vehÃ­culo-taller para acceso WORKSHOP.

## DECISIÃ“N DE PRODUCTO PENDIENTE â€” RESUELTA (2026-09-09, PM)

- **D-024 A1 regla 3, Amendment 3 (ACCEPTED):** los **work-orders con `status = 'cancelled'` NO generan asociaciÃ³n** vehÃ­culo-taller (mismo criterio que citas canceladas: no hubo atenciÃ³n real). Los **estimates SÃ mantienen la asociaciÃ³n de forma provisional**: representan la puerta de entrada comercial del taller con un vehÃ­culo nuevo; excluirlos romperÃ­a el journey de primer contacto (sin asociaciÃ³n previa no se puede crear el primer registro). Sujeto a revisiÃ³n con D-019 (semÃ¡ntica de WORKSHOP y "parque de clientes").
- ImplementaciÃ³n: aÃ±adir `status <> 'cancelled'` al leg de `work_orders` en `assertWorkshopVehicleAccess` (Wave P3).

## Observaciones QA post-wave (deuda menor)

- **D-025:** agregar cÃ³digo `RATE_LIMITED` para HTTP 429 (throttler) al catÃ¡logo `error-codes.ts` + `statusToCode`; hoy cae en `INTERNAL_ERROR` (funcional pero engaÃ±oso).
- **Tests faltantes:** `fileTypeFilter()`/MIME (B3) y verificaciÃ³n explÃ­cita del leg `estimates` en el test B6.
- **Entorno:** `.env` local sin `JWT_REFRESH_SECRET` (solo vive en shell del dev); recomendar agregarla a `.env`/`.env.example`.

## MigraciÃ³n requerida

- Aplicar `npm run db:deploy` en el entorno correspondiente (DROP COLUMN `admin_token`; no destructivo, no se lee desde D-016 A1).

---

# 13. IteraciÃ³n registrada (2026-09-09): Flujo completo de Reset Password (D-026 a D-030)

## Objetivo

Completar el flujo de reset password de extremo a extremo: seguridad del token, atomicidad, emails funcionales, frontend operativo y pruebas automatizadas. Las decisiones de producto asociadas son D-026 a D-030.

## Implementado

### Backend â€” Seguridad

| Ãtem | Detalle |
| ---- | ------- |
| D-026 | `PasswordReset.token` (texto plano) â†’ `tokenHash` (SHA-256). MigraciÃ³n `20260909000000_hash_password_reset_token` (add `token_hash`, `pgcrypto`, migrar datos, Ã­ndice Ãºnico, drop `token`). Aplicada en dev. |
| D-027 | `reset-password.handler` con `prisma.$transaction`: update credential (`passwordHash`, `passwordChangedAt`, `failedAttempts=0`, `lockedUntil=null`) + mark token used + revoke sesiones activas. Error unificado `401 'Enlace invÃ¡lido o expirado'`. |
| D-027 | `request-password-reset.handler` revoca tokens previos no usados antes de crear el nuevo; token generado con `randomBytes(32).toString('hex')`. |
| D-030 | Throttling diferenciado: `forgot-password` `@Throttle` 3/10min, `reset-password` 5/5min. |

### Backend â€” Funcional

| Ãtem | Detalle |
| ---- | ------- |
| D-028 | `FRONTEND_URL` en `envs` (URI, default `http://localhost:3000`). `mail.service.sendPasswordResetEmail` construye link `FRONTEND_URL/reset-password?token=...` en lugar de apuntar al backend. |
| D-029 | Nuevo evento `PasswordResetCompletedEvent` (`auth.password_reset.completed`) emitido tras transacciÃ³n exitosa + listener que envÃ­a email de confirmaciÃ³n. |
| Contratos | `forgotPassword`/`resetPassword`/`changePassword` retornan `{ message }`. `ResetPasswordDto` con `@MaxLength(100)` (consistente con change/register). Mensajes de error unificados en espaÃ±ol para el flujo de reset. |

### Frontend (creado desde cero en `frontend/`)

| Ãtem | Detalle |
| ---- | ------- |
| Stack | Next.js 15+ (App Router) + TypeScript strict + Tailwind CSS 4 + shadcn/ui (Base UI) + ky + React Hook Form + Zod + TanStack Query. |
| PÃ¡gina | `/forgot-password` â€” email + Zod; estado success siempre idÃ©ntico (anti-enumeraciÃ³n); maneja 429. |
| PÃ¡gina | `/reset-password` â€” token desde query param, eliminado de la URL con `replaceState`; password + confirmaciÃ³n; 401 â†’ enlace expirado; success â†’ auto-redirect 3s a `/login`. |
| PÃ¡gina | `/login` (stub funcional) y `/profile` (change-password: current + new + confirm, validaciones Zod, 401 â†’ contraseÃ±a actual incorrecta). |
| Componentes | `PasswordInput` (toggle mostrar/ocultar), Card/Button/Input/Label (shadcn). `authApi` (ky) + hooks `useForgotPassword`/`useResetPassword`/`useChangePassword`. |

### Tests (backend)

| Suite | Resultado |
| ----- | --------- |
| `request-password-reset.handler.spec.ts` | 6 tests (email inexistente, revocaciÃ³n previa, token 64 hex, evento, expiraciÃ³n 1h) |
| `reset-password.handler.spec.ts` | 9 tests (invÃ¡lido/usado/expirado, transacciÃ³n, failedAttempts reset, evento, bcrypt rounds) |
| `send-password-reset-completed-email.listener.spec.ts` | 2 tests (usuario existe/no existe) |

VerificaciÃ³n global: `npm test` â†’ **17 suites / 165 tests PASS** Â· `tsc --noEmit` exit 0 Â· backend `npm run build` exit 0 Â· frontend `npm run build` exit 0 (6 rutas generadas).

## Decisiones de producto aplicadas

- **Ruta canÃ³nica frontend de reset:** `/reset-password?token=...` (grupo pÃºblico `(auth)`).
- **Comportamiento post-reset:** revocaciÃ³n total de sesiones + email de confirmaciÃ³n + limpieza de lockout (regla D-027).
- **Idioma:** mensajes de error del flujo en espaÃ±ol (consistente con el email).

## Observaciones / deuda registrada

- **D-025 (deuda previa):** agregar cÃ³digo `RATE_LIMITED` para 429 al catÃ¡logo `error-codes.ts` + `statusToCode` (hoy cae en `INTERNAL_ERROR`).
- **Limpieza de tokens expirados/usados:** no se introdujo cron en MVP (requerirÃ­a `@nestjs/schedule`). MitigaciÃ³n actual: cada nuevo request revoca tokens previos (D-027). Se recomienda revisar cuando la tabla crezca o con decisiÃ³n de arquitectura explÃ­cita.
- **Filas huÃ©rfanas en `_prisma_migrations`:** 2 entradas fallidas de `20260904000000_remove_refresh_token_field_from_user_session` (finished_at NULL) detectadas por Database agent; inofensivas, pueden causar prompt de reset en `prisma migrate dev`. Limpieza opcional documentada: DELETE de esas filas.
- **Login stub y auth real:** ~~el frontend tiene login stub funcional (guarda `access_token` en `localStorage`)~~ **RESUELTO en iteraciÃ³n SecciÃ³n 14** (2026-09-09): el stub fue reemplazado por auth real con cookies HttpOnly (D-001), AuthProvider, refresh automÃ¡tico y protecciÃ³n de rutas vÃ­a `proxy.ts` (Next.js 16).
- **CoordinaciÃ³n backend/frontend pendiente:** el frontend debe exigir `FRONTEND_URL`/`NEXT_PUBLIC_API_URL` en cada entorno; documentado en `frontend/.env.example`.

---

# 14. IteraciÃ³n registrada (2026-09-09): Auth real del frontend (D-001 sin violaciones)

## Objetivo

Eliminar el login stub del frontend (que violaba D-001 guardando `access_token` en `localStorage`) e implementar autenticaciÃ³n real de extremo a extremo: login/registro/verificaciÃ³n de email funcionales, sesiÃ³n persistente vÃ­a cookies HttpOnly, refresh automÃ¡tico del access token, logout y protecciÃ³n de rutas.

## Spec

- `docs/specs/frontend-auth-flow.md` â€” aprobada por PM (RF-1 a RF-10).

## Implementado (frontend)

| Ãtem | Detalle |
| ---- | ------- |
| D-001 | `src/providers/auth-provider.tsx` â€” AuthProvider con `status: loading/authenticated/unauthenticated`, `user: SessionUser`, `refreshSession`, `clearSession`. Bootstrap con `GET /auth/me` al montar. |
| D-001 | `src/lib/api.ts` â€” `authApi.login/logout/me/register/verifyEmail` + estrategia de refresh automÃ¡tico: ky `beforeRetry` (401 â†’ `POST /auth/refresh` â†’ reintento mÃ¡x. 1; refrescos concurrentes coordinados; endpoints pÃºblicos excluidos del refresh). |
| D-001 | `src/app/(auth)/login/page.tsx` â€” reescrito: **sin localStorage**, cookies HttpOnly, redirect respeta `?next=` con protecciÃ³n anti open-redirect. |
| Registro | `src/app/(auth)/register/page.tsx` â€” firstName/lastName/email/password/confirm, Zod, success â†’ pantalla "Revisa tu email". |
| VerificaciÃ³n | `src/app/(auth)/verify-email/page.tsx` â€” `GET /auth/verify-email?token=...`, estados loading/success/error. |
| Rutas | `src/proxy.ts` (convenciÃ³n Next.js 16: middleware â†’ proxy) â€” protecciÃ³n `/dashboard` y `/profile` (sin cookie `access_token` â†’ `/login?next=`); `/login` y `/register` con cookie â†’ `/dashboard`. Matcher excluye API/static/favicon. |
| Layout | `src/app/(dashboard)/layout.tsx` â€” header HCDV con UserNav (avatar inicial + logout); si sesiÃ³n expira â†’ redirect `/login?next=`. |
| Dashboard | `src/app/(dashboard)/dashboard/page.tsx` â€” home mÃ­nima: saludo, email, roles, propietario, talleres. |
| Tipos | `src/types/auth.ts` â€” `SessionUser` (contrato `GET /auth/me`). |

## Decisions tÃ©cnicas del Tech Lead

- **Next.js 16**: `middleware.ts` renombrado a `proxy.ts` (convenciÃ³n oficial de la versiÃ³n instalada, verificada en `node_modules/next/dist/docs`).
- **Sin next-auth**: con D-001 (cookies HttpOnly del backend) un AuthProvider ligero + ky es suficiente; next-auth agregarÃ­a complejidad sin valor (decisiÃ³n de implementaciÃ³n dentro de la autoridad del Tech Lead; alineada con `frontend-auth-flow.md` secciÃ³n 9).
- **Refresh**: ky `beforeRetry` con flag global para no duplicar refrescos concurrentes y exclusiÃ³n de endpoints pÃºblicos.

## VerificaciÃ³n

- `npm run build` â†’ exit 0 (Next.js 16.3.4, Turbopack): 9 rutas generadas + `Æ’ Proxy (Middleware)`.
- Rutas: `/`, `/_not-found`, `/dashboard`, `/forgot-password`, `/login`, `/profile`, `/register`, `/reset-password`, `/verify-email`.

## Observaciones / deuda registrada

- **Pruebas E2E pendientes:** no hay test runner de frontend configurado (deuda conocida). El flujo completo (login con cookies en dev localhost:3000 â†” backend:3001) requiere verificaciÃ³n manual o script E2E; CORS + credentials ya estÃ¡n habilitados en backend.
- **Contrato `/auth/me` a confirmar:** el campo `workshopMemberships` y `roles` fueron tipados en `SessionUser` segÃºn el handler backend; confirmar con Backend Tech Lead antes de construir UI dependiente (p. ej. `/profile` avanzado).
- **Splash global:** AuthProvider muestra splash de carga en toda la app mientras resuelve sesiÃ³n; correcto para evitar flash en pÃ¡ginas autenticadas.
- **Registro no auto-login:** deliberado (verificar email primero); coherente con backend.
- **Deuda previa sin cambios:** RATE_LIMITED para 429 (`error-codes.ts`), cron limpieza de tokens, filas huÃ©rfanas en `_prisma_migrations`, evidente en SecciÃ³n 13.

---

# 15. Registro (2026-09-09): Backend E2E auth + config CORS/FRONTEND_URL (cierre de iteraciÃ³n D-001)

## Objetivo

Cerrar la iteraciÃ³n de auth real del frontend (SecciÃ³n 14) validando el backend de extremo a extremo y documentando la configuraciÃ³n de orÃ­genes. Sin cambios de producto.

## DecisiÃ³n de configuraciÃ³n (Tech Lead)

- **`CORS_ORIGIN`** en `.env.example` pasa de `*` a `http://localhost:3000`. Con `cors.credentials: true` (cookies HttpOnly, D-001) el browser rechaza `*` + credentials; el origen debe ser el real (lista separada por comas permitida). Resuelve el hardening pendiente anotado en `DECISION-PROPOSALS.md` (D-001).
- **`FRONTEND_URL`** agregado a `.env.example` (`http://localhost:3000`, URI validada por Joi). Ya existÃ­a en `src/config/envs.ts` (D-028); el ejemplo del entorno no lo reflejaba. El `.env` local ya tenÃ­a `CORS_ORIGIN=http://localhost:3000` (verificado, sin cambios).
- ImplementaciÃ³n: `.env.example` â€” 2 lÃ­neas de comentario + 1 valor cambiado + bloque nuevo `FRONTEND_URL`. Sin secretos.

## VerificaciÃ³n E2E backend (evidencia registrada)

Backend build + start (`node dist/main.js`, `npm run build` exit 0) sobre PostgreSQL local (50 usuarios seed). Matriz completa en el reporte de cierre del Backend Tech Lead (este Ã­tem). Resumen:

- `POST /api/auth/register` â†’ 201 `{ user }`, sin Set-Cookie (no auto-login). Duplicado â†’ 401 `SESSION_EXPIRED` (no 409 â€” comportamiento existente, ver observaciones).
- `POST /api/auth/login` â†’ 201 + `Set-Cookie access_token` (HttpOnly, SameSite=Lax, Max-Age=1500) + `refresh_token` (HttpOnly, SameSite=Strict, Max-Age=604800); body `{ user }` sin tokens. CORS verificado: `Access-Control-Allow-Origin: http://localhost:3000` + `Access-Control-Allow-Credentials: true`.
- `GET /api/auth/me` â†’ 200 con `{ id, email, firstName, lastName, avatarUrl, language, status, isVehicleOwner, roles[], workshopMemberships[] }` â€” payload coincide con `SessionUser` del frontend (excepto `roles[].type` vs `roles[].code`, ver observaciones).
- `POST /api/auth/refresh` â†’ 201, cookies rotadas (nuevo `refresh_token`), body `{ success: true, impersonated: false }`.
- `POST /api/auth/logout` â†’ 201 `{ message }`, cookies limpiadas (`Max-Age=0`); `/auth/me` posterior â†’ 401 `SESSION_EXPIRED`.
- `POST /api/auth/forgot-password` (email desconocido) â†’ 201 con mensaje fijo anti-enumeraciÃ³n; 4Âº intento â†’ 429 `RATE_LIMITED` (mapeo D-025 confirmado).
- `POST /api/auth/reset-password` (token invÃ¡lido) â†’ 401 `'Enlace invÃ¡lido o expirado'`.
- `GET /api/auth/verify-email?token=...` â†’ 400 `VALIDATION_ERROR` (token no UUID) / 404 `NOT_FOUND 'Token invÃ¡lido'` (UUID inexistente).
- Tests unitarios auth: 6 suites / 37 tests PASS.

## Decisiones de producto aceptadas en el cierre (2026-09-09)

> **Estado: TODAS IMPLEMENTADAS Y VERIFICADAS** (2026-09-09) â€” ver "Cierre de implementaciÃ³n" al final de esta secciÃ³n.

### D-031 â€” Contrato `roles` en `/auth/me`: el backend es la fuente de verdad

- **DecisiÃ³n:** `GET /auth/me` devuelve `roles[]: { id, type, name, permissions[] }`. El frontend `SessionUser.roles[]` se corrige a ese contrato (`type` en lugar de `code`, + `permissions` opcional).
- **RazÃ³n:** el handler y `RoleDto` del backend usan `type` en toda la aplicaciÃ³n; no hay contrato anterior que defina `code`. Frontend debe tipar el payload real.
- **Impacto:** cambio localizado en `frontend/src/types/auth.ts`. Runtime actualmente OK (solo se consume `name`).
- **Alternativas descartadas:** renombrar el campo backend a `code` (cambio breaking sin necesidad real).

### D-032 â€” Register duplicado â†’ 409 `CONFLICT`

- **DecisiÃ³n:** `POST /auth/register` con email ya registrado debe responder **409** con cÃ³digo `CONFLICT` y mensaje claro ("Ya existe una cuenta con este email").
- **RazÃ³n:** 401 `SESSION_EXPIRED` es semÃ¡nticamente incorrecto para un registro duplicado (no es un problema de credenciales); la UI de register ya mapea 409 (cÃ³digo D-025).
- **Impacto:** cambio en el handler de register + tests. Revisar que no rompa el flujo de login.
- **Alternativas descartadas:** mantener 401 (contradice semÃ¡ntica y la UI existente); usar 400 (confunde validaciÃ³n).

### D-033 â€” Limpieza oportunista de tokens de reset expirados/usados (OpciÃ³n A)

- **DecisiÃ³n:** en `request-password-reset`, ademÃ¡s de la revocaciÃ³n previa (D-027), ejecutar `DELETE` oportunista de tokens `usedAt IS NOT NULL OR expiresAt < now` del mismo usuario.
- **RazÃ³n:** mantiene la higiene de `password_resets` sin introducir cron ni dependencia nueva (`@nestjs/schedule`); el endpoint ya estÃ¡ throttled (3/10min), volumen acotado.
- **Impacto:** ~3 lÃ­neas en handler/repository + tests. Cero impacto en contratos.
- **Alternativas descartadas:** `@nestjs/schedule` + cron (dependencia nueva sin necesidad real en MVP â€” rechazada por ahora; revisar cuando la tabla crezca o en staging pre-producciÃ³n); no limpiar (aceptable a corto plazo pero deja la deuda).

### D-034 â€” Email de verificaciÃ³n de cuenta â†’ journey frontend

- **DecisiÃ³n:** el email de verificaciÃ³n de cuenta debe apuntar a `FRONTEND_URL/verify-email?token=...` (pÃ¡gina frontend), no directamente al endpoint backend.
- **RazÃ³n:** consistencia con D-028 (reset ya usa `FRONTEND_URL`); el frontend ya tiene la pÃ¡gina `/verify-email` con UX completa; evitar mostrar texto/JSON del backend al usuario.
- **Impacto:** cambio en `mail.service` (build link con `FRONTEND_URL`) + tests. El endpoint `GET /auth/verify-email` permanece como API consumida por la pÃ¡gina.

### Decisiones menores (aceptadas, sin cambio de cÃ³digo)

- **Status 201 vs 200 en POST:** se documenta en specs que los POST responden 201 (default NestJS). No se agrega `@HttpCode(200)` â€” el frontend maneja cualquier 2xx y el costo de alinear no aporta valor.
- **Mensaje 429 crudo** (`"ThrottlerException: Too Many Requests"`): cosmÃ©tico; el frontend mapea por `code: RATE_LIMITED`, no por mensaje. Se acepta como deuda menor.
- **Drift seedâ†’DB (roles/permissions):** el rol `user` en DB tiene 13 permissions vs `systemRolePermissions.user = []` en seed. Deuda de mantenimiento de seed, fuera del scope de auth.
- **`verify-email` exige token UUID:** comportamiento razonable y ya documentado en el journey.

## Cierre de implementaciÃ³n (2026-09-09)

| DecisiÃ³n | Estado | ImplementaciÃ³n |
| -------- | ------ | -------------- |
| D-031 | âœ… Implementada | `frontend/src/types/auth.ts` â†’ `roles: Array<{ id; type; name; permissions? }>`. Sin referencias residuales a `roles.code`. Frontend build exit 0 + 19 tests PASS. |
| D-032 | âœ… Implementada | `register.handler.ts` â†’ `ConflictException('Ya existe una cuenta con este email')`. `statusToCode` ya mapeaba 409â†’CONFLICT. Nuevo spec: `register.handler.spec.ts` (3 tests). Login intacto (401 INVALID_CREDENTIALS). |
| D-033 | âœ… Implementada | `AuthRepository.deleteCleanupPasswordResets(userId)` + `prisma-auth.repository` (DELETE `usedAt != null OR expiresAt < now`). Orden en handler: revoke â†’ delete â†’ create. Spec actualizado (+2 tests). Sin `@nestjs/schedule`. |
| D-034 | âœ… Implementada | `mail.service.sendVerificationEmail` â†’ link `${FRONTEND_URL}/verify-email?token=...`. Cubre register y resend-verification (mismo evento). Nuevo spec: `mail.service.spec.ts` (3 tests; protege tambiÃ©n D-028). |
| Menores | âœ… Aceptadas | Spec `frontend-auth-flow.md` documenta 201 (POST), D-032 (409), D-031 (roles.type). Mensaje 429 crudo y drift seedâ†’DB registrados como deuda menor. |

VerificaciÃ³n global: `npm test` â†’ **19 suites / 173 tests PASS** (165 previos + 8 nuevos) Â· backend `npm run build` exit 0 Â· frontend `npm run build` exit 0 + `npm test` 19 tests PASS Â· limpieza de migraciones huÃ©rfanas ejecutada (Database) Â· E2E backend con backend real verificado (Backend Tech Lead).

---

# 16. Registro (2026-09-09): F-010 Registrar VehÃ­culo end-to-end (D-035..D-038)

# 22. Registro (2026-09-11): F-020 Crear CareEpisode desde taller end-to-end (D-056..D-061)

## Objetivo

Completar el journey F-010 de extremo a extremo (features.md Fase 1): el propietario registra su vehÃ­culo desde el frontend, el vehÃ­culo queda asociado como owner (VehicleOwnership) y aparece en "Mis vehÃ­culos". El backend ya exponÃ­a el alta; el trabajo real fue el journey frontend + ajustes menores de robustez backend.

## Spec

- `docs/specs/vehicle-register-flow.md` â€” aprobada por PM con las 4 decisiones confirmadas.

## Decisiones de producto aceptadas en el cierre (2026-09-09)

> **Estado: TODAS APROBADAS POR PM; IMPLEMENTADAS** â€” ver "Cierre de implementaciÃ³n" al final de esta secciÃ³n.

### D-035 â€” Registro de vehÃ­culo solo en contexto PERSONAL (MVP)

- **DecisiÃ³n:** el alta de vehÃ­culo se asocia al `user.id` autenticado como owner; solo aplica en contexto PERSONAL en MVP. Los miembros de taller (WORKSHOP) **no** registran vehÃ­culos en esta iteraciÃ³n (post-MVP). El frontend no envÃ­a `X-Context-Type` en estas llamadas (default PERSONAL, D-020 A1).
- **RazÃ³n:** "el taller no es propietario del vehÃ­culo por registrar una atenciÃ³n"; el alta es un acto de propiedad. Evita abrir la semÃ¡ntica WORKSHOP sin una decisiÃ³n explÃ­cita (D-004/D-021).
- **Impacto:** ningÃºn cambio de cÃ³digo requerido en el guard de contexto (el default PERSONAL ya aplica); solo documentaciÃ³n de journey y ausencia del header en el cliente.
- **Alternativas descartadas:** alta en WORKSHOP (requiere Ownership por taller/miembro y semÃ¡ntica de contexto no resuelta â€” post-MVP).

### Amendment 1 — El taller registra vehículos desde el día 1 (2026-10-31, fundador)

**Enmienda confirmada** (Decisión D del fundador; D-159 de la §42 y spec `docs/specs/workshop-checkin-flow.md`). La regla "solo contexto PERSONAL / el taller **no** registra vehículos" **queda enmendada**: el taller registra vehículos desde el día 1, **como efecto del check-in unificado** (un solo acto, permiso `care-episode.create` existente), y **sin crear titularidad** — el vehículo queda sin `VehicleOwnership` hasta el reclamo/transferencia (D-171; consistente con D-155).

- **Motivo:** GTM del MVP "el taller primero": un vehículo que llega por primera vez no tenía dónde registrarse (el handler rechaza WORKSHOP con 403 fail-closed y la alta PERSONAL exige sesión de propietario con `ownerId`).
- **Alcance:** la alta en contexto PERSONAL (F-010, `POST /api/vehicles`) **no cambia** (sigue con 409 por placa duplicada); el alta desde taller es un camino nuevo y distinto (`POST /api/care-episodes/check-in`).
- **Efecto sobre D-004/D-021:** no cierra su PENDING; la rama WORKSHOP del alta se habilita acotadamente a este journey.

### D-036 — VIN opcional en MVP

- **DecisiÃ³n:** `vin` es opcional al crear vehÃ­culo. La UI informa que completarlo mejora la trazabilidad, pero no bloquea el registro. `vin` duplicado â†’ 409 CONFLICT con mensaje especÃ­fico.
- **RazÃ³n:** obligar VIN aumenta fricciÃ³n de alta sin valor probado en MVP; la trazabilidad mejora si se completa, pero el registro con placa es vÃ¡lido.
- **Impacto:** backend â€” capturar P2002 de `vin`/`engine_number` en `create()` y mapearlo a 409 (antes 500). Frontend â€” campo VIN opcional con nota.
- **Alternativas descartadas:** VIN obligatorio (fricciÃ³n); texto libre de VIN (rompe unicidad/trazabilidad).

### D-037 â€” Placa: formato libre + normalizaciÃ³n a mayÃºsculas

- **DecisiÃ³n:** placa alfanumÃ©rica de 2â€“10 caracteres. El backend normaliza `trim().toUpperCase()` tanto al buscar como al guardar, impidiendo duplicados "abc123" vs "ABC123". Sin regex por paÃ­s en MVP.
- **RazÃ³n:** el producto no define un formato nacional Ãºnico; la normalizaciÃ³n canonical evita duplicados case-insensitive con costo mÃ­nimo.
- **Impacto:** validaciÃ³n DTO (`@Matches(/^[A-Za-z0-9]{2,10}$/)`), normalizaciÃ³n en handler (armoniza busca+guarda) y en `findByLicensePlate` (red de seguridad).
- **Alternativas descartadas:** regex por paÃ­s (MVP multi-paÃ­s sin decisiÃ³n); solo trim (no resuelve case-insensitive).

### D-038 â€” CatÃ¡logo opcional, sin texto libre

- **DecisiÃ³n:** el selector marca â†’ modelo â†’ versiÃ³n (catÃ¡logo) es opcional. Si no se selecciona versiÃ³n, el vehÃ­culo se guarda con `versionId: null` y la UI muestra marca/modelo/versiÃ³n como "â€”". No hay campos de texto libre para marca/modelo/versiÃ³n en esta iteraciÃ³n.
- **RazÃ³n:** el catÃ¡logo ya existe; el texto libre degradarÃ­a la consistencia de datos y complicarÃ­a el timeline futuro (F-013).
- **Impacto:** frontend â€” cascada brands/models/versions on-demand; si el catÃ¡logo falla, el registro sigue sin versionId. Backend â€” sin cambios (versionId ya es opcional).
- **Alternativas descartadas:** texto libre (deuda de normalizaciÃ³n de datos); catÃ¡logo obligatorio (bloquea registros cuando el catÃ¡logo estÃ¡ incompleto).

### Amendment 1 — Texto libre de marca/modelo desde el taller (2026-10-31, fundador)

**Enmienda confirmada** (Decisión D del fundador; D-160 de la §42 y spec `docs/specs/workshop-checkin-flow.md` §7.3.1). Se habilita texto libre de marca/modelo **"Otra marca"/"Otro modelo"** (columnas nuevas `Vehicle.brandName`/`modelName`, nullable) **en el alta desde taller** del check-in unificado.

- **Motivo:** en el mostrador del taller la marca/modelo real muchas veces no está en el catálogo; exigir catálogo frena el ingreso del vehículo (GTM "taller primero").
- **Precedencia de lectura:** `versionId` (catálogo) → `brandName`/`modelName` (texto libre) → `null`.
- **Alcance:** alta **desde taller**; el alta PERSONAL (F-010) queda como está por ahora (unificación = OA-06, abierta).
- **Coordinación:** el diseño técnico de reclamos (`docs/designs/vehicle-claim-technical-design.md` §1.2/§3.2) **ya fue corregido** el 2026-11-01 y cita D-038 como **enmendada** por D-160 (texto libre `brandName`/`modelName` en alta desde taller) — ver §42, choques (resuelto).

## Implementado

### Backend (robustez, sin migraciÃ³n â€” el schema no cambiÃ³)

| Ãtem | Detalle |
| ---- | ------- |
| D-037 | `register-vehicle.dto.ts` â€” `@Matches(/^[A-Za-z0-9]{2,10}$/)` (mensaje espaÃ±ol). |
| D-037 | `register-vehicle.handler.ts` â€” `trim().toUpperCase()` antes de `findByLicensePlate` y `create`; pre-check placa â†’ 409 conservado. |
| D-037 | `prisma-vehicle.repository.ts` â€” `findByLicensePlate()` normaliza su input (red de seguridad). |
| D-036 | `prisma-vehicle.repository.ts` `create()` â€” captura `PrismaClientKnownRequestError` P2002, inspecciona `meta.target` (`license_plate`/`vin`/`engine_number`) y relanza `ConflictException` con mensaje especÃ­fico en espaÃ±ol; fallback genÃ©rico. |
| Contrato | `list-vehicles.handler.ts` â€” `GET /api/vehicles` devuelve Ã­tems con shape `VehicleResponseDto` (brand/model/version desnormalizados vÃ­a include) + ownerships activas + foto primaria + `meta` (antes raw Prisma). |

### Frontend (journey completo)

| Ãtem | Detalle |
| ---- | ------- |
| API | `src/lib/api.ts` â€” `toApiError` + `vehicleApi` (listVehicles, registerVehicle, listBrands, listModels, listVersions) sobre el cliente ky existente (refresh 401 ya integrado); sin `X-Context-Type` (D-035). |
| Tipos | `src/types/vehicle.ts` â€” `Vehicle`, `VehicleListResponse/Meta`, `VehicleBrand/Model/Version`, `RegisterVehicleInput` (brand/model/version opcionales por tolerancia). |
| Listado | `src/app/(dashboard)/vehicles/page.tsx` â€” listado con estados loading/error/vacÃ­o; CTA "Registrar vehÃ­culo"; paginaciÃ³n con `meta`. |
| Formulario | `src/app/(dashboard)/vehicles/new/page.tsx` â€” RHF + zod (placa 2â€“10 alfanumÃ©rica normalizada; VIN opcional con nota D-036; cascada catÃ¡logo on-demand D-038); 409 mapeado por campo (licensePlate/vin) o general (engineNumber); valores preservados en error; post-201 â†’ invalidate + refreshSession + redirect `/vehicles`. |
| UI | `src/components/ui/select.tsx` + `textarea.tsx` (primitivas nativas, patrÃ³n shadcn existente). |
| NavegaciÃ³n | `src/app/(dashboard)/dashboard/page.tsx` â€” card "Mis vehÃ­culos"; `src/proxy.ts` â€” `/vehicles` en `protectedRoutes`. |

## Decisions tÃ©cnicas del Tech Lead (divergencias a validar)

El Tech Lead emitiÃ³ `DESIGN-F-010` con 7 decisiones (D1 contrato uniforme, D2 normalizaciÃ³n, D3 validaciÃ³n, D4 P2002, D5 sin migraciÃ³n, D6 tests, D7 contrato frontend). Estado de seguimiento:

| Directiva | Estado | Nota |
| --------- | ------ | ---- |
| D1 list vs detail con `VehicleResponseDto` + `meta` | âœ… Implementada | `list-vehicles.handler.ts`. **ValidaciÃ³n TL (2026-09-09):** la sub-instrucciÃ³n `?? []` se descarta deliberadamente â€” el listado NO incluye `documents` en su query de forma intencional (no hay consumidor en MVP; `?? []` mentirÃ­a al consumidor "no tiene documentos" cuando la realidad es "no se consultaron"). Registrada como deuda P2: fix = agregar `documents` al include del list-vehicles handler cuando aparezca un consumidor. |
| D2 normalizaciÃ³n en handler (autoritativa) | âœ… Implementada | + red de seguridad en `findByLicensePlate`. |
| D3 validaciÃ³n DTO | âœ… DecisiÃ³n tÃ©cnica cerrada | **ValidaciÃ³n TL (2026-09-09):** se acepta la normalizaciÃ³n en handler/repository (implementaciÃ³n actual) en lugar de `@Transform` en el DTO. Razones: resultado funcional idÃ©ntico (D-037 satisfecho); mÃ¡s explÃ­cito y testeable; red de seguridad en repository (defensa en profundidad que `@Transform` no brindarÃ­a a llamadas directas al repository); no depende de `transform: true` del ValidationPipe. Sin deuda. |
| D4 P2002 â†’ 409 | âš ï¸ Deuda P1 aceptada (MVP) | **ValidaciÃ³n TL (2026-09-09):** se acepta `ConflictException` (envelope CONFLICT sin `errors.field`) para MVP con un Ãºnico consumidor controlado. El frontend mapea por texto (`conflictField`) â€” frÃ¡gil pero contenido. **Trigger de correcciÃ³n:** segundo consumidor de `POST /api/vehicles` (mobile/API pÃºblica) â†’ bloquear y aplicar fix (~30 lÃ­neas, 5 archivos): `CodedHttpException` + `errors.field` en repository y handler, `expectConflictWithMessage` verifica shape, frontend lee `errors.field` en vez de texto. Inconsistencia con patrÃ³n `record-mileage` (que sÃ­ usa `CodedHttpException` + `errors`) = cosmÃ©tica. |
| D5 sin migraciÃ³n | âœ… Cumplida | Schema intacto; constraints unique ya existÃ­an. |
| D6 tests | âœ… Implementada | 3 specs nuevos (handler, repository, list handler). |
| D7 contrato frontend | âœ… Implementada | SegÃºn D1/D7; el frontend tolera shape opcional de brand/model/version. |

**Resultado del escalamiento al Tech Lead (2026-09-09):** los 3 puntos (D1-DTO, D3, D4) fueron validados y aceptados como estÃ¡n â€” 2 decisiones tÃ©cnicas cerradas sin deuda (D3) o con deuda P2 condicional (D1), y 1 deuda P1 con trigger explÃ­cito (D4). **No se requiriÃ³ implementaciÃ³n adicional del backend-engineer.**

## VerificaciÃ³n

- Backend: `npm test` â†’ **22 suites / 185 tests PASS** (19/173 previos + 3 suites/12 tests nuevos: register-vehicle.handler, prisma-vehicle.repository, list-vehicles.handler) Â· `npm run build` exit 0.
- Frontend: `npm test` â†’ **34/34 PASS** (4 suites nuevas: vehicles list 4, register form 5, proxy +3, api +3) Â· `npm run build` exit 0 (rutas `/vehicles` y `/vehicles/new` prerenderizadas; proxy activo).
- Sin cambios de schema; sin migraciones; sin nuevas dependencias (RHF + zod ya estaban en el proyecto).

## Observaciones / deuda registrada

- **Puntos del Tech Lead a validar** (escalados el 2026-09-09; no los resuelve el PM):
  1. `vehicle-response.dto.ts` `?? []` no aplicado â†’ key-drifting list vs detail persiste en `documents`.
  2. `@Transform` del DTO omitido por el engineer (divergencia deliberada documentada).
  3. Envelope 409 sin `errors.field` tipado (usa `ConflictException` en vez de `CodedHttpException`).
- **Mensajes de error en espaÃ±ol:** el pre-check de placa ahora responde en espaÃ±ol (el snapshot de la spec Â§5 lo tenÃ­a en inglÃ©s â€” el AC Â§10 y el journey 6.2 exigen espaÃ±ol). Sin consumidores previos del mensaje en inglÃ©s; el `code` (`CONFLICT`) no cambia.
- **`engineNumber` no estÃ¡ en el formulario MVP:** su 409 se muestra como error general de submit (no es campo del form).
- **E2E pendiente:** el journey completo aÃºn no se verificÃ³ contra el backend real con base de datos (tests unitarios + build verdes). QA debe correr el flujo completo (registro â†’ listado â†’ dashboard isVehicleOwner) antes del cierre formal.

## Cierre de implementaciÃ³n (2026-09-09)

| DecisiÃ³n | Estado | ImplementaciÃ³n |
| -------- | ------ | -------------- |
| D-035 | âœ… Aprobada e implementada | Frontend sin `X-Context-Type`; ownership automÃ¡tico por el repository existente. |
| D-036 | âœ… Aprobada e implementada | VIN opcional en formulario (nota de trazabilidad); P2002 vin/engine â†’ 409. |
| D-037 | âœ… Aprobada e implementada | `@Matches` 2â€“10 + normalizaciÃ³n trim/UPPER en handler y `findByLicensePlate`. |
| D-038 | âœ… Aprobada e implementada | Cascada catÃ¡logo on-demand; registro sin versionId funciona; UI "â€”" ante ausencia. |
| Contrato list | âœ… Implementada (validaciÃ³n TL pendiente) | `GET /vehicles` con shape `VehicleResponseDto` + `meta`; divergencias D1-DTO/D3/D4 registradas arriba. |

VerificaciÃ³n global: backend `npm test` 22 suites / 185 PASS Â· backend `npm run build` exit 0 Â· frontend `npm test` 34/34 PASS Â· frontend `npm run build` exit 0.

---

# 17. Registro (2026-09-09): QA E2E F-010 + mini-iteraciÃ³n de correcciÃ³n (F-1/F-2)

## Objetivo

Ejecutar el plan de QA E2E de F-010 (Registrar VehÃ­culo) contra backend real + BD local, verificar el journey UI, y corregir los hallazgos detectados antes de dar por cerrada la iteraciÃ³n.

## Cobertura QA (ejecutada 2026-09-09)

### API / BD (backend-engineer) â€” 12 casos en primera pasada
| Resultado | Casos |
|---|---|
| **PASS** (10) | Login seed 201+cookies; ownership en BD correcta; placa duplicada lowercaseâ†’409 (D-037); VINâ†’409 sin 500; engineNumberâ†’409 sin 500; sin sesiÃ³nâ†’401; `GET /vehicles` con `meta` + shape desnormalizado; `GET /:id` 200/403/404; catÃ¡logo cascada 200; POST sin versionIdâ†’201 `versionId:null` (D-038); listado con ownerships activas. |
| **FAIL parcial** (1) | **F-1:** `POST /api/vehicles` con `versionId` vÃ¡lido â†’ 201 pero `brand/model/version: null` (AC Â§10 no cumplido; `create()` sin include). |
| **FAIL integraciÃ³n** (1) | **F-2:** 9/10 versiones del catÃ¡logo seed con IDs `00000000-...-0001..009` rechazadas con 400 por `@IsUUID()` (seed, no DTO). En UI real, elegir la mayorÃ­a de las versiones del catÃ¡logo â†’ 400. |

### UI (frontend-tech-lead) â€” 10 casos
8 PASS Â· 1 PARTIAL (QA-U5: manejo 409 engineNumber/fallback correcto en cÃ³digo, sin tests â€” LOW) Â· 0 FAIL.
4 vacÃ­os de cobertura LOW: test 409 engineNumber, test 409 fallback, test dashboard card "Mis vehÃ­culos", edge cases zod (min/max placa, rango aÃ±os). 34/34 tests PASS + build OK (rutas `/vehicles` y `/vehicles/new` generadas).

## ValidaciÃ³n tÃ©cnica (Tech Lead)

- **F-1:** causa raÃ­z confirmada (`vehicle.create` sin include; el patrÃ³n ya existÃ­a en list/get). DecisiÃ³n: agregar `include: { version: { include: { model: { include: { brand: true } } } } }` en `create()` (Ãºnico round-trip, consistente con list/detail). Descartado refetch tras create (ventana de carrera) y handler-lectura (viola patrÃ³n).
- **F-2:** `@IsUUID()` en class-validator 0.15.1 delega a `validator` con `version='all'` â€” verificado empÃ­ricamente: **`@IsUUID('all')` NO acepta los IDs del seed** (fallan por dÃ­gito de versiÃ³n `0`; solo `'loose'` los aceptarÃ­a). El DTO es correcto; el defecto es del **seed**. Opciones: A) re-seed con v4 deterministas (recomendada), B) re-seed sin id explÃ­cito (rompe idempotencia), C) `@IsUUID('loose')` (deuda fallback, degrada contrato), D) `'all'` (no resuelve).

## Correcciones aplicadas y verificadas (10/10 PASS en re-QA)

### F-1 (commit `f8d6654`) â€” hidrataciÃ³n en create
- `prisma-vehicle.repository.ts` `create()`: + include de `version.model.brand` (idÃ©ntico a list/get).
- `vehicle.repository.ts`: tipo de retorno con relaciÃ³n hidratada (sin mover al DTO para evitar dependencia repositorioâ†’DTO).
- Tests: +1 en `prisma-vehicle.repository.spec.ts` (assert include) + nuevo `vehicle-response.dto.spec.ts` (2 casos: con rama poblada â†’ nombres; sin versiÃ³n â†’ `null`, no rompe).
- VerificaciÃ³n: 23 suites / 188 tests PASS + build OK + e2e 201 con `brand:"Toyota", model:"Corolla", version:"1.8 XLI"`.

### F-2 (commit `e07cf9b`) â€” IDs de catÃ¡logo v4 deterministas
- **Estrategia (Database):** migraciÃ³n de datos versionada (no re-seed directo) porque 2 vehÃ­culos reales referenciaban `...007`/`...008`. Re-key en sitio (`UPDATE vehicle_versions SET id = <v4> WHERE id = <v0>` Ã— 9) aprovechando `ON UPDATE CASCADE` de la FK (actualiza automÃ¡ticamente los vehÃ­culos referenciantes; atÃ³mico; no-op en BD frescas).
- MigraciÃ³n: `prisma/migrations/20260909000001_fix_catalog_version_ids/migration.sql` (SQL puro, sin cambios de schema).
- `prisma/seed.ts`: 9 IDs `00000000-0000-0000-...-0001..009` â†’ `00000000-0000-4000-8000-...-0001..009` (v4 deterministas; `crypto.randomUUID()` descartado por idempotencia).
- VerificaciÃ³n: seed idempotente (doble `db:seed`, sin duplicados), catÃ¡logo expone solo v4, POST 201 con versiÃ³n del catÃ¡logo (antes 400).
- **Regla para el futuro:** el patrÃ³n `00000000-...` determinista es correcto para catÃ¡logo semilla vÃ­a upsert, pero **no debe usarse para entidades de usuario** (vehicles/users).

## Re-QA de cierre (backend-engineer) â€” 10/10 PASS

QA-2 (registro con versiÃ³n â†’ brand/model/version no-null; sin versiÃ³n â†’ null, D-038) Â· QA-5 (placa/VIN/engine duplicados â†’ 409, no 500) Â· QA-6 (listado/detalle desnormalizados, 403/404, catÃ¡logo sin IDs v0). BD restaurada a estado previo (4 vehÃ­culos, 10 versiones; registros de prueba eliminados en transacciÃ³n).

## Deuda / decisiones pendientes detectadas en el cierre

1. **Bug pre-existente `DELETE /api/vehicles/:id` â†’ 500** (descubierto por Database, NO introducido por F-2): el handler borra fÃ­sicamente cuando no hay historial, pero `VehicleOwnership.vehicle` es `onDelete: Restrict` â†’ `prisma.vehicle.delete` falla con P2003 para todo vehÃ­culo creado vÃ­a API. DecisiÃ³n del TL recomendada: **ticket separado** (probablemente ampliar `hasHistory` a ownerships y/o borrar ownerships sin historial en la misma transacciÃ³n). **No bloquea** la iteraciÃ³n F-010; se agenda para F-011 o prÃ³xima iteraciÃ³n de vehÃ­culos.
2. **Baseline QA con datos de prueba previos:** `QA2ZZZ9` y `QA11PLACA` (owner user2) permanecen como vehÃ­culos de desarrollo. DecisiÃ³n de depuraciÃ³n: Database/Tech Lead pueden limpiarlos en una pasada dedicada.
3. **Proceso backend en 3001:** quedÃ³ corriendo el `dist` nuevo con F-1 (PID 25180 al cierre). Entorno de dev; finalizable si no debe quedar procesos colgados.
4. **Datos QA primera pasada vs baseline:** los criterios del QA asumieron baseline "4 vehÃ­culos"; los registros QA previos forman parte de ese conteo. Documentado para no volver a contar como pÃ©rdida.

# 18. Registro (2026-09-11): F-011 Editar Vehï¿½culo end-to-end (D-039..D-043)

## Objetivo

Completar el journey de ediciï¿½n de vehï¿½culo (F-011) de extremo a extremo: el owner edita sus vehï¿½culos desde "Mis vehï¿½culos" con PATCH parcial, duplicados a 409, normalizaciï¿½n de placa, y persistencia de null al vaciar campos opcionales.

## Decisiones de producto confirmadas (2026-09-11)

### D-039 ï¿½ Solo el owner puede editar
- `PATCH /api/vehicles/:id` usa `assertVehicleOwned` (no `assertVehicleAccess`). Usuarios con acceso compartido consultan (GET) pero no editan en MVP.
- La UI solo muestra "Editar" cuando `ownerships` tiene `type: 'owner'` activa (verificado por `o.userId === user.id && o.type === 'owner' && !o.endsAt`).
- Alternativas descartadas: permitir ediciï¿½n a co-owners (equivaldrï¿½a a transferencia informal, fuera de MVP); mantener `assertVehicleAccess` (habilitarï¿½a ediciï¿½n a cualquier acceso compartido).

### D-040 ï¿½ Campos editables = todos los del alta, en PATCH parcial
- Mismos campos de `RegisterVehicleDto`, solo los enviados. Corregir el VIN mal registrado es legï¿½timo: el `id` y el historial permanecen.

### D-041 ï¿½ Duplicados al editar ? 409, no 500
- `P2002` (placa/VIN/engine) en `update()` se traduce igual que en register (mensaje especï¿½fico; reuso de `mapUniqueViolation`).

### D-042 ï¿½ Normalizaciï¿½n de placa tambiï¿½n al editar
- `trim().toUpperCase()` antes de buscar/guardar en el update (igual que D-037).
- Solo condicional: si `licensePlate` no viene en el PATCH, no se toca (guard `typeof === 'string'`; nunca `undefined`?`null`).

### D-043 ï¿½ Vaciar campos opcionales en ediciï¿½n persiste null
- Campo opcional de texto/nï¿½mero vaciado por el usuario (`vin`, `engineNumber`, `color`, `notes`, `manufactureYear`, `modelYear`) se envï¿½a como `null` explï¿½cito ? backend persiste NULL.
- **El catï¿½logo (`versionId`) NUNCA viaja `null`:** si no cambia, se omite (`undefined`) para no borrar la rama (RF-2). `licensePlate` es obligatoria y no se vacï¿½a.
- Comprobado empï¿½ricamente por backend: `class-validator 0.15.1` con `@IsOptional()` acepta `null`; `null` en Prisma = SET NULL (vs `undefined` = no tocar); columnas opcionales son nullable en schema. Sin cambios de producciï¿½n backend necesarios para D-043 ï¿½ solo tests (6 nuevos).

## Decisiones tï¿½cnicas validadas por el Tech Lead (2026-09-11)

1. **Controller PATCH**: `assertVehicleOwned` (D-039) + el 200 DEBE devolver `VehicleResponseDto.from(vehicle)` (mismo patrï¿½n que `create()`/`findOne()`; sin esto el 200 respondï¿½a raw Prisma anidado). Verificado en cï¿½digo y smoke e2e.
2. **P2025 (registro no encontrado en `update()`) ? NO se mapea.** El engineer verificï¿½ con docs oficiales que `prisma.model.update` con `where` inexistente lanza P2025 (no P2001). TL aceptï¿½ el no-mapeo: coherente con el proyecto (0 mapeos P2025 existentes; 404 vï¿½a `findById` pre-operaciï¿½n; race window ï¿½nfimo y solo con hard-delete de vehï¿½culo sin historial).
3. **No-op PATCH `{}` sin hidratar ? aceptado como deuda.** Edge case solo alcanzable con body literal `{}` (el frontend siempre envï¿½a el form completo). Hidratar exigirï¿½a cambiar la interfaz `VehicleRepository.findById`: costo desproporcionado. Deuda registrada.
4. **`brandId`/`modelId` agregados a `VehicleResponseDto` (cambio exigido por el TL).** Riesgo ~0 verificado (specs usan asserts por propiedad, no `toEqual` completo). Elimina el workaround de preselecciï¿½n de catï¿½logo por nombre en el frontend (colisiones de nombres; edge case del no-op). Reemplazo del workaround por IDs en la cascada = follow-up de frontend.

## Cambios tï¿½cnicos aplicados

### Backend (commit `78c2619`)
- `vehicles.controller.ts` PATCH `:id`: `assertVehicleOwned` + `VehicleResponseDto.from` (shape aplanado en 200).
- `update-vehicle.handler.ts`: guard PATCH `{}` ? no-op 200 sin llamar a `update()`; normalizaciï¿½n placa D-042 condicional; sin eventos nuevos.
- `prisma-vehicle.repository.ts` `update()`: include `version.model.brand` (idï¿½ntico a create/list/get), P2002?409 reusando `mapUniqueViolation`, red de seguridad D-042 condicional (`typeof licensePlate === 'string'`).
- `vehicle.repository.ts`: tipo de retorno `update` ? `HydratedVehicle` idï¿½ntico a `create()`.
- `vehicle-response.dto.ts`: + `brandId`/`modelId` (aditivo, desde relaciï¿½n ya hidratada).
- Tests: 24 suites / 206 tests (handler update 8, repository update 17, DTO 2; +6 por D-043).
- Smoke e2e (backend 3001): 200 aplanado con brand/model/version ï¿½ 409 placa duplicada ï¿½ 403 no-owner ï¿½ 404 inexistente ï¿½ PATCH `{}` 200 no-op ï¿½ `{ color: null }` persiste NULL. Registros QA limpiados en transacciï¿½n.

### Frontend (commit `8f518c1`)
- `api.ts`: + `getVehicle`/`updateVehicle`; `types/vehicle.ts`: `UpdateVehicleInput` con opcionales `string | null`.
- Pï¿½gina `/vehicles/[id]/edit`: precarga GET /:id, cascada con preselecciï¿½n, PATCH parcial, manejo 409/403/404/401, invalidate + redirect.
- `vehicle-form-schema.ts` (mï¿½dulo compartido): `vehicleFormSchema` extraï¿½do de `new/page.tsx` (alta y ediciï¿½n no divergen) + `toEditVehicleInput` (regla D-043: vacï¿½o con prefill contenido ? `null`; vacï¿½o sin prefill ? omitido; `versionId` cambia solo si se modificï¿½).
- Listado: botï¿½n "Editar" solo owner (D-039).
- Tests: 6 files / 51 tests (+4 D-043: `color: null`, omitir vacï¿½os, `manufactureYear: null` no `0`, `versionId` omitido si no cambia) + build OK (ruta dinï¿½mica `/vehicles/[id]/edit`).

## Deuda / decisiones pendientes detectadas en el cierre

1. **Deuda de contrato: no-op PATCH `{}`** ? 200 con `versionId` poblado pero `brand/model/version: null` (fix = hidratar retorno del no-op, follow-up barato; no alcanzable por consumidor MVP).
2. **Deuda preexistente (nueva, TL): `findById` no filtra `deletedAt`** ? PATCH sobre vehï¿½culo soft-deleted (ADR-005) editarï¿½a el registro. Backlog; NO accionar en la misma iteraciï¿½n.
3. **Deuda de validaciï¿½n (backend-engineer, escalada): `PartialType()` agrega `@IsOptional()` a TODOS los campos, incluido `licensePlate`** ? `PATCH` con `{ licensePlate: null }` pasarï¿½a validaciï¿½n y reventarï¿½a en `null.trim()` ? 500 (deberï¿½a ser 400). El frontend nunca lo envï¿½a (zod bloquea vacï¿½o; D-043 no aplica a placa). Fix sugerido (fuera de alcance): rechazar null en `licensePlate` en `UpdateVehicleDto` (ej. `@ValidateIf` + `@IsNotEmpty()`) + test de validaciï¿½n. Backlog.
4. **Detecciï¿½n de owner en frontend por `ownerships`** (`userId` + `type` + `!endsAt`): depende del shape real del listado; verificado en tests. Si el contrato del listado cambia, revisitar.
5. **Bug pre-existente `DELETE /api/vehicles/:id` ? 500** (Secciï¿½n 17): sigue como ticket separado, NO tocado en F-011.
6. **Proceso backend en 3001:** quedï¿½ corriendo el `dist` nuevo (PID 10364 al cierre). Entorno de dev; finalizable si no debe quedar procesos colgados.

# 19. Registro (2026-09-11): F-012 Buscar Vehï¿½culo end-to-end (D-044..D-045)

## Objetivo

Permitir al propietario encontrar un vehï¿½culo dentro de su lista escribiendo parte de la placa (bï¿½squeda en vivo con debounce), manteniendo el shape y contrato existentes del listado.

## Decisiones de producto confirmadas (2026-09-11)

### D-044 ï¿½ Bï¿½squeda por placa parcial en la lista del propietario
- `GET /api/vehicles?q=` filtra por `licensePlate` con `contains` + `mode: 'insensitive'` (case-insensitive), combinado con AND al scope de ownership existente.
- `q` se normaliza con `trim()`; mï¿½nimo 2 caracteres tras trim para filtrar; con menos, se comporta como sin `q`.
- Param aditivo en la ruta existente (NO se creï¿½ `/vehicles/search`: `@Get(':id')` ya registrado en `vehicles.controller.ts` L356 harï¿½a que una ruta `/vehicles/search` mal ordenada fuera capturada por `:id` ? 404/400).
- Sin permiso nuevo: el listado es ownership-scoped, no permission-gated (verificado).
- Alternativas descartadas: bï¿½squeda por VIN/nï¿½mero de motor (no son datos que el dueï¿½o recuerde de memoria); filtros marca/modelo/aï¿½o (navegaciï¿½n de catï¿½logo, no "encontrar mi vehï¿½culo"); ruta separada; query-DTO en esta feature.

### D-045 ï¿½ Filtros de catï¿½logo post-MVP
- Filtros por marca/modelo/aï¿½o quedan post-MVP (el owner busca por placa, dato que ya conoce). Cuando lleguen, es el momento coordinado de introducir `ListVehiclesQueryDto` (hoy params crudos + interfaz interna, decisiï¿½n TL).

## Decisiones tï¿½cnicas validadas por el Tech Lead (2026-09-11)

1. **Param aditivo en `GET /api/vehicles?q=`** (no ruta separada) ï¿½ evita foot-gun de `@Get(':id')`.
2. **Donde: `licensePlate: { contains, mode: 'insensitive' }` combinado con AND con `ownerships.some(userId, endsAt: null)`** ï¿½ preserva la frontera IDOR (solo se busca dentro de la lista del owner). `meta.total` filtrado automï¿½ticamente (`count({ where })` reusa la misma variable).
3. **Mantener params crudos + interfaz interna** (`q?: string` en `ListVehiclesQuery`). NO crear query-DTO: serï¿½a el primero del codebase, sumarï¿½a casos 400 nuevos (rompiendo "sin 4xx nuevos") y crearï¿½a patrï¿½n nuevo a mitad de feature. Cuï¿½ndo sï¿½: con filtros marca/modelo (D-045).
4. **Guard `typeof query.q === 'string'`** obligatorio: `?q=a&q=b` entrega array y `.trim()` explotarï¿½a. Normalizaciï¿½n en el handler (testeable sin HTTP). Hardening `slice(0, 20)` (placa VarChar(20)).
5. **Frontend: `placeholderData: keepPreviousData` OBLIGATORIO** (React Query v5): con queryKey dinï¿½mico cada cambio de `q` crea una query sin cachï¿½; sin el placeholder, `isLoading` desmontarï¿½a la lista en cada tipeo (regresiï¿½n UX). Hook `useDebounce` propio en `frontend/src/hooks/` (sin dependencias).
6. **`contains` (`%q%`) no usa el ï¿½ndice B-tree** (ni `@unique` ni `@@index([licensePlate])` ï¿½ ese ï¿½ndice es redundante con el unique y no da soporte de bï¿½squeda). Riesgo Baja en MVP: volumen post-ownership es de docenas de filas. Trigram/full-text = decisiï¿½n aparte si crece.
7. **Quirk LIKE wildcards** (`%`/`_` en la entrada actï¿½an como wildcards; `q="A_B"` matchea "AXB"): semï¿½ntica inesperada, no es issue de seguridad (parametrizado), aceptada y documentada en spec ï¿½12.

## Cambios tï¿½cnicos aplicados

### Backend (commit `f9c6917`)
- `vehicles.controller.ts` `findAll`: + `@Query('q') q?: string` ? handler.
- `list-vehicles.handler.ts`: `q?: string` en `ListVehiclesQuery`; normalizaciï¿½n (guard `typeof` + `trim()` + mï¿½nimo 2 + `slice(0,20)`); `where` tipado `Prisma.VehicleWhereInput` combinando ownership AND `licensePlate contains/insensitive`; orden/include/paginaciï¿½n intactos. Import `Vehicle` sin uso limpiado.
- Tests: 24 suites / 214 tests (6 nuevos: composiciï¿½n AND, insensitive, trim, <2 chars, no-string sin crash, sin match ? data [] + meta.total 0). Los 3 tests de regresiï¿½n F-010 del listado pasan sin modificaciï¿½n (RF-2).

### Frontend (commit `ae6dae8`)
- `frontend/src/hooks/use-debounce.ts` (nuevo): debounce genï¿½rico ~300ms, sin dependencias.
- `api.ts` `listVehicles`: firma `{ page?, limit?, q? }`; `searchParams` con `q` solo si estï¿½ presente (no enviar `q=""`).
- `/vehicles/page.tsx`: input controlado (label sr-only, placeholder "Buscar por placaï¿½", `maxLength={20}`, botï¿½n limpiar con aria-label), `useDebounce` ? `effectiveQ` (trim >= 2), queryKey dinï¿½mico `["vehicles", PAGE, LIMIT, effectiveQ]`, `placeholderData: keepPreviousData`, estados vacï¿½os ramificados por `effectiveQ` ("No se encontraron vehï¿½culos con esa placa" + CTA limpiar vs. vacï¿½o real). Invalidaciï¿½n de F-011 intacta (match por prefijo).
- Tests: 6 files / 56 tests (pï¿½gina +3 con fake timers y `settle()` 4-pass; api +2 con/sin q). `/vehicles` sigue estï¿½tica en build.

## Deuda / decisiones pendientes detectadas en el cierre

1. **Soft-deleted en listado/bï¿½squeda** sigue abierto: ticket follow-up sistï¿½mico de soft-delete filtering (Secciï¿½n 18, ï¿½tem 2). La bï¿½squeda hace los vehï¿½culos retirados levemente mï¿½s "descubribles" (un owner puede buscar una placa dada de baja); mismo defecto que el listado, no es nuevo. Decisiones de producto pendientes: archivo/retirados, reactivaciï¿½n, 404 vs 410.
2. **`?page=abc` ? NaN** en el listado (deuda preexistente): se arreglarï¿½ con el query-DTO cuando lleguen los filtros marca/modelo (D-045 post-MVP). NO se tocï¿½ en F-012.
3. **Import `Vehicle` limpiado** en `list-vehicles.handler.ts` (deja `import { Prisma }`), tras el escaneo del engineer ï¿½ sin cambio funcional.

# 20. Registro (2026-09-11): F-013 Vista de Detalle del Vehículo end-to-end (D-046..D-049)

## Objetivo

Completar el journey de visualización y gestión de la información del vehículo: el usuario abre el detalle desde "Mis vehículos" (click en la card), ve ficha + galería de fotos + documentos + últimos kilometrajes, y (si es owner) gestiona fotos/documentos/km. El backend de fotos/documentos/mileage ya existía; F-013 consumió ese contrato, ajustó autorización y agregó URLs firmadas en batch.

## Decisiones de producto confirmadas (2026-09-11)

### D-046 — La vista de detalle es accesible a owner y usuarios con acceso compartido (lectura)

- `GET /api/vehicles/:id` mantiene `assertVehicleAccess` (owner OR shared OR super_admin). Toda la card del listado es cliqueable → `/vehicles/:id`.
- El botón "Editar" sigue solo para owners (D-039).

### D-047 — La vista de detalle MVP muestra: ficha + galería de fotos + documentos + últimos 5 kilometrajes

- Los últimos 5 km vienen en GET /:id (sin llamada extra). El timeline/historia completa (transfers, mileages completos, ownerships) es F-014 (`GET :id/history` ya existe, sin consumir en la UI).

### D-048 — Escritura de fotos/documentos/mileage desde la vista: solo el owner

- Writes (`POST`/`PATCH`/`DELETE` de photos y documents, `POST mileage`) pasan de `assertVehicleAccess` a `assertVehicleOwned`; los reads se mantienen con `assertVehicleAccess`.
- Consistente con D-039 (el acceso compartido es solo lectura en MVP). Alternativa descartada: mantener el comportamiento actual (shared escribe) — contradice el principio de que solo el propietario modifica su vehículo en el MVP.
- **Matiz confirmado por el usuario (2026-09-11):** las fotos del vehículo las carga el dueño en el MVP. El flujo "el mecánico sube fotos del antes/después de un servicio" es **post-MVP**: requiere contexto workshop + vínculo foto ↔ service record + autorización por membresía + posible campo de actor en `VehiclePhoto`. D-048 NO lo bloquea (ver spec §8).

### D-049 — Limpiar el vencimiento de un documento al editarlo borra el vencimiento (NULL en BD)

- `expiresAt: null` en `PATCH :id/documents/:docId` → `expiresAt: null` en BD (three-way `undefined` = no tocar / `null` = borrar / string = `new Date`). Coherente con D-043.
- Corrige bug real verificado: `new Date(null)` = epoch 1970 (el DTO con `@IsOptional()` dejaba pasar `null`).

## Decisiones técnicas validadas por el Tech Lead (2026-09-11)

1. **D-048 es EXCLUSIVAMENTE del controller.** Los handlers de photos/documents/mileage no contienen lógica de autorización interna ni acceden a `VehicleAccess`; `recordedByUserId` se persiste tal cual. No se modifican handlers. No se rompe ningún test existente (no había tests de autorización; se crearon — obligatorio).
2. **Batch signed URLs con query param `?signed=true` en los listados** (backward compatible): `GET :id/photos?signed=true` → `+url +expiresAt`; `GET :id/documents?signed=true` → `+url +urlExpiresAt` (nombre `urlExpiresAt` para no chocar con `expiresAt` del documento). Sin el param, el contrato queda intacto. **NO se modifica `VehicleResponseDto`** (el listado no necesita URLs firmadas; no pagar costo de firmado).
3. **La vista de detalle hace 3 llamadas:** `GET /:id` (ficha + ownerships + km 5 + photos/documents crudos) + `GET photos?signed=true` + `GET documents?signed=true` (estas dos en paralelo). URLs firmadas expiran (`SIGNED_URL_EXPIRES_SECONDS`, default 3600s).
4. **Navegación sin `<Link>` anidado** (Next.js no lo soporta): card como `div role="link"` + `router.push`, botón "Editar" con `e.stopPropagation()`.
5. **NO se agrega `PermissionsGuard`** en esta iteración: los códigos `vehicle.photos.*`, `vehicle.documents.*`, `vehicle.history.*` existen en seed pero no se verifican en ninguna ruta; la autorización sigue ownership-scoped. Los permisos granulares se activarán con el contexto workshop (post-MVP).
6. **Tests de autorización como blocker de cierre** (§12 spec): no existían; se crearon para las 7 rutas de escritura (403 shared / 200 owner / handler NO ejecutado tras 403) + signed URLs (presencia/ausencia de `url`, `?signed=false` tratado como unsigned).

## Cambios técnicos aplicados

### Backend (commit `ccfba59`)

- `vehicles.controller.ts`: 7 rutas de escritura → `assertVehicleOwned`; `listPhotos`/`listDocuments` con `?signed=true` (url + expiresAt/urlExpiresAt, patrón exacto de `getPhoto`/`getDocument`).
- `update-document.dto.ts`: `expiresAt?: string | null`; `update-document.handler.ts`: three-way `undefined|null|string`.
- Tests: `vehicles.controller.spec.ts` (29 tests: D-048 por ruta, reads intactos, signed URLs) + `update-document.handler.spec.ts` (4 tests: NotFound, omitido, null→null, fecha→Date). **26 suites / 247 tests PASS**, build OK.

### Frontend (commit `c5aed5a`)

- Página `/vehicles/[id]` (nueva): ficha + titular actual (ownership activo, sin PII extra), galería de fotos (grid, primary destacada, upload con progress, set-primary, delete con confirmación), documentos (upload con metadata, edición inline, delete, thumbnail imagen o icono PDF), kilometraje (últimos 5 + registrar km con manejo de monotonicidad). Controles de escritura SOLO owner (D-048); badge "Acceso compartido" para non-owners; errores 404/403/401/4xx con retry; 3 queries en paralelo con progressive rendering; sin dependencias nuevas.
- `api.ts`: +9 funciones (listPhotos/uploadPhoto/setPrimaryPhoto/deletePhoto, listDocuments/uploadDocument/updateDocument/deleteDocument, recordMileage) con multipart + signed URLs + `onUploadProgress`.
- `types/vehicle.ts`: + `VehiclePhoto`, `VehicleDocument`, `VehicleMileage` + `MileageSource`; `photos` tipado (ya no `unknown[]`).
- Listado: cards cliqueables al detalle (sin `<Link>` anidado). Edición: post-guardado redirige a `/vehicles/:id` (antes `/vehicles`).
- Tests: 7 files / 80 tests PASS (detalle 11, api +13, listado +2 navegación, edit redirect) + build OK (ruta dinámica `/vehicles/[id]` registrada).

### Spec (commit `2d1806f`)

- `docs/specs/vehicle-detail-flow.md` (nueva): problema, objetivos, actores, D-046..D-048 + matiz taller post-MVP, contrato backend, journeys owner/shared, RF-1..RF-7, alcance dentro/fuera, decisiones técnicas, criterios de aceptación (11), dependencias, riesgos (incluye blocker de tests de autorización).

## Deuda / decisiones pendientes detectadas en el cierre

1. **Fotos de taller (mecánico) antes/después del servicio — post-MVP (decisión del usuario 2026-09-11):** requiere contexto workshop + vínculo foto ↔ service record/work order + autorización por membresía + posible campo de actor/origen en `VehiclePhoto` (hoy solo `key`/`caption`/`isPrimary`). No bloquea D-048; se habilita cuando exista el flujo de taller.
2. **Soft-deleted en `GET /:id` sigue abierto** (ticket follow-up sistémico de soft-delete filtering, Sección 18 ítem 2). F-013 NO lo empeora: los guards validan ownership/access, no el estado del vehículo. Decisiones de producto pendientes: archivo/retirados, reactivación, 404 vs 410.
3. **Lint del controller (pre-existente):** `ForbiddenException` importado sin uso (presente en HEAD) y patrón `this.storage.getSignedUrl!(key)` con `no-unnecessary-type-assertion` replicado del código original (L221/L294). Ticket cosmético de limpieza aparte; no se ejecutó lint global (`--fix`) fuera de scope.
4. **URLs firmadas expiran (3600s):** el frontend degrada a placeholder si la URL venció; refresh planificado con `expiresAt`/`urlExpiresAt` (futuro).
5. **`?page=abc` → NaN** (deuda preexistente): se arreglará con el query-DTO cuando lleguen los filtros marca/modelo (D-045 post-MVP). NO se tocó.

# 21. Registro (2026-09-11): F-014 Timeline del Vehículo end-to-end (D-050..D-055)

## Objetivo

Mostrar en la vista de detalle una sección "Historial" con los eventos del vehículo ordenados cronológicamente (más reciente primero): transfers, kilometrajes y cambios de propiedad. F-014 es el "Timeline vacío" del roadmap (sin episodios de taller, que son F-020+). El backend ya existía (`GET /api/vehicles/:id/history`); esta iteración fue **frontend puro** (cero cambios de backend).

## Decisiones de producto confirmadas (2026-09-11)

### D-050 — Alcance del timeline: solo transfers, mileages y ownerships

- Consistente con el roadmap (F-014 = "Timeline vacío"). Service records, appointments, work orders y estimates son F-020+ (CareEpisodes, Fase 2). El módulo maintenance tiene su propio endpoint (`GET /maintenance/vehicles/:vehicleId/history`) que se consumirá cuando lleguen los CareEpisodes.

### D-051 — Ubicación: sección "Historial" dentro de la página de detalle (`/vehicles/[id]`)

- Quinta Card debajo de Kilometraje (Ficha → Fotos → Documentos → Km → Historial). Ruta separada `/timeline` descartada: sin beneficio en MVP y agrega navegación.

### D-052 — Orden y desempate: cronológico desc

- Timestamp canónico: `createdAt` (transfers), `recordedAt` (mileages), `startsAt` (ownerships). Sort estable por fecha desc; empates conservan orden de inserción (transfers → mileages → ownerships).

### D-053 — Sin filtros, sin paginación, sin rango de fechas en MVP

- El volumen en MVP es bajo. Los filtros (tipo, rango, actor, búsqueda) son post-MVP.

### D-054 — Transfers: todos los estados se muestran como entries

- `completed`/`pending`/`rejected`/`cancelled`/`expired` → "Transferencia completada/pendiente/rechazada/cancelada/expirada" (cada transfer es un evento visible). Si el volumen se vuelve ruidoso, filtrar post-MVP.

### D-055 — Ownerships: entries de cambio de titular

- "Inicio de propiedad" (primer ownership, lógica asc por `startsAt`) o "Propiedad transferida a [nombre]" (si hay previa). Actor = titular; notas si existen.

## Decisión técnica validada (2026-09-11)

1. **Merge en frontend (lógica pura testeable):** `mergeHistory()` vive en `frontend/src/lib/vehicle-history.ts` (no inline en la página de ~1200 líneas), transforma los 3 arrays del backend en `TimelineEntry[]` ordenados desc. El backend NO se toca (el endpoint ya trae todo; no paginar/filtrar en MVP).
2. **Consulta de history paralela** al patrón existente de photos/documents (`["vehicle", id, "history"]`, `retry: false`), sin `enabled` guard (consistencia con la página).
3. **`VehicleOwnership.notes` agregado al tipo frontend** (aditivo, lo expone el backend en history). `VehicleTransferStatus` como union de los 6 valores del enum Prisma.
4. **PII:** el frontend solo renderiza lo que llega; el backend ya controla emails (Security Review #13). Sin emails en la UI.

## Cambios técnicos aplicados — Frontend (commit `e7fab73`)

- `types/vehicle.ts`: + `VehicleTransferStatus`, `VehicleTransfer`, `VehicleHistoryResponse`; `VehicleOwnership.notes?: string | null`.
- `api.ts`: + `getVehicleHistory(vehicleId)`.
- `src/lib/vehicle-history.ts` (nuevo): `mergeHistory()` + `mileageSourceLabel()` (helper de labels movido del componente para evitar tablas divergentes) + `formatTimelineDate()`.
- Página `/vehicles/[id]`: quinta Card "Historial" con loading (spinner + `role="status"`), error + Reintentar, empty ("Sin eventos registrados"), lista `<ol>` con icono/título/fecha/actor/notas.
- Tests: 9 files / 98 tests (+18: merge 11 → 5 estados D-054 + orden desc + Inicio de propiedad vs transferida; sección 6 → render/loading/error/empty; api 1). Build OK.

### Spec (commit `d4f0f86`)

- `docs/specs/vehicle-timeline-flow.md` (nueva): problema, objetivos, actores, D-050..D-055, contrato backend sin cambios, user journey, RF-1..RF-7, alcance dentro/fuera, criterios de aceptación (6), dependencias, riesgos.

## Deuda / decisiones pendientes detectadas en el cierre

1. **Service records / appointments / work orders / estimates fuera del timeline** (F-020+, CareEpisodes): el propietario que ya tiene actividad de taller registrada no la verá en "Historial" hasta esa fase. Es el alcance decidido (D-050), no un bug.
2. **`vehicle.transferred` event muerto:** la clase `VehicleTransferredEvent` existe pero no se emite en ningún handler. Cuando lleguen los CareEpisodes (F-020+) o una UI de transfers completa, decidir si la timeline consume eventos o sigue leyendo la tabla directamente (read-path actual).
3. **Decisiones pendientes registradas en UNIFIED-BASELINE:** si `history.view` / `vehicle.history.read` deben gatear los endpoints de history (hoy ownership-scoped sin PermissionsGuard) — se resolverá con el contexto workshop.
4. **Todos los estados de transfer visibles (D-054):** si el usuario los encuentra ruidosos (ej. transfers rejected/expired), filtrar post-MVP.
5. **Emails en transfers:** `fromUser`/`toUser` se muestran sin email en todos los casos (el handler solo expone email en ownerships para owner activo). Si una futura UI de transfers lo requiera, revisar PII.
## Objetivo

Completar el journey **"el taller registra el ingreso (check-in) de un vehículo"** end-to-end: selector de contexto WORKSHOP en el frontend + crear CareEpisode (`open`) con datos de check-in. Primera iteración de la Fase 2 (F-020), la única del roadmap que introduce la entidad central `CareEpisode` (D-005, resuelto parcialmente con policy MVP). El propietario sigue sin poder registrar servicios propios (iteración 2-2).

## Decisiones de producto confirmadas (2026-09-11) — P2-1..P2-6 (usuario)

### D-056 — F-020 alcance: solo el taller crea CareEpisodes (P2-1)

- El registro de atenciones es actividad del taller (D-024 A2 ACCEPTED, contexto WORKSHOP obligatorio). El propietario registrando servicios propios (`source=owner`) es la iteración 2-2 (requiere amendar D-024 A2 parcialmente — decisión aparte).

### D-057 — Walk-in permitido: appointment NO obligatorio (P2-2)

- `Appointment = reserva`; `CareEpisode = atención efectivamente iniciada` (D-023). El episodio nace en el check-in (el vehículo ingresa), con o sin appointment previo. `appointmentId` opcional; si viene, debe pertenecer al vehículo y al taller del contexto.

### D-058 — Primer contacto taller↔vehículo por placa (P2-3)

- El taller puede crear un episodio sobre cualquier vehículo existente (lookup por placa exacta) aunque no tenga historial previo. Es el onboarding natural (el taller atiende el vehículo de un cliente). El episodio crea la asociación taller↔vehículo (derivada, D-019 PENDING), visible en la timeline del propietario. Mitigaciones: WorkshopOnly + Throttler 30/60s en el lookup + auditoría vía `createdByMemberId`. El handler valida existencia por `findUnique`, SIN `assertVehicleAccess` full mode (ampliación deliberada de superficie, documentada en AC de la spec).

### D-059 — Permiso `care-episode.create` para owner + mechanic (P2-4)

- Employee NO (se queda solo con appointment). Convención: `module: 'care-episode', resource: 'care-episode', action: 'create'`. Seed idempotente (upsert por code + links por roleId_permissionId).

### D-060 — Trust / nivel de confianza: DIFERIDO (P2-5)

- El Trust Profile es conceptual (ROADMAP 0); no se implementa infraestructura de confianza en esta iteración. La UI puede mostrar "Registrado por {taller}" como dato informativo (sin sistema de trust).

### D-061 — Frontend mínimo de taller (P2-6)

- Selector de contexto (dropdown en header, desde `workshopMemberships`) + página "Nueva atención" (lookup por placa → check-in). Contexto en memoria (D-021 PENDING), por-request vía headers (D-020 A1). SIN la UI completa de taller (Fase 4: F-040..F-045).

## Decisiones técnicas validadas por el Tech Lead (2026-09-11)

1. **Módulo nuevo `src/modules/care-episodes/`** (no extender MaintenanceModule): CareEpisode es entidad central del dominio (ADR-005/D-005), no "un write más de maintenance". Controller + commands + queries + events; sin repository (handler usa `PrismaService`, patrón maintenance).
2. **Lookup fuera de vehicles:** `GET /api/care-episodes/lookup?plate=` (no `GET /vehicles/lookup`). Evita el foot-gun de `@Get(':id')` (F-012) y no contamina el controller PERSONAL-strict (D-035). Guards: Jwt+Context (clase) + WorkshopOnly + Throttler 30/60s (método). Sin permiso granular (el ContextResolver ya valida membership activa).
3. **FKs aditivas con `onDelete: Restrict`** (ServiceRecord/WorkOrder/Estimate.careEpisodeId): ADR-005 T3 clasifica estas entidades como categoría histórica (NO delete físico); `SetNull` destruiría la trazabilidad. Columnas NULLABLE (aditivas, sin backfill); T4 (`careEpisodeId` requerido) se satisface en F-021/F-022 (deuda registrada, no es error). Solo `Appointment` del episodio conserva `SetNull` (patrón `WorkOrder.appointmentId`).
4. **Guard order:** WorkshopOnlyGuard ANTES de PermissionsGuard (evita bypass de super_admin desde PERSONAL; verificado por test de matriz).
5. **Rate-limit existente:** `@nestjs/throttler` (add-on por endpoint, NO global en app.module). `@Throttle({ default: { limit: 30, ttl: 60_000 } })` en lookup: 30/60s mitiga enumeración sin romper UX de check-in (el default 10/60s sería demasiado agresivo para búsquedas legítimas).
6. **Evento `care-episode.created`** (extiende BaseEvent) emitido SOLO tras éxito de persistencia; in-process EventEmitter2 sin outbox (decisión de arquitectura existente).
7. **Frontend:** store `active-context` puro + `useSyncExternalStore` (sin librería nueva); inyector `beforeRequest` de ky; **exclusión de TODAS las rutas `auth/*`** (más amplia que las 5 enumeradas en la spec — aceptada: el ciclo de cuenta nunca debe arrastrar contexto, un contexto stale en `/auth/me` rompería el bootstrap con 403 INVALID_CONTEXT); `logout()/.clearSession()` resetean el contexto a `null` (próximo login en PERSONAL limpio).

## Cambios técnicos aplicados — Backend (commit `feat(care-episodes)`)

- `schema.prisma` + migración `20260911180704_add_care_episodes` (ADITIVA, sin backfill): modelo `CareEpisode` (`care_episodes`), enum `CareEpisodeStatus { open delivered cancelled }`, FKs Restrict (vehicle/workshop/branch/createdByMember), appointment SetNull, índices `[vehicleId, createdAt]`/`[workshopId, createdAt]`/`[status]`, FK nullable `careEpisodeId` en ServiceRecord/WorkOrder/Estimate (Restrict).
- `src/modules/care-episodes/` (nuevo): controller (`POST /api/care-episodes` guard chain Jwt+Context+WorkshopOnly→Permissions+`care-episode.create`; `GET /api/care-episodes/lookup?plate=` con Throttler 30/60s y datos mínimos sin VIN/engineNumber/owner), command + handler create (validaciones vehículo/branch/appointment, status open, checkedInAt), query lookup (placa normalizada trim+uppercase), evento, DTO.
- `app.module.ts`: `CareEpisodesModule` registrado después de MaintenanceModule.
- `seed.ts`: permiso `care-episode.create` (62 total) + links owner/mechanic (employee NO); idempotente.
- Tests: +17 (handler 7, lookup 4, controller matriz 6) → **29 suites / 264 tests**; build OK; smoke test de arranque OK (rutas mapeadas, sin errores).

## Cambios técnicos aplicados — Frontend (commit `feat(frontend)`)

- `src/lib/active-context.ts` + `src/hooks/use-active-context.ts`: store `null` = PERSONAL | `{ type: 'WORKSHOP', workshopId }` con `useSyncExternalStore`.
- `src/lib/api.ts`: inyector `beforeRequest` (headers workshop, excluye rutas `auth/*`); `careEpisodeApi.lookupVehicleByPlate()` + `careEpisodeApi.createCareEpisode()`; `workshopApi.getWorkshop()` (branches reales del backend).
- `auth-provider.tsx`: `clearSession()` resetea contexto; `authApi.logout()` también en `.finally` (incluye fallo de red).
- `components/layout/workshop-selector.tsx` + header del dashboard (dropdown por taller + link "Nueva atención" visible solo con WORKSHOP activo; sin membresías no renderiza — journey PERSONAL intacto).
- Página `/(dashboard)/atenciones/nueva`: lookup por placa → branch preseleccionada (GET /workshops/:id) → check-in (RHF+zod) → POST → éxito ("Atención ingresada OK — vehículo {placa}"); estados 404/429+Reintentar/5xx/403; sin taller seleccionado → guía. Ruta protegida en proxy.
- Tests: +24 → **13 files / 122 tests**; build OK (Next 16.3.4, TypeScript estricto).

### Spec (commit `docs: spec F-020`)

- `docs/specs/care-episode-create-flow.md` (nueva, v2): problema, objetivo, actores, P2-1..P2-6, journey, flujos alternativos, RF-1..RF-6, contrato backend validado por TL (correcciones 1-7 incorporadas), alcance dentro/fuera, criterios de aceptación (backend + frontend + calidad), dependencias, riesgos. Aprobada por TL antes de implementar.

## Deuda / decisiones pendientes detectadas en el cierre

1. **PDP — Selector no filtra por permiso `care-episode.create`:** el dropdown muestra todas las membresías; el backend enforcea con 403 controlado. Filtrar por permiso (¿global o por-taller?) es decisión de F-021/F-023.
2. **PDP — Branches en sesión:** la página usa `GET /api/workshops/:id` para las sucursales (no están en `/auth/me`). Si el producto quiere evitar esa llamada por sesión, agregar sucursales a `/auth/me` (decisión para iteración 2-2 / contexto taller completo).
3. **Transitoriedad ADR-005 T4:** `careEpisodeId` NULLABLE en ServiceRecord/WorkOrder/Estimate; la vinculación obligatoria llega con F-021/F-022 (ciclo de vida del episodio).
4. **`mileageIn` vs `VehicleMileage`:** ¿el kilometraje de ingreso del check-in debe registrar también un `VehicleMileage` con `source: workshop`? Afecta al timeline F-014 → decidir en iteración 2-2.
5. **¿Un vehículo puede tener más de un episodio `open` simultáneo?** (partial unique index si aplica) → F-021.
6. **`vehicle.transferred` event muerto** (deuda previa, F-014): se mantiene abierta; decidir con CareEpisodes/F-024 si la timeline consume eventos o sigue leyendo la tabla.
7. **Permisos fantasma de workshops (deuda pre-existente):** `workshop.roles.create/update/delete` y `workshop.specialties.manage` existen en controllers pero no en seed → 403 para no-super_admin. Fuera de F-020; registrar para una pasada de workshops.
8. **Build warnings multi-lockfile** (backend + frontend): cosmético; considerar `turbopack.root` o consolidar lockfiles al abordar el build.

# 23. Registro (2026-09-12): Iteración 2-2 — Servicios del propietario + verificación del taller (D-062..D-068)

## Objetivo

Amendar parcialmente D-024 A2 para habilitar el journey **"el propietario registra un servicio propio y el taller lo verifica"** (F-020+): el origen (`source`) del episodio se declara en la creación y **nunca cambia**; la confirmación del taller es una afirmación auditable superpuesta. Incluye búsqueda pública de talleres y cola de verificaciones del taller.

## Decisión de producto (usuario, 2026-09-12): del puntaje al modelo discreto

- El usuario propuso un "nivel de veracidad" numérico (4/10) para los servicios registrados por el propietario. El PM reformuló: **el origen no se puntúa, se declara** (`source='owner' | 'workshop'`); la verificación es una afirmación binaria (`unverified | verified`) que se superpone sin mutar el origen. **Puntaje 4/10 descartado explícitamente.**

## Decisiones de producto confirmadas (2026-09-12)

### D-062 — Amend parcial de D-024 A2: el owner crea servicios propios

- Nuevo `POST /api/care-episodes/owner` (contexto PERSONAL): el propietario vigente crea `care_episode` `source='owner'` SOLO sobre vehículos owned (`assertOwnership`, no acceso compartido). El resto de los writes del módulo maintenance sigue WORKSHOP-only (D-024 A2 ACCEPTED inalterado). Los episodios del propietario son *ingresos de servicio*, no atenciones de taller.

### D-063 — `source` derivado del contexto/path; origen inmutable

- El source es constante del path (`/owner` → `owner`, `/` → `workshop`). Cualquier `source` en el body es **stripped silenciosamente** por whitelist (decisión PM; el TL propuso rechazo duro → descartado para no acoplar el contrato al enum). Un episodio jamás cambia de origen.

### D-064 — Confianza discreta, no puntaje

- `CareEpisodeVerification { unverified | verified }` (minúsculas). UI source-aware: episodio owner sin verificar → "Registrado por el propietario"; verificado → "Verificado por {taller}". Sin puntajes numéricos.

### D-065 — Estado de nacimiento según origen

- Owner: `status='delivered'` (serviceDate retroactivo por naturaleza; sin check-in). Workshop: `status='open'` (F-020 intacto).

### D-066 — Taller responsable: XOR `workshopId` | `workshopName`

- `workshopId` proviene de la búsqueda pública acotada `GET /api/workshops/search?q=` (sin membresía; PII mínima `{id, name, logoUrl?, city}`; sin taxId/email/branches); `workshopName` es texto libre ≤150. Ambos o ninguno → 400.
  > **Enmienda (2026-11-13):** el taller que recibe un episodio en su cola ahora puede **rechazarlo** además de confirmarlo o ignorarlo → **D-202..D-205** (`POST /api/care-episodes/:id/reject`, RF-9). El registro no se borra ni se oculta.

### D-067 — Permiso `care-episode.verify` para owner + mechanic

- Employee NO. Convención `module/resource: 'care-episode', action: 'verify'`. Seed idempotente.

### D-068 — `mileageIn` del propietario: informativo

- No genera `VehicleMileage` (a diferencia del flujo taller). El timeline F-014 sigue sin kilometrajes de taller — deuda de la iteración.

## Decisiones validadas por el Tech Lead (2026-09-12) — ajustes #1–#9 de la spec

1. **Dos rutas separadas** (no dualidad en un POST): `/` (F-020, guards intactos) + `/owner` (sin PermissionsGuard; `assertOwnership`; Throttler 30/60s).
2. **Enums minúsculas** + mapping UI source-aware (contrato, no decisión de frontend).
3. **Migración aditiva** `20260911201057_add_care_episode_owner_source`: FKs debilitadas a NULLABLE exigen relaciones opcionales + back-relations (`User.careEpisodesCreated`, `WorkshopMember.verifiedCareEpisodes`); enums con defaults constantes (source='workshop', verification='unverified') — sin backfill manual.
4. **Search anti-colisión:** controller nuevo registrado ANTES de `WorkshopsController` (foot-gun `@Get(':id')`, patrón F-012); `escapeLike()`; `q` min 2 chars; sin match → `200 []`; limit 10; Throttle 30/60s.
5. **Strip silencioso por whitelist** (decisión PM; ver D-063).
6. **Verify atómico** con `updateMany` condicional: 404 otro taller (no revelar existencia), 200 idempotente mismo taller, 409 ya verificado por otro, 403 `source='workshop'`.
7. **Cola con `limit` default 50 / max 100**, orden `serviceDate` asc.
8. **`serviceDate` ≤ fin de día UTC** (sin `user.timezone`).
9. **Ruta frontend propietario** `(dashboard)/vehicles/[id]/servicios/nueva` gated `isVehicleOwner && PERSONAL`; página taller "Verificaciones" gated WORKSHOP. **Sin CHECKs SQL** (enforcement en handlers + tests de matriz).

## Cambios técnicos aplicados — Backend (commit `feat(care-episodes): owner service records + verification`)

- `schema.prisma` + migración aditiva `20260911201057_add_care_episode_owner_source`: enums `CareEpisodeSource`/`CareEpisodeVerification`; campos `source`, `verification`, `title`, `serviceDate`, `workshopName`, `createdByUserId` (FK User), `verifiedByMemberId` (FK WorkshopMember, relación `VerifiedCareEpisodes`), `verifiedAt`; `workshopId`/`branchId`/`createdByMemberId`/`checkedInAt` → NULLABLE; back-relations; índices `(workshopId, source, verification)` y `(createdByUserId)`. BD aplicada (12 migraciones), sin `db:reset`.
- `src/modules/care-episodes/`: `POST /api/care-episodes/owner` (contexto PERSONAL obligatorio → 403; ownership; XOR taller; `serviceDate` ≤ fin de día UTC; persiste `source='owner'`+`delivered`+`unverified`+`createdByUserId`; emite `care-episode.created` con payload extendido), `GET /api/care-episodes/verifications` (cola owner+unverified del taller; limit 50/100; PII mínima sin email/teléfono), `POST /api/care-episodes/:id/verify` (updateMany atómico; 404/200/409/403; evento nuevo `care-episode.verified`).
- `src/modules/workshops/`: `GET /api/workshops/search?q=` en controller nuevo registrado ANTES de `WorkshopsController`; `contains`+insensitive con `escapeLike`; solo activos; `{id, name, logoUrl, city}`.
- `seed.ts`: permiso `care-episode.verify` (63 total) + links owner/mechanic (employee NO); re-ejecutado idempotente.
- Tests: +6 suites / +42 → **35 suites / 306 tests**; build OK. POST `/` de F-020 intacto (solo la firma del evento `care-episode.created` se extendió, sin listeners afectados).

## Cambios técnicos aplicados — Frontend (commit `feat(frontend): owner services + verifications`)

- Página `(dashboard)/vehicles/[id]/servicios/nueva`: form RHF+Zod (título, fecha máx hoy, km, notas), taller XOR (`workshopId` vía búsqueda con debounce 400ms | `workshopName` texto libre), estados 400/403/404/429+Reintentar/5xx/red, éxito con mensaje de confianza (D-064) + "Registrar otro".
- Botón "Registrar servicio" en `/vehicles/[id]` visible solo `isVehicleOwner && PERSONAL` (UX; enforcement real en backend).
- Página `(dashboard)/atenciones/verificaciones` (link en header gated WORKSHOP): cola `GET /care-episodes/verifications`, confirmar vía `window.confirm` → `POST /:id/verify`, badge "Verificado por {taller}", errores por item (403/404/409), empty/loading/error+Reintentar, sin taller → guía.
- Tipos `CareEpisodeSource`/`CareEpisodeVerification`/`CreateOwnerCareEpisodeInput`/`CareEpisodeVerificationItem`/`WorkshopSearchResult`; API `careEpisodeApi.createOwnerCareEpisode/getCareEpisodeVerifications/verifyCareEpisode` + `workshopApi.searchWorkshops`.
- Sin dependencias nuevas; inyector de contexto y `/atenciones/nueva` intactos. Tests: +31 → **16 files / 153 tests**; build OK.

### Spec (commit `docs: spec owner service records verification flow`)

- `docs/specs/owner-service-records-verification-flow.md` (nueva, v2 aprobada por TL con ajustes #1–#9 incorporados): problema, objetivo, actores, D-062..D-068, journey owner + taller, flujos alternativos (404/200 idempotente/409/403), RF-1..RF-8, contrato backend validado, alcance dentro/fuera, criterios de aceptación (backend + frontend + calidad, 14), dependencias, riesgos.

## Deuda / decisiones pendientes detectadas en el cierre

1. **Contrato del 200 de `POST /api/care-episodes/:id/verify`:** el frontend tipa la respuesta como `CareEpisode` (`ky.json()`); fijar en la spec el body exacto del 200 (si el backend responde 200 sin body, `ky.json()` fallaría). Verificación E2E pendiente.
2. **`q` URL-encoded en search (workshops):** comportamiento correcto (ky encodea el search param); solo nota de test, sin break.
3. **PDP-1 / PDP-2 heredadas de F-020** siguen abiertas (selector sin filtro por permiso `care-episode.create`; branches no están en `/auth/me`).
4. **T4 heredada:** `careEpisodeId` NULLABLE en ServiceRecord/WorkOrder/Estimate (vinculación obligatoria con F-021/F-022).
5. **`vehicle.transferred` event muerto + `mileageIn` de taller → `VehicleMileage`:** abiertas (D-068 difiere solo para el owner).
6. **Permisos fantasma de workshops** (deuda pre-existente): se mantiene para la pasada de workshops.

---

# 24. Registro (2026-09-15): CareEpisodes en el Timeline del Vehículo (D-069..D-076)

## Objetivo

Cerrar la deuda F-014 §1: mostrar los **CareEpisodes** del vehículo (tanto `source=owner` como `source=workshop`) dentro de la sección "Historial" del detalle (`/vehicles/[id]`), integrados al merge cronológico existente (D-052), con su estado de verificación visible. Trabajo end-to-end backend + frontend, sin migración de base de datos (los datos ya existen desde F-020 / 2-2).

Decisión de producto confirmada por el usuario 2026-09-15; especificación: `docs/specs/care-episode-timeline-flow.md` (validada por Tech Lead, ajustes §4.1–§4.4 incorporados).

## Decisiones de producto

### D-069 — Incluir CareEpisodes en el timeline del vehículo (ambos sources)

- La "historia clínica" del vehículo incluye los episodios del propietario (`source=owner`) y los de talleres (`source=workshop`).
- Fuente: `GET /api/vehicles/:id/history` se amplía con un 4º array `careEpisodes` (Opción A aprobada por TL; endpoint paralelo descartado). El endpoint de maintenance (`GET /maintenance/vehicles/:id/history`) NO se toca (F-021+, otra capa).

### D-070 — Timestamp canónico del episodio para ordenar (merge)

- `serviceDate` cuando existe; workshop sin `serviceDate` (nace `open` en check-in) → `checkedInAt ?? createdAt`.
- El resto del merge no cambia (D-052): transfers `createdAt`, mileages `recordedAt`, ownerships `startsAt`.
- Implementación validada: sort en JS post-query con clave `serviceDate ?? checkedInAt ?? createdAt` desc + tiebreak `createdAt` desc (el `orderBy` compuesto de Prisma NO equivale al coalesce — rechazado por TL).

### D-071 — Título y actor del episodio en el timeline (fallbacks definidos)

- Contrato: `title: string | null` (no se normaliza en el handler).
- Fallback de UI: `title` presente → se usa; `title` null + workshop → "Atención de taller"; `title` null + owner → "Servicio registrado".
- Owner: actor "Registrado por el propietario"; badge **solo si `verification === "verified"`** → "Verificado por {nombre del taller}".
- Fuente del taller: **`workshop?.name ?? workshopName`** (relación viva con fallback al snapshot de texto libre). El gate del badge es `verification === "verified"` — nunca por presencia de `workshop`.
- Workshop: actor "Taller {workshop?.name ?? workshopName}"; sin badge de verificación (origen confiable, D-064).
- Se muestran todos los estados (`open/delivered/cancelled`), consistente con D-054. Episodio `cancelled` → título con sufijo "(cancelada)".
- Copy de la Card Historial: "Atenciones, transferencias, kilometraje y cambios de propiedad."

### D-072 — PII y acceso compartido

- El historial ya controla emails (Security Review #13). Los episodios solo exhiben: título, fechas, km, estado, taller (nombre), notas del cliente — sin exposición nueva.
- Acceso compartido ve los episodios (consistente con D-046). Sin cambios de guard en `assertVehicleAccess`.

### D-073 — Sin paginación ni filtros en MVP

- Igual que el resto del timeline (D-053): volumen esperado bajo; los episodios se traen completos (orden desc por timestamp canónico).

### D-074 — Modal de confirmación al crear servicio (owner)

- Al confirmar el registro de un servicio desde el form del propietario, se muestra un modal antes de enviar.
- Texto: **"No podrás editar ni cancelar este registro desde tu cuenta. Solo el taller asignado podrá gestionarlo. ¿Confirmás el registro?"**
- Cancelar → el form vuelve editable (no envía). Confirmar → se envía `POST /api/care-episodes/owner`.
- Sin cambios backend (el propietario ya no puede editar: no existe endpoint de edición). Modal = pura UX de transparencia, integrado en 2-3 por costo bajo.

### D-075 — Edición y cancelación de episodios: solo el taller asignado — *regla capturada, fuera de 2-3*

- Regla de producto confirmada (2026-09-15): editar/cancelar un care-episode es operación exclusiva del taller asignado (`workshopId`), desde contexto workshop (WorkshopGuard). El propietario nunca edita ni cancela sus propios registros.
- No se implementa en 2-3. Iteración candidate 2-5: requiere `PATCH /api/care-episodes/:id` o `POST /:id/cancel`, decisiones sobre campos editables (nunca source/verification/workshopId), invalidación de verificación al editar, auditoría, seed de permisos y Security review.

### D-076 — Vehículos anteriores (ex-propietarios): corte por propiedad — *Opción B, fuera de 2-3*

- Regla confirmada (2026-09-15, Opción B): un ex-propietario puede acceder a la ficha e historial de un vehículo que ya no posee, pero **solo ve los eventos hasta el final de su ownership** (no ve atenciones futuras del nuevo dueño).
- No se implementa en 2-3. Iteración candidate 2-4: cambio en `assertVehicleAccess`/`VehicleAccessService`, regla de filtrado (fechas ≤ `endsAt` del último ownership), vista "Vehículos anteriores", acciones bloqueadas, Security review.

## Decisiones técnicas validadas por el Tech Lead (2026-09-15)

1. **Opción A — ampliar `GET /api/vehicles/:id/history`** (mismo guard `assertVehicleAccess`, D-046 + super_admin); endpoint paralelo descartado. Arrays existentes byte-compatibles.
2. **`select` explícito en `careEpisode.findMany`** (defensa en profundidad, patrón Security Review #13): `id, title, serviceDate, status, source, verification, mileageIn, customerNotes, checkedInAt, createdAt, workshopName, workshop { id, name }`. Excluidos: `internalNotes` (PII taller, NUNCA en payload), `customerComplaint`, `closedAt`, `updatedAt`, `createdByUserId`, `createdByMemberId`, `verifiedByMemberId`, `verifiedAt`, `branchId`, `appointmentId`, `vehicleId`.
3. **Sin `orderBy` en Prisma** — orden en JS post-query por clave D-070 desc + tiebreak `createdAt` desc; `orderBy` compuesto rechazado por TL (no equivale al coalesce cuando `serviceDate` es null y `checkedInAt` está seteado).
4. **Sin mapper**: el `select` de Prisma elimina los campos sensibles en la frontera de la query; los specs existentes hacen property-checks, no `toEqual` del objeto completo.
5. **Frontend:** tipos nuevos (`VehicleCareEpisode` ligero — NO reutilizar el modelo del crear, `title` es `string | null`); `TimelineEntryType` gana `"care"`; inserción de cares después de ownerships en `mergeHistory` (empates por orden estable desc); factory `makeHistory()` del test unitario devuelve `careEpisodes: []` por defecto (si no, rompen los 153 tests frontend en compile).

## Cambios técnicos aplicados

### Backend

- `get-vehicle-history.handler.ts`: 4º `careEpisode.findMany` en el `Promise.all` (select explícito, sin filtro por status), `sortCareEpisodes()` privado (clave `serviceDate ?? checkedInAt ?? createdAt` desc + tiebreak `createdAt` desc).
- `get-vehicle-history.handler.spec.ts`: `prismaMock.careEpisode` agregado + stubs `[]` en los tests existentes + tests nuevos (sort con nulls mixtos, tiebreak, select sin keys sensibles, shape `workshop`, episodio `cancelled` incluido).

### Frontend

- `types/vehicle.ts`: `VehicleCareEpisode` nuevo + `careEpisodes` en `VehicleHistoryResponse`.
- `lib/vehicle-history.ts`: `mergeHistory()` integra cares (timestamp D-070, inserción tras ownerships), `TimelineEntryType` gana `"care"`, `mileageSourceLabel`/format helpers extendidos.
- Página `/vehicles/[id]`: render de episodios en la Card Historial (fallbacks D-071, badge "Verificado por...", actor taller/propietario, sufijo "(cancelada)", notas), íconos lucide reemplazan emojis.
- `servicios/nueva`: modal de confirmación D-074 (Dialog) antes de enviar.
- Componentes nuevos reutilizables: `components/ui/empty-state.tsx`, `components/ui/badge.tsx`, `components/ui/dialog.tsx`, `components/vehicle/vehicle-card.tsx`, `components/vehicle/vehicle-header.tsx`.
- Layout dashboard: nav móvil (hamburguesa), items por contexto.

## Deuda / decisiones pendientes detectadas en el cierre

1. **Editar/cancelar episodios** (D-075) → iteración candidate 2-5.
2. **Ex-propietarios corte por propiedad** (D-076) → iteración candidate 2-4 (cambia `assertVehicleAccess`, listado, UI; Security review).
3. **Timeline muestra TODOS los episodios del vehículo que el caller puede ver** (D-069 no filtra por ownership del caller); el filtrado por propiedad es exclusivo de 2-4.
4. **`careEpisodes` del history: sin paginación** (D-073); si escala, TL propone paginar el timeline completo, no un endpoint paralelo.

---

# 25. Registro (2026-09-15): Panel de Transferencias, Alias y QR (D-077..D-091)

## Objetivo

Definir las decisiones de producto para la funcionalidad de **transferencia de propiedad de vehículo** de extremo a extremo, incluyendo el panel de transferencias (Fase 1), el alias de usuario tipo billetera virtual (Fase 2) y la transferencia por QR presencial/concesionaria (Fase 3). Se trabaja en coordinación con UX/UI, Frontend Tech Lead y Backend Tech Lead.

## Contexto

- El backend de transferencias ya está implementado: `POST /vehicles/:id/transfer`, `GET /vehicles/transfers/incoming`, `GET /vehicles/transfers/outgoing`, `PATCH /vehicles/transfers/:id/accept|reject|cancel`.
- Modelos existentes: `VehicleTransfer`, `VehicleOwnership` (con `startsAt`/`endsAt`), `VehicleTransferEvent`.
- El frontend tiene los tipos y el timeline, pero falta la integración con las APIs de transferencia.
- Se elige el flujo **Panel dedicado** (Flujo 2) por sobre el Modal directo (Flujo 1) para el MVP.

---

### D-077 — Alias de usuario editable (tipo billetera virtual)

**Estado:** `ACCEPTED`
**Tipo:** Product / Domain / Data
**Prioridad:** P1

#### Decisión

El usuario posee un **alias público editable** (`@usuario`, formato `^[a-z0-9._-]{3,30}$`), único case-insensitive, que se utiliza como identificador humano en transferencias en lugar del email (PII). El alias es **inmutable mientras exista una transferencia pendiente** que lo use como identificador.

#### Razón
- El email es PII que no debe exponerse en contratos de transferencia.
- El alias es estable frente a cambios de email y da control sobre la identidad pública.
- Consistente con D-003 (User = cuenta + actor en MVP).

#### Impacto
- Backend: columna `User.alias` (unique, guardado en lowercase) + `lastAliasChangedAt`.
- Frontend: campo en perfil, validación en vivo, display en transferencias y timeline.

#### Alternativas descartadas
- Derivado del email (expone PII, se rompe al cambiar email).
- Autogenerado `@firstName-randomNumber` (impersonal, difícil de recordar).

---

### D-078 — Respuestas simétricas de transferencia (fromUser + toUser)

**Estado:** `ACCEPTED`
**Tipo:** Backend Contract / Frontend
**Prioridad:** P1

#### Decisión

Todos los endpoints de transferencia (`incoming`, `outgoing` y mutaciones) retornan **ambos** `fromUser` y `toUser` con `{ id, firstName, lastName, alias }`. **Nunca** el email de la contraparte (solo la sesión ve su propio email).

#### Razón
- El contrato actual es asimétrico (incoming solo `fromUser`, outgoing solo `toUser`), obligando al frontend a inferir el actor local desde la sesión — conocimiento procedural frágil.
- Un contrato simétrico es determinista y permite un único renderer.

#### Impacto
- Backend: ampliar includes en `get-incoming-transfers`, `get-outgoing-transfers` y mutaciones.
- Frontend: eliminar la inferencia de sesión; menos casos especiales.

#### Alternativas descartadas
- Mantener asimetría (conocimiento implícito frágil).
- Simetría solo en queries (mutaciones inconsistentes).

---

### D-079 — Conflicto QR pendiente: rechazar con error (1 QR activo por vehículo)

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

#### Decisión

Si al generar un QR ya existe uno pendiente para el vehículo, el sistema **rechaza con error 409 CONFLICT** y mensaje claro (ya existe un QR pendiente, su vencimiento y CTA de revocación explícita). El invariante es **un solo QR pendiente activo por vehículo**.

#### Razón
- Un QR es un bearer con capacidad transaccional real. Auto-revocar puede inutilizar silenciosamente un QR legítimo ya entregado (ej. QR de concesionaria impreso), destruyendo una transacción en curso: erosiona la confianza.
- La revocación es una acción explícita del owner, no un efecto secundario silencioso.

#### Impacto
- Backend: 409 CONFLICT con detalle.
- Frontend: estado de error en el panel con acción "Revocar QR existente".

#### Alternativas descartadas
- Auto-revocar el anterior (riesgo de romper transacciones legítimas).
- Warning y elegir (complejidad para caso raro).

#### Nota de implementación
- Revocar un QR pendiente debe cancelar el intento de transferencia asociado, registrando `VehicleTransferEvent` tipo `cancelled` (trazabilidad D-014).

---

### D-080 — Deep link HTTPS canónico para QR

**Estado:** `ACCEPTED`
**Tipo:** Product / Architecture / Backend Contract
**Prioridad:** P1

#### Decisión

El QR codifica la URL canónica:

```text
${FRONTEND_URL}/transfer/qr/{token}
```

El token es el identificador canónico (path param). La ruta requiere autenticación (JwtAuthGuard).

#### Razón
- HTTPS universal funciona con todos los scanners y en desktop; custom schemes fallan en muchos.
- Ruta auto-descriptiva; el segmento `/qr` permite distinguir el origen (copia contextual).

#### Impacto
- Backend: `FRONTEND_URL` (precedente D-028) como base del deep link.
- Frontend: ruta `(auth)/transfer/qr/[token]` con pantalla de preview/confirmación.

#### Alternativas descartadas
- `/t/{token}` (ahorro de densidad irrelevante, ruta opaca).
- Custom scheme `hcdv://` (incompatible con scanners y desktop).

#### Nota de implementación
- Mantener el token fuera del query string cuando sea posible; si se usa query param, aplicar `history.replaceState` (precedente D-028).

---

### D-081 — QR aceptado → `completed` directo

**Estado:** `ACCEPTED`
**Tipo:** Product / Domain
**Prioridad:** P1

#### Decisión

La aceptación de un QR confirma la transferencia en **un solo paso**: `VehicleTransfer` se crea con `status='completed'` al momento de aceptar, dentro de una transacción atómica que registra los eventos `requested → ownership_closed → ownership_created → completed`.

#### Razón
- El escaneo + confirmación de identidad (D-082) **es** el acto de aceptación; QR implica consentimiento explícito.
- El flujo ya es totalmente trazable vía `VehicleTransferEvent`; un estado `pending` intermedio no agrega granularidad.

#### Impacto
- Backend: el command de aceptación QR replica la transacción de `accept-transfer`.
- Frontend: una única pantalla de confirmación.

#### Alternativas descartadas
- `pending` → auto-complete (estado intermedio sin valor de trazabilidad adicional).

#### Nota de implementación
- El valor `accepted` del enum `TransferStatus` permanece sin uso por diseño (mismo comportamiento que el aceptar actual). Documentarlo para evitar "correcciones" futuras.

---

### D-082 — Cualquier usuario autenticado escanea + confirmación de identidad

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

#### Decisión

Cualquier usuario autenticado puede escanear/resolver un QR. Tras el escaneo, el receptor debe **confirmar explícitamente su identidad** antes de aceptar. El QR jamás nombra al destinatario.

#### Razón
- El QR existe precisamente para el escenario donde el emisor **no conoce la cuenta del receptor** (comprador walk-in en concesionaria, venta presencial).
- Un escaneo sin confirmación convertiría la posesión del QR en consentimiento — inaceptable ante un QR filtrado.

#### Impacto
- Backend: resolución del token exige autenticación; la aceptación opera contra el usuario de sesión.
- Frontend: flujo escanear → preview del vehículo y emisor → confirmación → aceptar.
- Seguridad: mitigaciones = TTL corto (D-086) + confirmación explícita + aceptación de un solo uso.

#### Alternativas descartadas
- QR nominativo (invalida el escenario walk-in; redundante con el email).
- Escaneo sin confirmación (posesión = consentimiento; inaceptable).

---

### D-083 — Preview reutilizable; solo la aceptación consume

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

#### Decisión

El token QR tiene estados `pending → consumed | revoked | expired`. El **preview (GET) es idempotente y reutilizable**; solo el accept (mutation) consume el token en la misma transacción.

#### Razón
- El journey real (D-082) requiere al menos dos interacciones: escanear → preview y confirmar → aceptar. El comprador puede revisar y decidir minutos después (o re-escanear).
- Precedente `VehicleShare` (maxViews/currentViews) ya establece tokens de sharing view-reusable.

#### Impacto
- Backend: preview idempotente; accept one-shot.
- Frontend: manejar caso "QR ya consumido" con estado claro.

#### Alternativas descartadas
- Consumir en primer escaneo (rompe el journey de preview + confirmación).

#### Nota de implementación
- Riesgo de QR filtrado acotado por TTL + confirmación + consumo al aceptar. Proteger el preview con throttling (anti-enumeración).

---

### D-084 — "Transferir" en detalle del vehículo Y en el panel

**Estado:** `ACCEPTED`
**Tipo:** Product / UX
**Prioridad:** P1

#### Decisión

La acción "Transferir" existe en **ambos** lugares: la página de detalle del vehículo y el panel de transferencias, compartiendo el **mismo diálogo/formulario**.

#### Razón
- Vehicle First (D-012): la acción debe existir donde vive el vehículo.
- El panel necesita un CTA de inicio para su estado vacío.

#### Impacto
- Frontend: `TransferDialog` compartido usado desde `/vehicles/[id]` y desde el panel.
- Backend: sin cambios — `POST /vehicles/:id/transfer` ya existe.

#### Alternativas descartadas
- Solo detalle del vehículo (el panel vacío queda muerto).
- Solo panel (rompe el journey principal del vehículo).

---

### D-085 — Diferencia concesionaria: solo TTL + metadata

**Estado:** `ACCEPTED`
**Tipo:** Product
**Prioridad:** P1

#### Decisión

La transferencia vía concesionaria **no es un rol ni un flujo de UI distinto**. La única diferencia es el **TTL de expiración** del QR (D-086) y la **metadata de origen** (`source: 'presencial' | 'concesionaria'`) persistida en el evento/token para trazabilidad.

#### Razón
- El journey del receptor (escanear → confirmar → aceptar) es idéntico sin importar quién imprimió el QR.
- Modelar concesionaria como rol/usuario arrastra sobrealcance severo de MVP (roles, onboarding, permisos).

#### Impacto
- Backend: comando de generación recibe `source` que determina el TTL y se persiste como metadata.
- Frontend: el lado emisor cambia solo el contexto de presentación; el lado receptor no cambia.

#### Alternativas descartadas
- Expiración + UI distinta (duplicación sin valor).
- Rol de concesionaria (sobrealcance; se evalúa cuando el producto soporte dealers como actores).

---

### D-086 — TTLs QR: presencial 1h / concesionaria 48h

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

#### Decisión

| Origen | TTL |
| ------ | --- |
| Presencial | **1 hora** |
| Concesionaria | **48 horas** |

El vencimiento se enforce server-side sobre el token (`expiresAt`), nunca solo en cliente.

#### Razón
- Presencial: 15min es insuficiente para preview → decisión → confirmación; 24h deja el QR vivo toda la noche.
- Concesionaria: 24h no cubre "el comprador vuelve al día siguiente"; 72h deja el QR stale durante 3 días.
- Ambos TTLs son más cortos que los 7 días del flujo por email → reduce exposición del modelo bearer.

#### Impacto
- Backend: constantes `QR_TTL_PRESENCIAL = 3600s`, `QR_TTL_CONCESIONARIA = 172800s`.
- Frontend: countdown visible en el panel; estado expirado con acción de regenerar.

#### Alternativas descartadas
- Presencial 15min (rompe journey) y 24h (ventana de leak nocturna).
- Concesionaria 24h (ajustado) y 72h (QR stale).

#### Nota de implementación
- El TTL es propiedad del token QR, no del intento de transferencia. La expiración dispara la lógica de D-088.

---

### D-087 — Notificaciones: email solamente (MVP)

**Estado:** `ACCEPTED`
**Tipo:** Product
**Prioridad:** P1

#### Decisión

Las notificaciones de transferencia utilizan **email solamente** para el MVP (reutilizando los listeners existentes: `TransferRequestEmailListener`, `TransferAcceptedEmailListener`). El panel de transferencias es la superficie in-app pasiva.

#### Razón
- El email ya está implementado; notificaciones in-app requieren un subsistema nuevo (tabla, estado no-leído, campana, UI); push requiere infraestructura mobile.
- La no-aceptación no daña el historial (expira y queda `expired` trazable).

#### Impacto
- Backend: reutilizar listeners de email existentes para el flujo QR.
- Frontend: sin cambios de notificación; el panel incoming ya muestra las solicitudes.

#### Alternativas descartadas
- In-app (subsistema completo sin usuario validado que lo exija).
- Push (requiere app/PWA; fuera de alcance).

#### Nota de implementación
- Registrar como roadmap: "notification center" post-MVP gatillado por actividad del vehículo.

---

### D-088 — Expiración de transferencia: auto-cancelar + notificar solo al emisor

**Estado:** `ACCEPTED`
**Tipo:** Product / Security
**Prioridad:** P1

#### Decisión

Toda transferencia/QR pendiente más allá de `expiresAt` eventualmente queda `expired`: se registra el evento `expired` en `VehicleTransferEvent` (trazabilidad) y se notifica **solo al emisor** con email template "Tu transferencia expiró" + CTA regenerar.

#### Razón
- El emisor es el único actor que **puede actuar** (regenerar QR o reenviar el pedido); el receptor no comprometido no necesita ruido.
- Silencio arriesga un QR de concesionaria muerto sin detección — problema comercial real.

#### Impacto
- Backend: detección de expiración (mecanismo a criterio del Tech Lead: job periódico vs lazy-on-read), evento `expired`, email al emisor.
- Frontend: el panel renderiza el estado `expired` con copy de acción "Reintentar".

#### Alternativas descartadas
- Silencioso (transacciones comerciales muertas sin detección).
- Notificar a ambos (ruido para el receptor no comprometido).

#### Nota de implementación
- La marca `expired` lazy que hoy hace `AcceptTransferHandler` debe coexistir con la detección proactiva. El mecanismo (job vs lazy) es decisión del Tech Lead; el requisito de producto es el definido aquí.

---

### D-089 — Tabs con `@base-ui/react` (patrón existente)

**Estado:** `ACCEPTED`
**Tipo:** Architecture / Frontend
**Prioridad:** P1

#### Decisión

El componente Tabs del panel de transferencias se construye envolviendo el primitive **`@base-ui/react/tabs`** (ya instalado, v1.8.0) en `components/ui/tabs.tsx` con estilos shadcn. **Cero dependencias nuevas.**

#### Razón
- El patrón establecido del codebase es envolver primitives de Base UI en `components/ui/*` con estilos shadcn (button, input, dialog).
- Instalar Tabs de shadcn/ui arrastraría Radix como segunda capa de primitives — inconsistente.

#### Impacto
- Frontend: `components/ui/tabs.tsx` (nuevo).

#### Alternativas descartadas
- shadcn Tabs + Radix (segunda biblioteca de primitives).
- Custom (duplica trabajo accesible).

#### Nota de implementación
- Verificar la API exacta de Tabs en la versión instalada (Context7/paquete local) antes de codificar.

---

### D-090 — Librerías QR: `qrcode.react` (generación) + `html5-qrcode` (escaneo)

**Estado:** `ACCEPTED`
**Tipo:** Architecture / Frontend
**Prioridad:** P1

#### Decisión

| Función | Librería |
| ------- | -------- |
| Generación QR | `qrcode.react` (componente React, SVG/Canvas) |
| Escaneo QR | `html5-qrcode` (cámara + upload) |

Ambas en el frontend. El payload del QR = la URL de D-080.

#### Razón
- `qrcode.react` encaja directamente con Next.js; `html5-qrcode` ofrece escaneo listo para usar.
- Alternativa A (`qrcode` + `jsqr`) obliga a cablear canvas y cámara manualmente (más código, más bugs).

#### Impacto
- Frontend: 2 dependencias nuevas; manejo de permiso de cámara (requiere HTTPS en producción).
- Backend: sin cambios (el QR es solo un payload de URL).

#### Alternativas descartadas
- `qrcode` + `jsqr` (wiring manual, costo alto).
- `qr-code-styling` + cámara custom (estética ornamental, anti-MVP).

#### Nota de implementación
- Agregar fallback de "ingresar token manualmente" en la UI de escaneo (cámara denegada, desktop, testing).

---

### D-091 — Cooldown de alias: 15 días

**Estado:** `ACCEPTED`
**Tipo:** Product
**Prioridad:** P1

#### Decisión

El alias solo puede cambiarse **cada 15 días**. El **alta inicial** (registro) es gratuita; el cooldown aplica a cambios posteriores.

#### Razón
- 15 días cubre con holgura la ventana del flujo por email (7 días) y las de QR (1h/48h).
- 7 días es demasiado corto para disuadir churn/impersonation; 30 días es opresivo para corregir un typo.

#### Impacto
- Backend: enforcement de cooldown — 409 CONFLICT con código estable y mensaje con los días restantes.
- Frontend: copy en perfil ("Podés cambiar tu alias cada 15 días"), contador de días restantes.

#### Alternativas descartadas
- 30 días (demasiado restrictivo para correcciones legítimas).
- 7 días (insuficiente como disuasión).

#### Nota de implementación
- Override de soporte: post-MVP.

---

### D-092 — Transferencias vencidas no bloquean nuevas transferencias

**Estado:** `ACCEPTED`
**Tipo:** Product
**Prioridad:** P1
**Fecha:** 2026-09-15 (validación Fase 1 — desbloqueo de journey 6.5)

#### Decisión

Una transferencia `pending` vencida **NO** bloquea la creación de una nueva transferencia para el mismo vehículo. El check `existingPending` de `POST /vehicles/:id/transfer` debe filtrar solo pendientes **vigentes**: `status: 'pending' AND (expiresAt IS NULL OR expiresAt > now)`.

Complementos (misma decisión):

- Un item **expirado en "Enviadas" conserva la acción "Cancelar"** (el backend ya lo permite; desbloquea el vehículo para una nueva transferencia).
- Un item **expirado en "Recibidas" es terminal y sin acciones** (ni aceptar — el backend responde 400 — ni rechazar; evitar semántica confusa "rechazar algo ya vencido").
- El frontend **recalcula el estado client-side** (`effectiveStatus = pending && expiresAt < now ? 'expired' : status`) para que el panel muestre "Expirada" desde el día 1, sin esperar a D-088.

#### Razón

- Una transferencia vencida es irresoluble por el receptor (no puede aceptarla) y sin el fix bloquearía el vehículo silenciosamente hasta que el emisor la cancele manualmente — fricción y journey sin salida.
- UX validó que el emisor desbloquee (Cancelar en expirada) y que el receptor no tenga acciones sobre lo vencido.
- El fix es de 1 línea, no cambia contrato ni listeners.

#### Impacto

- Backend: `TransferVehicleHandler` — filtrar vencidas en `existingPending` (fix 1 línea) + test. Sin cambios en `cancel` (ya permite cancelar vencidas).
- Frontend: recomputo client-side de expirada; "Cancelar" disponible en Enviadas para expiradas; sin acciones en Recibidas para expiradas.

#### Alternativas descartadas

- Dejar el bloqueo y exigir cancelación manual previa (fricción; journey 6.5 incompleto).
- Implementar expiración proactiva (D-088) como requisito de Fase 1 (costo alto; la lazy ya cubre el gate de integridad — D-TL-2).

#### Nota de implementación
- Fix sugerido por Tech Lead: `where: { vehicleId, status: 'pending', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }`.
- Deuda post-Fase 2: evaluar unificar el DTO simétrico en mutaciones (D-TL-1) — los consumidores del body no deben asumir simetría en `accept/reject/cancel`.

---

### D-093 — El email del emisor NO se muestra en la preview del QR (extiende D-078 al flujo QR)

**Tipo:** Product
**Prioridad:** P1
**Fecha:** 2026-09-16 (validación UX Fase 2/3 — PDP-1)

#### Decisión

El email del emisor NUNCA se muestra en la preview del QR, ni en ninguna superficie del flujo QR. El emisor se identifica por `@alias` o por nombre completo (patrón `transferUserLabel`: alias → nombre → "Usuario").

#### Razón

Anti-PII (SR#12) y consistencia con D-078: la contraparte se identifica por alias/nombre, no por email.

#### Impacto

- Frontend: preview del QR sin sección de email.
- Backend: el preview NO devuelve email del emisor (verificar D-078 en `preview-transfer-qr`).

#### Alternativas descartadas

- Mostrar email del emisor en la preview (viola D-078 / anti-PII).

---

### D-094 — Copy del email "QR expirado" al emisor (D-088)

**Tipo:** Product
**Prioridad:** P3
**Fecha:** 2026-09-16 (validación UX Fase 2/3 — PDP-3)

#### Decisión

Email de expiración de QR al emisor (disparado por intento de accept del receptor, D-088 lazy):

> Tu QR de transferencia para el vehículo {placa} venció. Si necesitás transferirlo, generá uno nuevo desde el vehículo.

(voseo, consistente con el copy del frontend; no nombra al destinatario).

#### Razón

Coherencia de copy entre email y UI; el QR jamás nombra al destinatario (D-082).

#### Impacto

- Listener `transfer-qr-expired-email.listener.ts` — copy del email.

#### Alternativas descartadas

- Sin email (pierde la notificación de D-088).
- Email con datos del receptor (viola D-082).

---

### D-095 — `source` de `VehicleTransferQr` migra a enum Prisma

**Tipo:** Architecture
**Prioridad:** P2
**Fecha:** 2026-09-16 (revisión Tech Lead Fase 2/3)

#### Decisión

`VehicleTransferQr.source` pasa de `String` a `enum QrSource` (`presencial | concesionaria`), consistente con `QrStatus`. Enforcement en DB; el DTO ya valida el dominio (solo los 2 valores del `IsIn`).

SQL de migración (lista, pendiente de aplicar):

```sql
CREATE TYPE "QrSource" AS ENUM ('presencial', 'concesionaria');
ALTER TABLE "vehicle_transfer_qrs"
  ALTER COLUMN "source" TYPE "QrSource" USING ("source"::"QrSource"),
  ALTER COLUMN "source" SET DEFAULT 'presencial'::"QrSource";
```

#### Razón

Consistencia con `QrStatus`, enforcement en DB, columna solo contiene valores válidos (sin backfill).

#### Impacto

`schema.prisma`, `transfer-qr.constants.ts` (`QR_TTL_SECONDS: Record<QrSource, number>`), DTOs, handlers y tests.

#### Alternativas descartadas

- Mantener `String` (menos estricto; columna con dominio abierto sin justificación).

---

## Resumen de las decisiones de transferencia

| ID | Decisión |
|----|----------|
| D-077 | Alias editable por usuario (billetera virtual) |
| D-078 | Respuestas simétricas (fromUser + toUser) |
| D-079 | Rechazar QR duplicado (1 QR activo por vehículo) |
| D-080 | Deep link HTTPS `FRONTEND_URL/transfer/qr/{token}` |
| D-081 | QR aceptado → `completed` directo (transacción atómica) |
| D-082 | Cualquier usuario autenticado escanea + confirma identidad |
| D-083 | Preview reutilizable; solo la aceptación consume |
| D-084 | "Transferir" en detalle del vehículo Y en el panel |
| D-085 | Diferencia concesionaria = solo TTL + metadata source |
| D-086 | TTLs: Presencial 1h / Concesionaria 48h |
| D-087 | Notificaciones: email solamente (MVP) |
| D-088 | Expiración: auto-cancel + notificar solo al emisor (+ evento `expired`) |
| D-089 | Tabs con `@base-ui/react` (cero dependencias nuevas) |
| D-090 | `qrcode.react` + `html5-qrcode` |
| D-091 | Cooldown de alias = 15 días |
| D-092 | Transferencias vencidas no bloquean nuevas (fix `existingPending`) + Cancelar en expirada (Enviadas) + expirada terminal (Recibidas) |
| D-093 | El email del emisor NO se muestra en la preview del QR (extiende D-078 al flujo QR; validado UX) |
| D-094 | Copy del email "QR expirado" al emisor (voseo, sin datos del receptor) |
| D-095 | `source` de `VehicleTransferQr` migra a enum Prisma `QrSource` (presencial|concesionaria) |

## Pendientes de implementación (por fase)

### Fase 1 — Panel de Transferencias ✅ implementado (commit 791c800)
- D-078 (Fase 1): includes simétricos `fromUser`+`toUser` + inyección `alias: null` post-query (columna inexistente) — ✅ implementado. **Fase 2**: select `alias: true` + eliminación del mapping — ✅ implementado.
- D-092: fix `existingPending` (filtrar vencidas) + 3 tests — ✅ implementado (791c800).
- D-084: `TransferDialog` compartido (detalle + panel) — ✅ implementado (frontend).
- D-089: `components/ui/tabs.tsx` con `@base-ui/react` — ✅ implementado (frontend, API `Root/List/Tab/Panel`).
- Frontend: página `/transferencias` implementada (225 PASS en Fase 2/3; 6 fallos stale preexistentes). ✅ Ajustes UX de spec v2 (§6.3-6.7: recomputo expirada, "Ver solicitud", "ya no sos titular", auto-transferencia, empty states, banner inline, invalidar `vehicles`) validados e implementados — era verificación pendiente y quedó cerrada en Fase 2/3.

### Fase 2 — Alias ✅ implementado (pendiente commit)
- D-077: migración `User.alias` (VarChar 30, unique + índice `LOWER`) + `lastAliasChangedAt`; `GET/PATCH /users/me/alias` (incl. eliminar con cooldown); search por alias; select `alias: true` en transfers y `get-vehicle-history`; `/auth/me` incluye `alias` — ✅ implementado + tests (cooldown verificado = 15 días, `ALIAS_COOLDOWN_DAYS`).
- D-091: cooldown 15 días (409 con fecha de liberación) + eliminación respeta cooldown — ✅ implementado + tests.
- D-078: unificación DTO simétrico en mutaciones — aún pendiente (D-TL-1, baja prioridad).

### Fase 3 — QR ✅ implementado (pendiente commit)
- D-079: 1 QR activo por vehículo (índice único parcial + 409 si ya existe pendiente) — ✅.
- D-080: deep link `FRONTEND_URL/transfer/qr/{token}`; ruta en `app/transfer/qr/[token]` (plano, URL idéntica, layout sin centrado auth; requiere confirmación TL) — ✅.
- D-081: accept → `completed` directo en transacción atómica + evento `transfer.accepted` (email) — ✅.
- D-082: preview autenticado (redirect a `/login?next=...`) + confirmación explícita de identidad (checkbox) — ✅.
- D-083: preview idempotente (reutilizable; throttle 10/60s); accept one-shot — ✅.
- D-085: `source` String `presencial|concesionaria` (default `presencial`) — ✅ (TL: validar enum Prisma).
- D-086: TTLs 1h/48h server-side — ✅.
- D-088: expiración lazy (marcado al preview/accept + evento `expired` + email al emisor, copy D-094); sweeper in-process NO implementado (opcional TL) — ✅ parcial.
- D-090: `qrcode.react` + `html5-qrcode` (escáner con fallback token manual) — ✅.
- Trazabilidad pre-accept: QR revoked/expired NO emite `VehicleTransferEvent` (sin `transferId`) — aceptado para MVP (registro `VehicleTransferQr` como trazabilidad); evaluar evento/migración en futuro.

## Decisiones delegadas al Tech Lead (resueltas en validación Fase 1 — spec v2 §9)

1. **Mecanismo de detección de expiración** (D-088): **RESUELTO (D-TL-2)** — lazy-first en Fase 1; sweeper in-process opcional en Fase 3. No se introduce `@nestjs/schedule`.
2. **Contrato exacto de respuesta de mutaciones** (D-078): **RESUELTO (D-TL-1)** — mutaciones sin DTO simétrico en Fase 1 (no exponen PII, cero consumidores del body); Fase 2 evalúa unificar con costo bajo.
3. **API de Tabs `@base-ui/react`** (D-089): **RESUELTO (D-TL-3)** — `Root/List/Tab/Panel/Indicator` (no `Trigger/Content`).
4. **Tipo frontend de listas** (RF-2): **RESUELTO (D-TL-4)** — tipo derivado `VehicleTransferListItem`; no se muta `VehicleTransfer` (timeline F-014).

## Decisiones delegadas al Tech Lead (resueltas en revisión Fase 2/3 — 2026-09-16)

1. **Trazabilidad QR pre-accept**: **RESUELTO (D-TL-5)** — `VehicleTransferQr` queda como única fuente de verdad pre-accept; NO se emiten `VehicleTransferEvent` para revoked/expired (FK `transferId` NOT NULL, cero consumers, sin migración). Diseño futuro (`transferId String?` aditivo, `onDelete: SetNull`) documentado en spec QR §10.7. Impacto `mergeHistory`: nulo.
2. **Sweeper de QRs expirados**: **RESUELTO (D-TL-6)** — SÍ, sweeper in-process con `setInterval` (sin `@nestjs/schedule`); intervalo 5 min; query `pending AND expiresAt < now` (take 100); `updateMany` con condición `status='pending'` (idempotente) + evento solo para los actualizados; desactivado en test/e2e. **PENDIENTE DE IMPLEMENTACIÓN** (`qr-expiry-sweeper.service.ts`).
3. **`source` String vs enum**: **RESUELTO (D-095)** — migrar a enum Prisma `QrSource`; SQL listo, sin backfill. **PENDIENTE DE IMPLEMENTACIÓN**.
4. **Ruta deep link**: **RESUELTO** — ruta plana `app/transfer/qr/[token]` correcta; los route groups no cambian la URL (D-080 OK); protección real = AuthProvider + redirect a `/login?next=` (el layout `(auth)` solo centra, no protege; no existe middleware Next). Mantener.
5. **AliasCard y sesión**: **RESUELTO** — usar `refreshSession()` de `useAuth()` en `onSuccess` del mutate (sesión vive en AuthProvider, no en react-query); `/auth/me` ya incluye `alias`. Especificación en 3 pasos — **PENDIENTE DE IMPLEMENTACIÓN**.
6. **Cierre D-TL-1**: **CERRADO SIN UNIFICAR** — shapes minimalistas por mutación; cero consumidores del body; unificar no aporta. Desviaciones de shape de spec (H4) **aceptadas por PM** (aditivas, sin consumidores, coherentes con D-TL-1); preview se alinea aditivamente (H2).
7. **Fix P0 UX (`transferUserLabel` con @)**: ✅ implementado en `b2dca36`.
8. **Triage 6 tests frontend stale**: ✅ resuelto (Frontend Tech Lead) — 231/231 PASS + build OK. 4 tests stale actualizados + 1 badge restaurado (ver "Resumen de tests" abajo). Working tree pendiente de commit.
9. **`db:deploy` superior**: ✅ verificado (Database) — local 14/14 up to date; runbook listo (migraciones SIEMPRE antes del binario nuevo; `db:generate` explícito — no hay postinstall; backup en prod; rollback = migración correctiva, no `db:reset`). **PENDIENTE: ejecución en ambientes superiores.**

## Fase de ajustes Fase 2/3 — pendiente de implementación (diseños del TL listos)

1. Sweeper `qr-expiry-sweeper.service.ts` (D-TL-6) → Backend Engineer.
2. **H1 (P1) race en `accept-transfer-qr`**: gate idempotente con `updateMany({ where: { id, status: 'pending' } })` DENTRO de la transacción (hoy el check está fuera → 2 accepts concurrentes = 2 ownerships activas). Aplicar mismo patrón a `accept-transfer` (email, P2 pre-existente).
3. Migrar `source` → enum `QrSource` (D-095): migración + constants + DTO + tests.
4. `refreshSession()` tras actualizar alias (spec 3 pasos del TL).
5. Preview aditivo H2: agregar `manufactureYear/modelYear/color` al payload (hoy sin consumer).
6. Mapear P2002 → 409 en `generate-transfer-qr` (recomendación Database; hoy 500 en carrera concurrente).
7. Catch P2002 → 409 en `update-my-alias` (recomendación TL H5).
8. Commit del triage de tests frontend (231/231) — esperando autorización del usuario.

## Escalamiento a Security (revisión pendiente)

- **H6 (P2, pre-existente ampliado)**: `search-users` devuelve PII (`email`, `phone`, `avatarUrl`) a cualquier usuario autenticado; la búsqueda por alias amplía la superficie. Recomendación TL: `select {id, firstName, lastName, alias}` o restringir por roles. Requiere revisión/OK de Security antes de implementar.
- **H3 (P2, pre-existente)**: `helmet` instalado pero NO aplicado en `main.ts`. Activar `app.use(helmet())` como deuda de seguridad global.

## Resumen de tests (triage 2026-09-16)

- Frontend: **231/231 PASS** (21 archivos) + build OK. Cambios en working tree (sin commit): `vehicle-header.tsx` (restaura badge "Acceso compartido" para no-owners — F-013 §20; regresión real del refactor 2-3; autorización intacta), `vehicles-page.test.tsx`, `vehicle-detail-page.test.tsx` (delete flows reescritos al patrón Base UI Dialog; `getAllByText` para duplicados header+ficha; `window.confirm` removido).

---

# 26. Registro (2026-09-17): Transferencia por email o alias, fixes frontend y contrato de cooldown (D-096..D-100, D-TL-7)

## Objetivo

Cerrar la iteración sobre el alias y el panel de transferencias: agregar el **alias como canal de destino** de transferencia (además del email), corregir dos bugs de frontend (mapeo de errores ky 2.1.0 y toggle email/QR inalcanzable) y ajustar el contrato de cooldown del alias para que la UI no habilite acciones que el backend rechaza.

## Contexto

- El email en el diálogo de transferencia es un input obligatorio desde Fase 1. `alias-user-flow.md` §10.5 registraba como criterio que "el alias nunca sustituye al email en el diálogo de transferencia (email sigue siendo el input)" — nota de MVP que esta sección **anula**.
- **Bug 1 (sistémico):** ky 2.1.0 consume el body de errores al poblar `error.data`; `toApiError` y los 8 bloques de auth leían `error.response.json()` → "Body has already been read" → todos los errores de API mostraban fallbacks genéricos. Los tests pasaban porque happy-dom permite releer bodies (no conforme a spec).
- **Bug 2:** el toggle `[Por email] | [QR]` solo se renderizaba dentro del branch `mode === "qr"` → modo QR inalcanzable desde el diálogo.
- **Contrato de cooldown (D-091):** la spec hacía `nextChangeAllowedAt = null` cuando alias era null, pero el backend devuelve 409 al re-crear tras eliminar dentro del cooldown → UI habilitaba una acción que el backend rechaza (D-098 corrige el contrato).

---

### D-096 — Destinatario de transferencia por email o alias (anti-enumeración idéntica)

**Tipo:** Product / Backend Contract
**Prioridad:** P1
**Fecha:** 2026-09-17

#### Decisión

`POST /vehicles/:id/transfer` acepta un destinatario identificado por **email o alias**. El body pasa de `{ email, notes? }` a:

```jsonc
{ "recipient": { "type": "email" | "alias", "value": string }, "notes"?: string }
```

- `type: 'email'` → valor validado como email (comportamiento de Fase 1 conservado).
- `type: 'alias'` → valor normalizado `trim().toLowerCase()` y resuelto con `findUnique({ where: { alias } })`; la unicidad case-insensitive ya está garantizada por el índice funcional `LOWER(alias)` (sin migración).
- **Anti-enumeración (extiende SR#12):** destinatario inexistente responde **400 genérico idéntico** para email y alias (el mensaje no revela cuál canal falló ni el valor ingresado).
- 400 self (email o alias propios), 400 pending vigente (D-092) y 403/404 se conservan sin cambios.
- Sub-códigos **aditivos** en `errors.code` (no rompen el envelope D-025): `TRANSFER_RECIPIENT_NOT_FOUND`, `TRANSFER_SELF`, `TRANSFER_PENDING`.
- El evento `VehicleTransferRequestedEvent` sigue transportando IDs (nunca email/alias); el listener resuelve el email por `toUserId`.
- **Sin autocomplete ni búsqueda de usuarios** en el campo (anti-enumeración).

#### Razón

El email es el único canal de destino hoy, pero expone PII y obliga al emisor a conocer la cuenta exacta del receptor. El alias (D-077, formato público no-PII) es un identificador humano suficiente y estable para el journey de transferencia.

#### Impacto

- Backend: `transfer-vehicle.dto.ts` (recipient anidado discriminado), `transfer-vehicle.handler.ts` (doble canal de resolución), tests parametrizados por canal.
- Frontend: `transfer-vehicle` payload `{ recipient: { type, value }, notes }`, helper `parseTransferRecipient`, microcopy, self-check por email y alias.
- Docs: **anula** el criterio RF "email sigue siendo el input" de `alias-user-flow.md` §10.5 y actualiza `vehicle-transfer-panel-flow.md` §5.1.

#### Alternativas descartadas

- Mantener solo email (no resuelve el journey con alias).
- Autocomplete/búsqueda de usuarios por alias (riesgo de enumeración de cuentas; SR#12).
- Un solo campo sin discriminador y parsing por "contiene @" ambiguous (separación `recipient.type` explícita para validación y mapeo deterministas).

---

### D-097 — Envelope de error 409 de cooldown de alias (`ALIAS_COOLDOWN`)

**Tipo:** Backend Contract
**Prioridad:** P1
**Fecha:** 2026-09-17

#### Decisión

El 409 de cooldown del alias (`PATCH /users/me/alias`) pasa de `ConflictException` a `CodedHttpException` con envelope **aditivo** (top-level `code: CONFLICT` inalterado, `errors` nuevo):

```jsonc
{
  "statusCode": 409,
  "message": "Solo podés cambiar tu alias cada 15 días. Podés cambiarlo el 2026-10-02",
  "code": "CONFLICT",
  "errors": {
    "code": "ALIAS_COOLDOWN",
    "nextChangeAllowedAt": "2026-10-02T00:00:00.000Z",
    "nextChangeAllowedDate": "2026-10-02"
  }
}
```

- `message` **byte-idéntico** al actual (clasificación por substring "15 días" intacta).
- `errors.nextChangeAllowedAt` ISO completo; `errors.nextChangeAllowedDate` = `YYYY-MM-DD` (la misma fecha del mensaje).
- `AllExceptionsFilter` ya propaga `errors` sin cambios.

#### Razón

Elimina el acoplamiento del frontend al texto del mensaje para conocer la fecha de liberación; da un contrato determinista para clasificación fina (fuerza bruta, UI cooldown, testing).

#### Impacto

- `update-my-alias.handler.ts` (`cooldownException`), tests de envelope.

#### Alternativas descartadas

- Mantener `ConflictException` simple (sin datos estructurados; frontend parseaba el texto).
- Agregar códigos nuevos al set top-level D-025 (breaking innecesario).

---

### D-098 — Contrato de alias: `nextChangeAllowedAt` visible tras eliminación

**Tipo:** Backend Contract
**Prioridad:** P1
**Fecha:** 2026-09-17

#### Decisión

`GET /users/me/alias` devuelve `nextChangeAllowedAt` **siempre que exista `lastAliasChangedAt`**, incluso cuando `alias` es null (post-eliminación dentro del cooldown). `nextChangeAllowedAt = null` **solo** en alta inicial (nunca tuvo alias). Regla: `nextChangeAllowedAt !== null ⟺ lastAliasChangedAt !== null`.

#### Razón

D-091 impone cooldown también para re-crear tras eliminar: sin este cambio la UI habilita el alta (alias null → sin cooldown) y el backend la rechaza con 409 — journey sin salida.

#### Impacto

- `get-my-alias.handler.ts` (condición `lastAliasChangedAt !== null`), tests (alias null + lastAliasChangedAt presente → fecha; nunca tuvo alias → null).

#### Alternativas descartadas

- Mantener `nextChangeAllowedAt = null` cuando alias es null (rompe el journey post-eliminación).
- Devolver un flag separado `cooldownActive` (redundante: derivable de `nextChangeAllowedAt`).

---

### D-099 — UI de cooldown del alias: deshabilitar input, Guardar y Eliminar

**Tipo:** Frontend / UX
**Prioridad:** P1
**Fecha:** 2026-09-17 (validación UX)

#### Decisión

Con cooldown activo (`nextChangeAllowedAt` futuro), la AliasCard deshabilita el input, el botón "Guardar" **y** el botón "Eliminar alias" (extiende a eliminación el alcance de §6.2). Copy según estado:

- Con alias existente: "Podés volver a cambiarlo el {fecha}." (existente).
- Sin alias (post-eliminación): "Podés configurar un alias nuevo el {fecha}."

#### Razón

El backend ya rechaza con 409 tanto el cambio como la eliminación/alta dentro del cooldown (D-091 + D-098). La UI no debe ofrecer acciones que el backend rechaza; el 409 sigue siendo el enforcement real.

#### Impacto

- `frontend/src/app/(dashboard)/profile/page.tsx` (AliasCard: `inCooldown`, copy condicional, `disabled` en input/Guardar/Eliminar), tests.

#### Alternativas descartadas

- Permitir el intento y mostrar el 409 (el pattern de cooldown deshabilitado es la norma UX y reduce fricción).
- Deshabilitar solo cambio sin Eliminar (inconsistente: eliminar también tiene cooldown).

---

### D-100 — Campo único "Email o alias" en transferencia + toggle hoisteado

**Tipo:** Frontend / UX
**Prioridad:** P1
**Fecha:** 2026-09-17 (validación UX)

#### Decisión

El diálogo de transferencia usa un **campo único inteligente** "Email o alias del nuevo titular": si el valor contiene `@` (no inicial) → email; si arranca con `@` o no contiene `@` → alias (se quita el `@` decorativo, lowercase, regex D-077 `^[a-zA-Z0-9._-]{3,30}$`). El toggle `[Email o alias] | [QR]` se **hoistea** fuera del condicional de modo (siempre visible; corrige el Bug 2). Sin autocomplete/búsqueda (anti-enumeración, D-096). Microcopy aprobado: helper "El destinatario debe tener una cuenta en Autentia…", self-check "No podés transferir el vehículo a vos mismo. Ingresá el email o alias de otra persona."

#### Razón

Un campo único reduce pasos y ambigüedad visual frente a dos campos condicionales; el toggle hoisteado garantiza alcanzabilidad del modo QR (bug bloqueante de Fase 3). El self-check client-side por email y alias evita round-trips innecesarios.

#### Impacto

- `frontend/src/components/transfer/transfer-dialog.tsx` (schema zod con `superRefine` + `parseTransferRecipient`, payload tipado, toggle hoisteado, selector de vehículo deduplicado).
- Nuevo `frontend/src/lib/transfer-recipient.ts` (parsing puro).
- `frontend/src/lib/transfer-errors.ts` (mensajes anti-enumeración y self), `types/vehicle.ts` (`TransferRecipient`).
- Tests del diálogo y del helper.

#### Alternativas descartadas

- Dos campos segmentados (email / alias) (más decisiones de UI, más estados).
- Toggle duplicado dentro del branch QR (deja el email sin acceso a QR — el bug que se corrige).

---

### D-TL-7 — Fix sistémico de mapeo de errores ky 2.1.0 (`error.data`)

**Tipo:** Technical (Frontend)
**Prioridad:** P1
**Fecha:** 2026-09-17 (Tech Lead + PM)

#### Decisión

Los 9 bloques que leían `error.response.json()` en `frontend/src/lib/api.ts` (`toApiError` + login/logout/me/register/verifyEmail/forgotPassword/resetPassword/changePassword) se migran a **`error.data`** (ky 2.1.0 ya consume el body). Nuevo helper `normalizeErrorBody`: `data` string → `message`; objeto → `message` (string o array unido con `" "`) + `code`; vacío → shape mínimo. Tests nuevos en entorno node (spec-compliant, body consumido).

#### Razón

ky 2.1.0 consume el body al poblar `error.data`; releer `response.json()` lanza "Body has already been read" y `toApiError` lo tragaba → **todos** los mensajes de error reales se reemplazaban por fallbacks genéricos. Los tests previos pasaban por happy-dom no conforme a spec (permite releer bodies).

#### Impacto

- `frontend/src/lib/api.ts`, nuevo `frontend/src/lib/__test__/api-error-map.test.ts`, regresión del resto de la suite.

#### Alternativas descartadas

- Releer el body con manejo defensivo (`try/catch` sobre `response.json()`) (frágil y dependiente del comportamiento del runtime).
- Fixear en ky (fuera de alcance; dependency upgrade pendiente de decisión TL).

---

## Resumen de las decisiones de la iteración

| ID | Decisión |
|----|----------|
| D-096 | Destinatario por email o alias (`recipient.type`); anti-enumeración idéntica; sin autocomplete |
| D-097 | Envelope 409 de cooldown: `errors.code ALIAS_COOLDOWN` + fechas de liberación |
| D-098 | `nextChangeAllowedAt` visible post-eliminación (si existe `lastAliasChangedAt`) |
| D-099 | UI cooldown perfil: input + Guardar + Eliminar deshabilitados |
| D-100 | Campo único "Email o alias" + toggle email/QR hoisteado |
| D-TL-7 | Frontend: mapeo de errores ky vía `error.data` (fix sistémico) |

## Estado de implementación (2026-09-17)

- D-096, D-097, D-098, D-099, D-100, D-TL-7: ✅ implementados y verificados (backend 48 suites / 408 tests PASS; frontend 263 PASS; build OK).
- Pendiente de robustez (no bloqueante): migrar clasificación de errores de transferencia de substring de message a `errors.code` (D-096): `TRANSFER_RECIPIENT_NOT_FOUND`, `TRANSFER_SELF`, `TRANSFER_PENDING` ya disponibles.
- Note de specs: `alias-user-flow.md` §10.5 queda anulada por D-096 (el alias SÍ es input de transferencia desde esta iteración).

---

# 27. Registro (2026-09-18): Cadena de consignación concesionaria — ACEPTADA (D-101, D-102, D-103)

> **ESTADO: DECISIÓN ACEPTADA (2026-09-18) en la dirección general (Opción A + módulo Dealership).**
> El diseño fino (modelo de datos, permisos, contrato QR) queda en análisis de producto; no modifica implementación actual ni alcance MVP. Corresponde a un milestone post-MVP.

## Objetivo (de la propuesta, si se aceptara)

Modelar la consignación real del vehículo en una concesionaria como **cadena trazable en el historial**: `Propietario → Concesionaria → Comprador`, usando el mismo mecanismo QR (toma y venta) y eliminando la necesidad del TTL largo de 48h.

## Contexto: por qué nace

- El selector actual muestra "Presencial (1 hora)" / "Concesionaria (48 horas)" como si fueran dos flujos distintos; en realidad es **el mismo QR con distinto TTL** (D-085: concesionaria = solo TTL + metadata `source`; D-086: 1h / 48h). Consulta del product owner sobre esta diferenciación (2026-09-18).
- La 48h fue un "parche" para cubrir que la concesionaria **tiene el vehículo un tiempo** sin estar modelada como actor (D-085: "No es actor de sistema: imprime/exhibe el QR generado por el owner").
- El product owner propone: la concesionaria **sí participa activamente** — escanea un QR de toma (pasa a ser responsable hasta vender), y al vender genera un QR nuevo para que el comprador escanee. Toda la cadena queda en el historial.
- La concesionaria como actor fue explícitamente diferida en D-085: *"Rol de concesionaria (sobrealcance; se evalúa cuando el producto soporte dealers como actores)"* — esta propuesta es la evaluación de ese diferimiento.

## Flujo propuesto (para validar)

1. **Toma** — El vendedor genera un QR; la concesionaria lo escanea y asume la responsabilidad del vehículo (hasta venderlo).
2. **Consignación / exhibición** — La concesionaria tiene el vehículo (periodo largo, sin QR vigente: no es un bearer vivo sino un estado de custodia/propiedad).
3. **Venta** — La concesionaria genera un QR nuevo; el comprador lo escanea y recibe la titularidad.
4. **Trazabilidad** — El historial registra la cadena completa `Propietario → Concesionaria → Comprador`.

Ventaja observada: si la tenencia intermedia se modela como **estado** (custodia o propiedad) y no como QR vigente, el TTL largo de 48h **deja de ser necesario** — el QR de venta vuelve a ser presencial (1h, el comprador escanea en el momento).

## Decisión central: RESUELTA — Opción A: la concesionaria es propietaria intermedia

**DECISIÓN (2026-09-18, product owner):** la concesionaria es **propietaria intermedia (dominio)**. La cadena queda `Propietario → Concesionaria → Comprador`, con ownerships encadenados y registros de transferencia por QR de toma y QR de venta.

| Aspecto | Resultado |
|---|---|
| Modelo | Cadena de ownerships `Owner persona → Dealer (ownership) → Buyer persona` |
| Facultades de la agencia | Las de un owner intermedio acotado: ver historial, generar QR de venta, revocar, registrar atenciones durante la tenencia (sujeto a permisos por definir); **no** puede transferirse el vehículo a sí misma ni borrar historial |
| Riesgo | Abuso de la agencia mitigado por: ownership histórico inmutable, devolución garantizada al vendedor si no se vende (flujo por definir), auditoría de eventos |
| Complejidad | Reusa ownership + machinery QR existente; requiere modelo de organización (Dealership) |

## D-102 — Dealership como organización (patrón Workshop)

**Estado:** `ACCEPTED` (dirección)
**Tipo:** Product
**Prioridad:** P1 (post-MVP)

#### Decisión

Se crea un módulo **Dealership** ("Concesionaria") siguiendo el patrón del módulo Workshops: organización con identidad, miembros, roles, invitaciones y opcionalmente sucursales. NO se reutiliza la tabla `Workshop` ni se convierte una concesionaria en un taller: son actores distintos del ecosistema con propósitos diferentes.

- Una concesionaria es una **identidad organizacional**, no una cuenta de usuario.
- Los empleados/dueños son **Users** con membresía en la concesionaria (patrón WorkshopMember).
- Un miembro autenticado actúa **en representación de la concesionaria** (contexto activo Dealership) al escanear un QR de toma o generar un QR de venta.

#### Razón

El usuario pidió explícitamente "algo similar a workshop": reusar un patrón probado (identity + miembros + roles + invitaciones) acelera diseño, permisos y consistencia de auditoría.

#### Impacto

- Nuevo módulo NestJS `dealerships` (espejo de `workshops`): entidad, miembros, roles, invitaciones, sucursales (post-MVP según tamaño).
- `VehicleOwnership`, `VehicleTransfer`, `VehicleTransferQr` deben soportar titular/concesionaria (ver decisión de arquitectura/data pendiente).
- Active Context se enriquece con contexto Dealership (similar a Workshop).

#### Alternativas descartadas

- Reutilizar `Workshop` como "organización genérica" (confunde dominio: taller ≠ concesionaria; mezcla permisos de servicios con los de venta).
- Modelar la concesionaria solo como metadata (estado actual, D-085) — insuficiente para la cadena completa.

---

### D-103 — Flexibilidad de tamaño: de "de barrio" a gran concesionaria

**Estado:** `ACCEPTED` (dirección)
**Tipo:** Product
**Prioridad:** P1 (post-MVP)

#### Decisión

El modelo Dealership debe soportar **sin fricción** desde una concesionaria chica ("de barrio", p. ej. FM Automotores: dueño solo o con 1-2 empleados/socios, venta de usados y algunos 0km de varias marcas) hasta una grande (p. ej. Concesionaria Giorgi: exclusiva de marca, muchos empleados, services oficiales, garantías, financiación, múltiples sucursales).

Implicaciones de diseño:

- **Onboarding liviano obligatorio:** crear la concesionaria + alta del primer miembro (dueño) NO debe requerir pasar por invitación, roles ni sucursales. El dueño queda como owner/miembro único inmediato.
- **Roles:** roles mínimos predefinidos de sistema (dueño/owner, vendedor, administrativo) + roles custom para las grandes (post-MVP).
- **Sucursales:** opcionales; una concesionaria de barrio puede no tener sucursales y eso NO debe bloquear nada.
- **Membresía:** invitar empleados debe ser opcional; el minímo viable es dueño único.
- **Permisos:** los permisos se asignan por rol; un miembro único (dueño) hereda implícitamente las capacidades del owner sin configuración extra.

#### Razón

El ecosistema real de concesionarias en Argentina (contexto del producto) incluye desde agencias unipersonales hasta concesionarias oficiales de marca. Un modelo que exija estructura corporativa expulsa al segmento "de barrio", que es probablemente el de mayor volumen de ventas de usados y el más relevante para la Historia Clínica Vehicular.

#### Impacto

- Seed/DTOs de creación de Dealership: campos de perfil (nombre, marca(s), CUIT, contacto, logo, descripción), no campos estructurales obligatorios.
- El frontend debe ofrecer un flujo de alta rápida (1 pantalla: datos del negocio + yo soy el dueño) y un flujo completo (invitar miembros, crear sucursales) como opción "configurar después".
- No se modela "tamaño" como campo del negocio; la complejidad emerge de los datos reales (1 miembro = chica; N miembros/sucursales = grande). **No inventar un campo `size`.**

#### Alternativas descartadas

- Campo enum `size: chica | grande` (falsa precisión; el tamaño real es continuo y derivable).
- Onboarding único corporativo (rompe el segmento chico).
- Diferentes modelos de datos según tamaño (duplicación).

## Resoluciones del PM aceptadas (2026-09-18, prioridad MVP) — D-104..D-108

Las 5 preguntas abiertas se resuelven con las propuestas del PM, aceptadas por el product owner junto con la priorización **MVP** del milestone.

### D-104 — QR de TOMA: presencial 1h + ventana opcional de retiro

**Decisión:** el QR de toma usa TTL corto presencial (1h, D-086) cuando el vendedor y el miembro de la concesionaria están juntos; se permite ventana mayor (48h) solo en el caso explícito "retiro diferido" (la agencia escanea cuando el auto llega al local). Sigue siendo one-shot e invalida cualquier QR previo (D-079).
**Razón:** la entrega y escaneo ocurren en el momento de la toma; una ventana larga innecesaria deja un bearer con capacidad transaccional más tiempo del necesario.
**Impacto:** el source de QR se extiende (toma vs venta) reutilizando el machinery existente; contrato final bajo decisión TL.

### D-105 — Devolución sin venta: QR inverso de devolución

**Decisión:** si la concesionaria no vende, devuelve el vehículo al vendedor original mediante **QR inverso de devolución** (la concesionaria como titular genera un QR que el vendedor original escanea y acepta). Sin plazos forzosos en MVP; el vendedor puede solicitar la devolución y la concesionaria la ejecuta.
**Razón:** simetría con el patrón QR existente (D-078); mantiene trazabilidad total en el historial (cadena inversa queda registrada).
**Impacto:** nuevo flujo de generación/consumo de QR con origen concesionaria → vendedor; historial registra el retorno.

### D-106 — Atenciones durante la tenencia: la concesionaria puede registrar CareEpisodes

**Decisión:** mientras la concesionaria es titular intermedia, sus miembros con el permiso correspondiente pueden registrar CareEpisodes del vehículo (services oficiales, diagnósticos, mantenimiento pre-venta).
**Razón:** concesionarias grandes (ej. Giorgi) hacen services oficiales y todo trabajo del vehículo debe quedar en su historia (principio: el vehículo es el centro).
**Impacto:** reutiliza el permiso `care-episode.create` (patrón D-059/D-062); requiere definir cómo se asocia el episodio a la concesionaria (unidad organizacional) en el contrato.

### D-107 — Historial visible al vendedor durante la consignación

**Decisión:** durante la exhibición, el vendedor ve que su vehículo está **en consignación en [Concesionaria X]**, con la concesionaria como titular intermedio visible en el timeline (trazabilidad D-078 simétrica).
**Razón:** el valor del producto es la historia confiable; ocultar el tramo intermedio rompería la cadena.
**Impacto:** timeline muestra ownership de la concesionaria con nombre/logo; sin PII de empleados.

### D-108 — Prioridad MVP del milestone "Cadena de consignación"

**Decisión:** la cadena de consignación pasa a ser **prioridad MVP** (2026-09-18). Reemplaza la planificación "post-MVP" previa.
**Razón:** decisión del product owner: sin consignación el producto no cubre el flujo real de venta de usados con agencia, segmento central del negocio.
**Impacto:** se inicia análisis técnico inmediato; el equipo trabaja en paralelo (backend, database, frontend, UX). El flujo QR actual (persona→persona) se conserva; el flujo concesionaria lo extiende sin romperlo.

## Recomendación del PM (2026-09-18, tras decisión del product owner)

- **MVP: el milestone "Cadena de consignación" se prioriza y se trabaja ahora** (D-108). El flujo actual (QR persona→persona) se conserva; el flujo concesionaria lo extiende sin romperlo.
- Alcance propuesto para el MVP consignación: módulo Dealership (D-102) con modelo flexible (D-103), QR de toma (D-104), exhibición (ownership intermedio sin QR vigente), QR de venta (presencial 1h), devolución (D-105), CareEpisodes de la concesionaria (D-106), historial visible (D-107).
- Confirmado con los datos actuales: la opción A reusa ownership y QR; el trabajo nuevo es el módulo de organización.

## Impacto estimado (tras aceptación, MVP)

- Backend: nuevo módulo `dealerships` (organization: entidad, miembros, roles, invitaciones, sucursales opcionales); extensiones a `VehicleOwnership`, `VehicleTransfer`, `VehicleTransferQr` para titular organizacional.
- Frontend: alta rápida de concesionaria (1 pantalla dueño); panel de consignación para el vendedor (vehículo "en concesionaria"); panel de la concesionaria (vehículos en exhibición, QR de venta); selector de origen (D-085) se replantea.
- Database: modelos Dealership (espejo de Workshop), columnas/FKs para titular organizacional en ownership/transfer/qr, revisar TTLs y source (D-086/D-095).

## Estado

- **ACEPTADA y PRIORIZADA MVP (2026-09-18):** D-101 dominio intermedio, D-102 módulo Dealership, D-103 flexibilidad de tamaño, D-104..D-108 resoluciones PM + prioridad MVP.
- En curso: análisis técnico en equipo (Tech Lead Backend, Database, Frontend Tech Lead, UX/UI, Backend Engineer) partiendo de la spec `docs/specs/vehicle-consignment-flow.md`.
- Sin cambios de código aún: el working tree solo tiene docs de decisión; los equipos trabajan en diseño y plan de implementación en paralelo.

---

# 28. Registro (2026-09-18): Análisis técnico del equipo — Diseño MVP de la cadena de consignación (D-TL-8..D-TL-18, D-DB-1..D-DB-2, resoluciones PM)

> **Estado:** diseño técnico del equipo completado en paralelo (Backend TL, Database, Backend Engineer, Frontend TL, UX/UI). Decisiones de arquitectura y resoluciones de producto consolidadas aquí como fuente de verdad para implementación.

## 1. Decisiones del Backend Tech Lead (D-TL-8..D-TL-18)

| ID | Decisión |
|----|----------|
| D-TL-8 | Módulo `dealerships` espejo de workshops: entidad + roles + miembros + invitaciones + role_permissions; sucursales fuera del MVP. NO reutilizar tablas workshop (D-102) |
| D-TL-9 | `VehicleOwnership.userId` nullable + `dealershipId` nullable (XOR); `OwnershipType.company` existente; CHECK en migración + índices |
| D-TL-10 | `VehicleTransfer` from/to persona OR concesionaria (4 FKs nullables, 2 CHECKs XOR, índice por dealershipId) |
| D-TL-11 | Enum nuevo `QrPurpose { take \| sale \| return }` + `consumedByDealershipId` + `consumedByMemberId`; `QrSource` conservado como metadata (compat D-085); índice parcial D-079 sin cambios |
| D-TL-12 | Active Context `DEALERSHIP` + `DealershipContext { dealershipId, memberId? }` + guards `DealershipGuard`/`DealershipOnlyGuard` (espejo de Workshop) |
| D-TL-13 | Permisos `dealership.create/update/members.invite/members.role.update/members.remove/vehicle.take/vehicle.sell/vehicle.return`; reutilizar `care-episode.create` y `history.view`; roles seed owner/admin/seller |
| D-TL-14 | Aceptaciones: command nuevo `AcceptConsignmentTakeQr` (contexto DEALERSHIP) + extensión del accept existente para venta/devolución (owner de origen dinámico persona|dealership); ruta Fase 3 conservada |
| D-TL-15 | TTLs por purpose: toma presencial 60min / retiro diferido 2880min (schedule `immediate\|pickup`); venta 60min; devolución 60min |
| D-TL-16 | Identidad en aceptación: 409 si la dealership ya es titular (auto-transfer); 409 venta si el aceptante es miembro activo del dealer titular; 409/403 devolución si no coincide el vendedor original |
| D-TL-17 | Eventos `dealership.created`, `vehicle.consignment.taken/sold/returned` (solo IDs, sin PII de empleados); payload aditivo en `VehicleTransferAcceptedEvent` |
| D-TL-18 | D-106: `CareEpisode.dealershipId` + `createdByDealershipMemberId` + source `dealership`; autorización DEALERSHIP en create/verify — **PENDIENTE revisión Security** (no bloquea núcleo) |

## 2. Decisiones del agente Database (D-DB-1, D-DB-2)

| ID | Decisión |
|----|----------|
| D-DB-1 | **Opción A confirmada**: XOR userId/dealershipId con CHECKs a nivel DB (Prisma 6 no modela CHECKs → migración manual, patrón D-079); FKs Restrict (histórico inmutable); CHECK `ownership_type_company`; CHECK `transfers_not_self` (auto-transfer a nivel DB, RB-03); CHECK `consumed_by_xor` + `consumed_member_required` |
| D-DB-2 | Migraciones aditivas: **M1** `add_dealership_organization` (tablas dealerships + seed roles/permisos) y **M2** `add_organizational_owner` (QrPurpose + XOR ownership/transfer/qr + CHECKs + índices); **M3** opcional D-106. D-079 queda intacto. Riesgo mayor: DROP NOT NULL user_id → código backend primero |

## 3. Resoluciones del PM sobre tensiones del equipo (2026-09-18)

1. **Naming**: se adopta **`QrPurpose`** (TL) para el enum de BD (columna `purpose`); el frontend usa `TransferQrPurpose` con `"transfer"` como default (NULL = flujo clásico). Se descarta `QrKind` (DB) por consistencia con la spec y el dominio.
2. **`createdByUserId` de `VehicleTransferQr` se mantiene NOT NULL** (siempre hay persona física: vendedor o miembro actuante) + `createdByDealershipId` nullable. (DECISIÓN P2 resuelta — opción del DB.)
3. **Preview QR extiende response** con `purpose` + `fromDealership` (sin PII): el frontend ramifica UI por purpose (requisito de Frontend TL/UX).
4. **`/auth/me` expone `dealershipMemberships`** (shape: `{ dealershipId, dealershipName, logoUrl?, role }`): requisito de bootstrap para Frontend TL/UX.
5. **Endpoint "vehículos en exhibición"**: `GET /dealerships/:id/vehicles` (panel concesionaria). DAP-5 resuelta.
6. **Lectura del vendedor durante la exhibición (D-107)**: el vendedor NO es owner activo; conserva acceso de lectura vía `VehicleAccess` + historial/timeline; edición de fotos/docs/km **deshabilitada** durante la exhibición (integridad). DAP-6 resuelta.
7. **TTL QR de devolución (D-105)**: **60 min presencial**, simétrico con venta. (DECISIÓN DE PRODUCTO resuelta.)
8. **CUIT en alta rápida**: **opcional**, editable después (D-103: sin fricción para concesionarias de barrio).
9. **Invitaciones de membresía**: patrón workshops (email + token), **sin** exigir cuenta pre-existente — el invitado se registra/loguea al aceptar (patrón D-034).
10. **"Solicitar devolución" del vendedor**: **DIFERIDO** — MVP solo acción de devolución desde el panel de la concesionaria (D-105 se refina).
11. **Roles y facultades (D-103)**: `owner` = todo (update, members.*, vehicle.take/sell/return, care-episode.create, history.view); `seller` = vehicle.sell/return + care-episode.create + history.view; `admin` = update + members.invite + vehicle.take + care-episode.create + history.view.
12. **Naming de rutas**: ruta técnica `/dealerships` (consistente con módulo backend); etiqueta UI "Concesionarias" (decisión UX).

## 4. Estado

- Diseños cerrados y consistentes (TL + Database + Frontend TL + UX/UI + plan de Backend Engineer).
- **Pendiente Security**: D-TL-18/D-106 (autorización CareEpisodes en contexto DEALERSHIP) y revisión del set de permisos §1. No bloquea el núcleo de consignación.
- Siguiente paso: implementación por fases — (1) Database M1+M2 + seed; (2) Backend módulo + handlers + guards; (3) Frontend rutas + componentes; en paralelo donde no haya colisión.

---

# 29. Registro (2026-09-18): Decisión de navegación "Concesionarias" (NAV_ITEMS) + cierre de Fase 1a/1b

## 1. Decisión PM: Navegación "Concesionarias" (resolución de la pregunta del Frontend TL)

DECISIÓN
El ítem "Concesionarias" y el `DealershipSelector` del header se renderizan **solo cuando el usuario tiene `dealershipMemberships`** (o acaba de crear su primera concesionaria — el alta lo deja con membresía). Si `NAV_ITEMS_BASE` admite render condicional por sesión, el ítem vive ahí; si no, en el bloque de navegación existente que ya maneja ítems condicionados a datos del usuario (no por permisos genéricos).

Razón
- El acceso a "Concesionarias" es contextual: depende de participar en una dealership, no de un permiso global de plataforma.
- Mostrar siempre el ítem sin membresía es ruido y confunde (ante la pregunta "¿de quién es este espacio?").
- El backend sigue siendo la frontera de enforcement; la UI solo oculta para UX.

Impacto
- Frontend: `NAV_ITEMS_BASE` (o bloque equivalente) + `DealershipSelector` condicionados a `SessionUser.dealershipMemberships?.length > 0`.
- Sin impacto en contrato API ni en autorización.

Alternativas descartadas
- Ítem siempre visible (ruido, contradecía D-107/contexto).
- Ítem en NAV_ITEMS_EXTENDED por plan (los planes no son el discriminante correcto: es membresía).

## 2. Estado de fases (cierre Fase 1a/1b)

- **Fase 1a (Database) COMPLETADA**: schema (Dealership*, XOR, QrPurpose), M1+M2 aplicadas (17/17 migraciones), seed `dealership.*` (8 permisos) + matriz RB-10 verificada en BD (owner=9, admin=5, seller=4). 7 CHECKs + 6 índices + D-079 intacto. M3 (D-106) diferida hasta revisión Security. Nota: procesos dev (start:dev PIDs 18256/15108, node dist/main PID 20332) fueron detenidos por el agente para liberar el query engine; el backend debe relanzarse con el cliente Prisma regenerado.
- **Fase 1b (Frontend TL) COMPLETADA**: `src/types/dealership.ts`, `dealershipApi` + `X-Context-*`, `DealershipSelector` (header desktop/mobile), rutas `/dealerships` (+`/nueva`, `/[id]`), componentes de sección (exhibición/miembros), timeline consignación (D-107); `tsc --noEmit` exit 0. Pendiente: `npm run build` como gate final + ajuste NAV_ITEMS según §1.
- **Auditoría Backend Engineer COMPLETADA** (read-only): mapa de impacto DROP NOT NULL user_id, plan Fase 2 (contexto/guards → módulo dealerships → flujo QR → `/auth/me` → tests), 3 correcciones: retira DAP de naming `dealership.members.*` (adopta contrato verbatim), D-107 resuelto vía VehicleAccess de solo lectura + edición deshabilitada (decisión de diseño backend: crear/derivar VehicleAccess al tomar; list-vehicles L36 debe incluir ownership O VehicleAccess activo), y quita OR por dealership en queries de transfers persona↔persona (no hay solicitud de devolución en MVP, sección 28 §3.10).
- **Fase 2 (Backend Engineer) AUTORIZADA** por PM: implementar módulo `src/modules/dealerships/**` (espejo workshops), contexto DEALERSHIP + guards, comandos QR (AcceptConsignmentTakeQr + extensión accept/venta/devolución), `/auth/me` (dealershipMemberships). **NOTA: seed ya implementado por Database — el backend NO debe duplicar permisos/roles; solo verificar.**

---

# 30. Registro (2026-09-18): Cierre Fase 2a, revisión Security y resoluciones PM para Fase 2b (flujo QR)

## 1. Estado de fases

- **Fase 2a (Backend Engineer) COMPLETADA**: módulo `src/modules/dealerships/**` (repo Prisma, 11 DTOs, 3 eventos `dealership.created/invited/joined`, 9 handlers, 6 queries), `DealershipGuard` sintetiza contexto DEALERSHIP, módulo registrado en `app.module.ts`, fixes de build pre-existentes (payload aditivo `VehicleTransferAcceptedEvent`, listener email null-safe). Suite: **52 suites / 434 tests PASS + build limpio**.
- **Frontend COMPLETADO**: DoD aplicado incl. decisión §29 (navegación condicionada a `dealershipMemberships`); `tsc --noEmit` exit 0. Pendiente `npm run build` como gate final.
- **Revisión Security COMPLETADA** (read-only, agente General): 2 hallazgos ALTA, 6 MEDIA, 3 BAJA; 9 confirmados OK.

## 2. Resoluciones PM sobre hallazgos Security

1. **M6 — autorización de `POST /dealerships`**: el alta rápida es **auto-registro** (D-103): cualquier usuario autenticado crea una concesionaria y queda como owner. El permiso `dealership.create` se mantiene de plataforma (no asignado a roles de dealership); la autorización del endpoint es "autenticado + crea como owner" (ya implementado por Backend Engineer). Consistente con crear workshop.
2. **M3 — acceso del vendedor tras la venta**: **se revoca** el `VehicleAccess` de solo lectura **en la misma transacción del `sold`** (y también al `returned`). Post-venta el vendedor no conserva acceso (coherente con el flujo persona→persona). D-107 (lectura + banner) aplica **durante la exhibición**.
3. **B1 — ventana retiro diferido 48h (pickup)**: **se mantiene** (D-104). Mitigaciones presentes: sesión autenticada + miembro activo + throttle 10/60 + token 32-hex. Sin cambios.
4. **M6/D-106 — representación de CareEpisode de la concesionaria en timeline**: permanece **diferido**; condiciones mínimas aprobadas para cuando se implemente: rama DEALERSHIP en guards, autorización en create/verify, representación explícita en timeline.
5. **A1 (ALTA) — orden de implementación obligatorio**: **no se habilitan QRs de consignación hasta que el accept clásico ramifique por `purpose`** (rechazo de `take` por routing persona→persona). RB-02 es regla de producto innegociable.
6. **A2 (ALTA) — modelo de autorización DEALERSHIP**: requerimiento de Fase 2b: rama DEALERSHIP en `loadPermissions` (cacheKey `user:dealershipId`), `DealershipGuard` estricto ANTES de `PermissionsGuard`, super_admin **no eximido de membresía** en el flujo QR de consignación. Composición de guards → revisión Tech Lead (no blocker de implementación).

## 3. Fase 2b autorizada (flujo QR consignación) — alcance con hallazgos Security integrados

| Ítem | Fuente |
|---|---|
| Blindaje accept clásico por `purpose` (ABIERTA: pasarela `take`→rechazo persona, `sale/return`→rama dealership) | A1 |
| Rama DEALERSHIP en `loadPermissions` + DealershipGuard antes de PermissionsGuard + sin fallback `params.id` | A2 |
| `POST /vehicles/:id/consignment/take-qr` y `return-qr`, TTLs RB-11, schedule `immediate\|pickup` | D-TL-14/15, RB-11 |
| Preview extiende `purpose` + `fromDealership`, y **suprime `fromUser` cuando `createdByDealershipId` no es null** | §28 §3.3, M1 |
| Eventos dedicated `vehicle.consignment.taken/sold/returned` (solo IDs), NO reemitir el clásico con miembro como origen | D-TL-17, M4 |
| `VehicleAccess` de solo lectura para el vendedor al tomar + **revocación en transacción sold/returned** (sin resucitar revocados) | D-107, M3 |
| `list-vehicles` incluye ownership **O** VehicleAccess activo **filtrado por userId del caller** | M5, §29 |
| Soft-remove de miembros (ya aplicado en Fase 2a — verificar que no exista DELETE que rompa CHECK `consumed_member_required`) | M2 |
| Ramsey DEALERSHIP en generate/revoke (solo titular dealership con `vehicle.sell/return`) | B2 |
| Timeline (historial) incluye tramo concesionaria (`get-vehicle-history`) | B3 |
| `/auth/me` con `dealershipMemberships` (get-session) | §28 §3.4 |
| Tests: 409 auto-transfer / miembro activo / devolución no coincide + one-shot + doble consumo | D-TL-16 |

---

# 31. Registro (2026-09-18): Fase 2b completada, decisión de alcance "invitación por email", pendientes de integración

## 1. Estado de fases

- **Fase 2b (flujo QR consignación) COMPLETADA** (Backend Engineer): take-qr/return-qr, rama DEALERSHIP en generate/revoke, accept enruta por `purpose` + contexto (A1), `AcceptConsignmentTakeQr`, eventos `vehicle.consignment.{taken,sold,returned}` (M4), preview con `purpose` + `fromDealership` y `fromUser` suprimido en origen dealership (M1/RB-08), VehicleAccess solo-lectura creado en take y **revocado en sold/returned** en la misma transacción (M3), list-vehicles ownership **O** VehicleAccess (M5), `get-vehicle-history` incluye dealership (B3), `/auth/me` con `dealershipMemberships`. **Suite: 55 suites / 470 tests en verde + build + lint limpios.** Sin migraciones nuevas (schema Fase 1a cubría todo).
- **Frontend DoD CERRADO**: `tsc --noEmit` + `npm run build` (Next 16/Turbopack, 19 páginas, 3 rutas dealership) exit 0.

## 2. Decisión PM: journey "invitación por email" entra en el milestone MVP

DECISIÓN
La invitación de miembros por email (backend ya implementado: `POST /dealerships/:id/members`, eventos `dealership.member.invited/joined`, patrón workshops) **se cierra con UI en este milestone** (sección Miembros del panel). No se difiere al siguiente.

Razón
- Principio de producto #2: priorizar journeys completos sobre componentes aislados. El backend ya existe; dejar la invitación sin UI deja un journey a medias (RB-10 gestión de miembros).
- El dueño único de barrio no la necesita, pero la concesionaria con N vendedores sí; es parte del valor del panel.

Impacto
- Frontend: agregar flujo de invitación en `DealershipMembersSection` (email + rol; estado "pendiente/activo"), reutilizando `dealershipApi.inviteMember`.
- Sin impacto en contrato API.

Alternativas descartadas
- Diferir al siguiente milestone (dejaba el journey incompleto con backend ya listo).
- Invitación solo por owner (roles ya resuelven jerarquía; no agrega valor).

## 3. Pendientes de integración (para próxima ronda)

1. **Frontend — shape de historial**: el backend ahora devuelve `fromUser/toUser: null` + `fromDealership/toDealership` en tramos de consignación; `frontend/src/types/vehicle.ts` tipa `fromUser/toUser` como required. Ajustar tipos + `mergeHistory` para legs con dealership (contrato B3/D-107).
2. **Revisión técnica TL (backend-tech-lead)**: composición de guards (DealershipGuard → PermissionsGuard, A2), semántica de dirección del tramo `return` (`fromDealershipId → toUser`), rutas de contexto mixto (`POST/DELETE :id/qr` con autorización DEALERSHIP dentro del handler vs split futuro).
3. **Integración real backend↔frontend**: requiere backend vivo + DB seeded (los procesos dev quedaron detenidos en Fase 1a) — a coordinar antes de cerrar DoD end-to-end.
4. **Commit**: todo el trabajo está sin commitear (docs + prisma + backend + frontend). Se propondrá commit coherente por área al usuario al cerrar integración.

---

# 32. Registro (2026-09-18): Revisión técnica del Tech Lead sobre Fase 2a/2b — veredicto y fixes autorizados

## 1. Veredicto de revisión (backend-tech-lead, read-only)

La implementación 2a/2b es **sólida en lo estructural** (guards, eventos, one-shot, XOR, M1-M5 resueltos). Se identificaron 3 ítems a corregir antes del cierre y riesgos residuales documentables:

| ID | Severidad | Hallazgo | Evidencia |
|----|-----------|----------|-----------|
| B1 | **Blocker (RB-04)** | `GET /vehicles/:id` y `GET /vehicles/:id/history` llaman `assertVehicleAccess(id, user)` sin `@ActiveContext()`; `VehicleAccessService` no tiene rama DEALERSHIP → la concesionaria titular no puede ver el detalle/historial de su vehículo en exhibición (rompe panel + timeline D-107) | `vehicles.controller.ts:534-542, 608-615` |
| H7 | Media (PII) | `GET /dealerships/:id/members` solo con `DealershipGuard`, sin `PermissionsGuard` → cualquier miembro activo (incl. seller) lista miembros con email | `dealerships.controller.ts:148-149`, `member-response.dto.ts` |
| H2 | Media (A2) | Fallback `params.id` en `DealershipGuard` usado por rutas del panel sin `X-Context-Id` — riesgo de cache-key pollution; eliminar si las rutas del panel lo permiten | `DealershipGuard` |
| H3/H4/H6 | Baja/doc | Riesgos residuales documentados por el TL (sin acción inmediata) | — |

## 2. Decisions PM: fixes autorizados (2026-09-18)

1. **FIX-B1 (autorizado)**: agregar rama DEALERSHIP de lectura en `findOne`/`getHistory` (`@ActiveContext` + rama dealership en `VehicleAccessService` + tests + spec del controller). Backend Engineer/Tech Lead.
2. **FIX-H7 (autorizado)**: `GET /dealerships/:id/members` exige rol que pueda ver miembros (owner/admin; seller NO ve emails de otros miembros). Decisión: la lista de miembros queda para owner/admin; el seller no accede a emails. Si el panel lo necesita para algo, se evaluará un DTO sin PII.
3. **FIX-H2 (autorizado)**: eliminar fallback `params.id` de `DealershipGuard` solo si las rutas del panel pueden aportar `X-Context-Id` (revisar prelación header vs params); ajustar `dealerships.controller.spec`.

## 3. Decisión PM: onboarding post-invitación (alcance frontend)

DECISIÓN
La invitación por email se completa mostrando en la sección Miembros el **estado `PENDING` de la invitación** (backend ya distingue PENDING/ACTIVE) hasta que el invitado la acepte; sin pantalla de onboarding adicional post-invitación en este milestone (se evalúa en el siguiente).

Razón
- Cierra el journey "invitar → ver estado" sin fricción; el email del backend notifica al invitado.
- El onboarding visual post-invitación (qué puede hacer el nuevo miembro) es mejora de UX para el siguiente milestone.

## 4. Decisión PM: `turbopack.root` (config frontend)

DECISIÓN
Se aprueba fijar `turbopack.root` en `next.config.ts` (frontend) para silenciar el warning de múltiples lockfiles y asegurar builds deterministas en CI. Cambio chico, aislado, con build de verificación.

Razón
- Build determinista en CI; sin impacto funcional.

## 5. Pendientes tras fixes

- Integración end-to-end real backend↔frontend (requiere backend vivo + DB seeded; los procesos dev siguen detenidos desde Fase 1a).
- Commit coherente por área (docs/prisma/backend/frontend) — requiere autorización del usuario.

---

# 33. Registro (2026-09-18): Fixes de revisión aplicados — estado final del milestone consignación

## 1. Fixes completados (Backend Tech Lead + Frontend)

| Fix | Resultado | Tests nuevos |
|-----|-----------|-------------|
| B1 (blocker RB-04) | Rama DEALERSHIP en lectura: `assertOwnershipOrSharedAccess` con `context`, `assertDealershipVehicleRead`, controllers forward `@ActiveContext` | +8 specs |
| H7 (PII members) | `GET :id/members` con `PermissionsGuard` → owner/admin only (seller no ve emails) | en spec |
| H2 (guard A2) | `DealershipGuard` fallback solo sin contexto o PERSONAL; WORKSHOP/PLATFORM → 403; documentado | +7 specs |
| turbopack.root (§32 §4) | Warning lockfiles eliminado (1→0), build determinista en CI | — |
| Invitaciones PENDING (§32 §3) | Badge "Invitación pendiente" en `DealershipMembersSection` por `member.status === "PENDING"` | — |

**Suite final: 56 suites / 485 tests (backend) + tsc exit 0 + build Next 19 páginas (frontend).**

## 2. Riesgo residual documentado por el TL

- `get-vehicle.handler.ts` expone email de propietarios en ownerships a la dealership titular (PII ampliado por B1). El `get-vehicle-history` ya oculta emails para no-owners. Recomendación TL: aplicar la misma regla de `shouldExposeEmails` al handler de detalle. Chico (handler + tests), puede delegarse a Backend Engineer. No bloquea el milestone; documentado como deuda a corregir antes de deploy.

## 3. Decisiones de producto pendientes (NO bloquean este milestone)

1. **Acceptance de invitación (join dealership)** — el invitado acepta y se hace miembro activo. Mismo patrón que workshops (D-034); el badge PENDING ya se muestra. Requiere definición de producto: flujo de aceptación por email + auto-registro si no tiene cuenta. Diferido al siguiente milestone.
2. **CareEpisode en contexto DEALERSHIP (D-106)** — pendiente revisión Security (ya no bloquea el milestone; las condiciones de aprobación están documentadas en sección 30 §2.4).
3. **Onboarding post-invitación** — qué puede hacer el nuevo miembro. Diferido (sección 32 §3).

## 4. Pendiente antes de deploy real

1. **Commit coherente por área** (docs → prisma → backend → frontend) — requiere autorización del usuario. Hoy hay 6 commits previos (Fase 3 QR + D-096..D-100) + cambios sin commitear del milestone completo.
2. **Integración end-to-end backend↔frontend** — requiere backend vivo + DB seeded (procesos dev detenidos desde Fase 1a; relanzar `npm run start:dev` + verificar los 485 tests + smoke test manual del flujo completo en el panel).
3. **El fix menor de PII en get-vehicle** (recomendación TL, §2).

---

# 34. Registro (2026-09-18): Plan de cierre autorizado por el usuario — PII fix → commit → integración end-to-end

## 1. Autorización PM (usuario aprobó seguir la recomendación §33 §4)

1. **FIX-PII (autorizado)**: aplicar en `get-vehicle.handler.ts` la misma regla de `GetVehicleHistoryHandler.shouldExposeEmails` (email visible solo al owner activo/super_admin; oculto para dealership y shared-access). Ejecuta: Backend Engineer. Test: +specs.
2. **Commit por área (autorizado)**: docs → prisma → backend → frontend, coherentes y cohesivos (AGENTS.md §36). Se revisará `git status`/`git diff` antes; solo archivos intencionales; mensajes según estilo del repo.
3. **Integración end-to-end (autorizada)**: relanzar backend (`npm run start:dev`) + smoke test del flujo completo (toma → panel exhibición → venta / devolución) contra stack vivo con DB seeded.

## 2. Orden de ejecución

1. FIX-PII (Backend Engineer) → suite completa verde.
2. Commit por área (PM, tras revisar diff).
3. Integración end-to-end (Backend + verificación frontend).

---

# 35. Registro (2026-09-18): Integración end-to-end completada — cierre del milestone consignación

## 1. Resultado del smoke test E2E (API viva, seed real, auth por cookies)

**24/24 pasos HTTP OK + verificación DB read-only.** Usuarios del seed (`[REDACTED]`): vendedor `user1@seeder.com`, comprador/persona `user3@seeder.com`, concesionaria Norte (`admin1@seeder.com`, owner).

| Verificación | Resultado |
|---|---|
| take-qr (PERSONAL, immediate) | 201, `purpose:"take"`, TTL 3600 |
| Aceptación take (DEALERSHIP por X-Context) | 201; ownership `company` activa; QR one-shot; VehicleAccess del vendedor creado |
| Panel exhibición `GET /dealerships/:id/vehicles` | 200, vehículo con ownership `company` + dealership |
| Detalle e historial (dealer) | 200, **sin email** del propietario (FIX-PII), con `ownership.dealership` y tramo concesionaria |
| Blindaje A1 (persona acepta take) | **409** "solo puede aceptarse en contexto de concesionaria" |
| Venta (sale QR → comprador) | 201; detail vendedor post-venta **403**; VehicleAccess del vendedor **revocado en transacción** (M3) |
| Devolución (return QR → vendedor original) | 201×3; ownership vuelve al vendedor; accesses revocadas |
| `GET /auth/me` (miembro) | 200 con `dealershipMemberships` |
| Estabilidad | Backend escuchando en 3001, 0 errores level-50 en log |

Estado: backend corriendo (PID 15764, puerto 3001, logs en `%TEMP%\opencode\hcdv-backend.*.log`).

## 2. Hallazgos fuera de alcance (registrados, NO corregidos en este milestone)

1. **BUG PREEXISTENTE (confirmado, TL Attention)**: `DELETE /api/vehicles/:id` → 500 para todo vehículo con history (ownership/transfers/mileages/QR usan FK RESTRICT y `DeleteVehicleHandler` no los considera "history"). Requiere decisión DB/TL (ADR-005): soft-delete vs cascade para vehículos frescos. **Propuesto para el próximo milestone.**
2. **Datos de smoke en BD dev**: 6 vehículos SMK0xx quedaron en dev (QR take pendientes expiran solos). Recomendación: purga manual o `db:reset` en dev.
3. **Conflictos de identidades en seed**: `user1` es a la vez persona y miembro de concesionarias — útil para pruebas, puede confundir QA al simular roles mixtos. Anotado para revisar seed en el futuro.

## 3. Estado del milestone

**COMPLETO**: producto → database → backend → frontend → security → revisión TL → fixes → commits (f66bc25, 0817e4a, 975bdd5, 91feff8) → integración E2E en verde. Sin blockers.

## 4. Candidatos para el próximo milestone (en orden sugerido)

1. **Acceptance de invitación (join dealership)** — decisión de producto diferida (§33 §3.1).
2. **D-106 CareEpisode en contexto DEALERSHIP** — aprobación Security + implementación (sección 30 §2.4).
3. **Fix `DELETE /vehicles` (ADR-005)** — bug preexistente confirmado.
4. **Onboarding post-invitación** (§32 §3).
---

# 36. Registro (2026-09-26): Robustez de email en produccion (D-109..D-124)

## 0. Contexto

El 2026-09-26 en produccion (Render, `api-follow-app`) el registro de un usuario
termino en un dead-end: el envio del email de verificacion fallo con
`Error: Connection timeout` y el comando respondio **503**. El usuario reintento y
recibio **409 CONFLICT** con el mensaje de cuenta ya existente, sin forma de
entender que el primer intento si habia creado la cuenta. Un usuario `pending` no
puede autenticarse, asi que quedaba inaccesible.

Causa raiz: `MailService` propagaba el error SMTP al listener y el flujo HTTP no lo
contenia. El 409 era el efecto de segundo orden; el defecto era el 503.

La numeracion **D-109..D-124** se asigna al formalizar este registro: el registro
llegaba a D-108, asi que el rango estaba libre. El contenido refleja lo aprobado
por el usuario y por `product-manager-hcdv`; la asignacion numerica la hace el TL
y es canonica a partir de aqui.

## 1. Frontera de error y contratos HTTP

- **D-109** - `MailService` es la FRONTERA DE ERROR del subsistema de email: sus
  metodos publicos resuelven siempre, nunca lanzan. Un fallo de envio NUNCA
  revierte la accion de negocio que lo origino ni produce 5xx. Aplica a los 12
  flujos por email.
  *Razon*: el 503 del incidente cortocircuitaba la causa y obligaba al usuario a
  repetir una operacion ya persistida.
- **D-110** - `register`, `forgot-password` y `resend-verification` responden
  **siempre 201** con cuerpo anti-enumeracion, exista o no la cuenta.
- **D-111** - Solo `register` expone el resultado, en
  `emailVerification.state: 'accepted' | 'failed'` (`RegisterResponseDto`). No hay
  riesgo de enumeracion: el solicitante acaba de crear la cuenta.
- **D-115** - `accepted` significa que el relay SMTP acepto el mensaje en el
  handshake. **NO significa entregado.** Sin DSN ni webhook de bounce no se ofrece
  un estado `delivered`; ofrecerlo seria mentir.

## 2. Clasificacion de errores, reintentos y timeouts

- **D-112** - Todo envio se ejecuta como `Command -> Handler -> Evento -> Listener
  -> MailService`, en ese orden. El estado de exito precede siempre a la emision.
- **D-113** - Clasificacion transitorio vs permanente segun **RFC 5321: 4xx
  transitorio, 5xx permanente** (mas allowlist de codigos de red de Node). Maximo
  **3 intentos totales**, backoff 2s / 8s con jitter. **El reintento reenvia el
  MISMO token y el MISMO payload**: un timeout de SMTP es ambiguo (el servidor pudo
  aceptar el mensaje y perder la respuesta), asi que regenerar el token produciria
  un link muerto sin que nada lo delate.
  *Correccion aplicada durante la implementacion*: la primera version clasificaba
  como transitorio todo `>= 500`, lo que reintentaba un `550` (buzon inexistente)
  tres veces. Detectado por test.
- **D-114** - Timeouts obligatorios en la conexion SMTP. Sin ellos, un relay
  colgado retiene el listener indefinidamente y el unico sintoma observable es la
  ausencia de emails.

## 3. Seguridad

- **D-116** - TLS con verificacion de certificado **habilitada por default**
  (`SMTP_REJECT_UNAUTHORIZED=true`) y `requireTLS` en el puerto 587. Poner `false`
  abre la conexion a MITM sobre los links de invitacion, que son la via de
  onboarding del owner.
- **D-120** - **Los tokens nunca se loguean.** La correlacion es por id de dominio;
  cuando el evento no transporta un id, por email **enmascarado** (`maskEmail`,
  helper compartido para que el formato no diverja entre archivos).
- **D-121** - `resend-verification` tiene damping **silencioso** por destinatario
  (5/hora). Al alcanzar el limite se responde el mismo 201 sin enviar nada: un 429
  o un mensaje distinto seria un orador de cuentas.
- **D-122** - El damping es **in-memory** y se acepta asi en el MVP
  mono-instancia: es control de abuso, **no frontera de seguridad**. Si alguna vez
  pasa a ser un control de seguridad real, debe moverse a almacenamiento
  compartido ANTES de depender de el. Deuda registrada, no olvido.
- **D-117** - Una invitacion a miembro ACTIVO debe notificarse por email en el
  MVP. **PENDIENTE de producto**: depende del journey de aceptacion (P-3). Hoy el
  listener solo envia en `pending_claim`; el skip preserva el comportamiento
  vigente. **Fase 2, no implementado.**

## 4. Observabilidad

- **D-118** - `GET /api/health` expone el estado de degradacion del servicio de
  correo con **minimo privilegio**: solo `smtp.configured`. No devuelve host,
  puerto, proveedor, ultimo error ni contadores, porque es un endpoint publico y
  un orador de infraestructura es un activo para un atacante.
  *Limite honesto de la senal*: la alcanzabilidad real del relay NO se puede
  determinar desde ahi sin enviar un correo de prueba, y un endpoint publico que
  dispara correos es un vector de spam.
- **D-123** - Logs estructurados de resultado de envio: `Mail accepted` con
  `attempts`, y `Mail failed after retries` con `code`, sin PII ni tokens.
- **D-124** - **Fase 1 NO persiste estado de entrega.** No hay columna de delivery
  state, ni tabla de intentos, ni outbox: seria infraestructura nueva sin
  necesidad para el incidente que la motiva. Persistirlo es Fase 2.

## 5. Transferencias

- **D-119** - Las notificaciones de transferencia usan **email + panel in-app**. Un
  fallo de email no altera el contrato HTTP del comando que origino la
  transferencia. No se abre un canal adicional "solo cuando falla", porque
  notificar unicamente el error es peor producto que el flujo normal.

## 6. Hallazgos de seguridad FUERA de este alcance

1. **`get-invitations` expone el token de invitacion en claro** y
   `InvitationResponseDto` lo incluye. Es un token activo y reutilizable. No se
   corrige aqui porque el cambio de contrato (y el journey de aceptacion que lo
   necesita) es decision de producto/seguridad, no un ajuste de robustez de email.
2. **Token en la URL del frontend** (`/invitations/{token}`): llega al navegador y
   potencialmente a `Referer`.

## 7. Correccion de etiquetado

El prefijo **`D-106` aparece con dos significados distintos** en el repositorio:

1. En este registro, **D-106** es "Atenciones durante la tenencia: la concesionaria
   puede registrar CareEpisodes", decision **diferida, pendiente de revision
   Security** (seccion 30, D-TL-18).
2. En varios comentarios de codigo y titulos de spec de listeners de email,
   "D-106" se usaba para decisiones de email de invitacion que **este registro
   nunca definio**.

**No hay colision de numeracion** (el registro llega a D-108, asi que D-109..D-124
estan libres), pero si un **etiquetado incorrecto** que manda a buscar una decision
de CareEpisodes cuando se quiere entender un email. Los comentarios de los
listeners tocados se realinearon a D-109..D-124. Los specs con el titulo historico
"D-106 mail de invitacion" quedan pendientes de alinear (cambio de texto, sin
cambio de comportamiento).

## 8. Estado de la Fase 1

**IMPLEMENTADA y verificada**: frontera de error sin excepciones, clasificacion
RFC 5321 con reintentos, timeouts, TLS seguro, correlacion sin PII, damping
silencioso, health minimo, `RegisterResponseDto` con estado de entrega, y tests
del camino de error (antes 0 cobertura). Suite completa en verde: **90 suites /
759 tests**.

**FUERA de esta fase**: persistencia del estado de entrega (D-124), notificacion
por email de invitaciones a miembro activo (D-117 / P-3), y correccion de la
exposicion de tokens en `get-invitations` (hallazgo 6.1).

**Diagnostico que sigue abierto**: los timeouts hacen el fallo visible y acotado,
pero NO arreglan la causa. La conectividad saliente hacia el relay SMTP desde
Render sigue sin diagnosticar y requiere conocer `SMTP_HOST` / `SMTP_PORT` /
proveedor. Este registro no afirma ningun proveedor concreto porque no fue
verificado.

---

# 37. Registro (2026-09-27): Cambio de transporte de email a API HTTP (D-125..D-127)

## 0. Contexto

La instrumentacion de la seccion 36 cumplio su objetivo: los logs de produccion
pasaron de un error generico a codigo, intentos y correlacion. Con esa senal se
pudo cerrar la causa raiz que la seccion 36 dejo abierta.

`api-follow-app` corre en Render con `plan: "free"`. La documentacion de Render
es explicita: *"Free web services can't send outbound network traffic on ports
25, 465, or 587, commonly used for SMTP."* Los tres puertos SMTP estan
bloqueados. Por eso todos los envios fallaban con `ETIMEDOUT` / `ESOCKET`:
codigos de socket de Node, nunca una respuesta SMTP. No habia ni un solo
`Mail accepted` en los logs. El correo no habia funcionado nunca desde ese
servicio.

Decision del usuario: migrar a **Resend** (API HTTPS), no pagar el plan.

## 1. Decisiones

- **D-125** - El envio de email pasa de SMTP a **API HTTPS de Resend**. No es una
  preferencia estetica: es la unica via de salida que el plan actual permite. El
  egreso HTTPS no esta restringido.
- **D-126** - **D-113 se reformula para HTTP.** La regla canonica ya no puede ser
  "4xx transitorio, 5xx permanente" de RFC 5321 porque esos codigos son SMTP y en
  HTTP la semantica se invierte en los casos que importan: un 429 es transitorio
  y un 403 por cuota excedida es PERMANENTE hasta el reset. Se reemplaza por una
  tabla explicita de los `name` de error del proveedor, con el `statusCode` como
  respaldo y la excepcion de `application_error` con `statusCode: null` tratada
  como transitoria (no hubo respuesta HTTP: es una caida de red).
  *Consecuencia directa*: los codigos de quota (`daily_quota_exceeded`,
  `monthly_quota_exceeded`) no se reintentan. Reintentar no los recupera y
  descarga la API contra el limite del plan.
- **D-127** - **El reintento ahora es idempotente por garantia del proveedor.**
  Se genera UNA clave de idempotencia por envio logico y se reutiliza en todos
  los intentos. Resend deduplica en vez de enviar un segundo email.
  Por que importa: con SMTP, un timeout era ambiguo (el servidor pudo aceptar el
  mensaje y perder la respuesta) y la unica mitigacion era adivinar. Con la clave,
  la ambiguedad desaparece: ante la duda se reintenta con la misma clave y el
  resultado es el mismo mensaje. La logica de negocio de D-113 queda intacta.

## 2. Lo que NO cambio

- `MailService` sigue siendo la **frontera de error unica** (D-109): resuelve
  siempre, nunca lanza, y ningun comando puede responder 5xx por un fallo de
  email. El transporte cambio; el contrato no.
- `MailSendResult` no se toco. **Cero cambios en listeners, handlers y controllers.**
  Ese era el objetivo de haber dejado la frontera donde estaba.
- `accepted` sigue significando aceptacion por el proveedor, **no entrega**
  (D-115). Sin webhook de eventos de Resend no hay senal de entrega o bounce, y
  ofrecer ese estado seria mentir.
- La API de `register` no cambia.

## 3. Fallo critico que se corrigio durante la migracion

El SDK de Resend **no lanza excepciones ante errores de API**: `emails.send()`
resuelve con `{ data: null, error }` (verificado en el dist de resend@6.30.0).
La adaptacion inicial hacia `const info = await send(...)` y leia `info.messageId`.

Consecuencia: ante un rechazo de la API (API key invalida, remitente sin
verificar, payload invalido) el codigo resolvia, no habia excepcion, y se
reportaba **`ok: true` con un "Mail accepted" en el log**. `register` habria
respondido `emailVerification.state: 'accepted'` de un mensaje que nadie iba a
recibir.

Es **peor que el 503 original**: el 503 al menos era visible. El falso `accepted`
es invisible y deja al usuario en un dead-end sin ninguna señal de que发生了什么.

Mitigaciones:
- El `error` del SDK se convierte en excepcion para que el `catch` sea el unico
  lugar que decide, en vez de duplicar la logica de reintento en dos caminos.
- Test de regresion explicito: `NO reporta exito cuando el SDK resuelve con error`.
- El identificador del mensaje ahora se lee de `data.id`, no de `messageId`.

## 4. Dos detalles del SDK que condicionaron el diseno

1. **El SDK descarta el error original.** Su `catch` convierte TODO fallo de
   `fetch` (DNS, TCP, TLS, y tambien nuestro propio abort) en
   `{ name: 'application_error', statusCode: null, message: 'Unable to fetch data.' }`.
   Sin distinguirlos, un timeout de red y un timeout nuestro serian el mismo log.
   Por eso el timeout es **nuestro**: se crea un `AbortController` por intento y,
   si el signal se disparó, el diagnóstico real (`MAIL_TIMEOUT`) reemplaza al
   genérico. Sin esto, D-123 perdía precisión justo cuando más la necesita.
2. **`signal` no está tipado pero sí se propaga.** `post()` arma
   `{ method, body, ...options, headers }` y se lo pasa a `fetch`. El cast está
   acotado a una forma local y documentado; no es un `as any` genérico.

Nota sobre `statusCode: null`: el SDK usa `null` para significar "no hubo
respuesta HTTP" y `undefined` para "no aplica". Normalizar `null` a `undefined`
hacía desaparecer la única señal que separa una caída de red de un rechazo del
proveedor, y dejaba el mecanismo de reintentos muerto en la caida de red. Hay
test que lo cubre.

## 5. Variables de entorno

- `RESEND_API_KEY` (nueva, requerida).
- `MAIL_SEND_TIMEOUT_MS` (nueva, default 15000). Reemplaza los tres timeouts SMTP.
- `SMTP_FROM` **se conserva con su nombre** aunque el transporte ya no sea SMTP,
  para no tocar variables de produccion en el mismo cambio que las introduce. El
  renombre a `MAIL_FROM` queda pendiente: es cosmético, no funcional, y hacerlo
  junto con un deploy de migracion de proveedor suma riesgo sin benefit.
- `SMTP_RETRY_ATTEMPTS` y `SMTP_RETRY_BASE_DELAY_MS` se conservan por el mismo
  motivo.
- Se eliminan `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`,
  `SMTP_REJECT_UNAUTHORIZED` y los tres timeouts SMTP.
- `nodemailer` y `@types/nodemailer` salen de las dependencias.

## 6. D-116 (TLS) queda satisfecho por el transporte

La verificacion de certificado ya no es configuracion nuestra: el SDK habla HTTPS
con `api.resend.com` y la validacion TLS la hace el runtime. Se elimino
`SMTP_REJECT_UNAUTHORIZED` y con el los tests de `rejectUnauthorized` y
`requireTLS`, que ya no tenian objeto.

## 7. Pendiente

- **`SMTP_FROM` debe apuntar a un dominio VERIFICADO en Resend.** El codigo
  descartado usaba `onboarding@resend.dev`, que es el dominio de pruebas: solo
  entrega a la casilla del dueno de la cuenta y falla en silencio para cualquier
  otro destinatario. Hay test que verifica que el remitente enviado NO es
  `resend.dev`, pero la verificacion real es en el panel del proveedor.
- **Renombrar `SMTP_*` a `MAIL_*`**: cosmético, pendiente.
- **Webhook de eventos de Resend** para `delivered` / `bounced`: es lo que
  permitiria honestamente discutir el estado de entrega (D-115) y detecting
  rebotes duros. Fase 2, no en el MVP.
- **Los titulos de spec con "D-106 mail de invitacion"** siguen sin alinear.
  Ahora el codigo de `mail.service.ts` cita D-117, que si es la decision de
  email de invitacion.
- **Restaurar el commit `86bc07b`**: sigue incluyendo los 170 archivos borrados de
  `frontend/`, que no correspondian. Pide autorizacion para `reset --soft` +
  `amend`.

---

# 38. Registro (2026-10-02): Entrega de vehículos 0km por concesionaria (D-128..D-142)

> **ESTADO: DECISIONES ACEPTADAS (2026-10-02).**
> Cierra el gap funcional detectado sobre D-101..D-108: la dealership podía recibir
> y vender vehículos, pero **no podía dar de alta los suyos**. Sin esto, la cadena de
> consignación arrancaba siempre en un tercero y nunca nacía en el punto de partida real del negocio.
> Diseño técnico cerrado por el Tech Lead Backend (A-0..A-7). **Ninguna de estas decisiones está implementada todavía.**

## Contexto: por qué nace

El producto tenía la cadena `Propietario → Concesionaria → Comprador` construida y verificada, pero el **primer eslabón no existía**: una concesionaria con 0km nuevos en su stock no tenía forma de cargarlos. Solo podía recibir vehículos de terceros.

Consecuencia de negocio: **la historia digital del vehículo no nacía en el punto donde realmente empieza** (el fabricante, la fábrica, el alta). El primer registro del auto siempre era de un tercero.

Consulta del product owner (2026-10-02) sobre la propuesta de que la dealership registre sus 0km y genere un QR de traspaso al comprador.

## D-128 — El 0km lo da de alta la dealership y queda como primer titular

**Decisión:** la dealership registra el vehículo y queda como **primer titular** (`OwnershipType = 'company'`, `dealershipId` poblado, `userId = NULL`), respetando el CHECK XOR de D-DB-1.

**Razón:** tres Grounds, en orden de peso:

1. **Consistencia con D-101**, que ya decidió que la dealership es propietaria intermedia. La dirección es `Propietario → Concesionaria → Comprador`; un 0km es el caso donde el eslabón inicial es la propia dealership.
2. **Realidad legal:** un 0km en stock es inventario de la concesionaria hasta que se vende. **Sí es propietaria.** Negarlo contradice el mundo físico.
3. **Cero costo de modelo:** el schema, los CHECKs y la machinery de ownership ya existen (migraciones M1+M2 aplicadas). No se agrega ningún enum, tabla ni CHECK nuevo.

**Impacto:** el alta de vehículo 0km deja de ser una funcionalidad nueva y pasa a ser **extensión natural de la consignación ya construida**.

**Alternativas descartadas:**

- **Rol "originador del registro" / dealership-no-owner.** Planteado inicialmente por el product owner. Descartado: `OwnershipType` es `{owner, co_owner, company}` y un cuarto tipo rompe el CHECK `ownership_type_company` de D-DB-1 y la trazabilidad. Además contradice D-101. La preocupación que lo motivaba ("un taller no es propietario por registrar una atención") **no aplica**: D-102 decidió explícitamente que concessionaria ≠ taller.
- **Vehículo sin titular hasta la venta.** Inviable: contradice D-101 y `VehicleOwnership` exige XOR (`userId` XOR `dealershipId`, ambos NOT NULL en la rama correspondiente).

## D-129 — QR de venta presencial, en el momento de la entrega

**Decisión:** el QR de venta se escanea en la entrega. `purpose = 'sale'`, `source = 'presencial'`, TTL 1h. **No hay claim diferido.**

**Razón:** cierra la pregunta abierta sobre extender la ventana del QR. El comprador está presente; extender el TTL solo agranda la ventana de exposición de un bearer token sin ganancia.

**Impacto:** **no se toca `QrStatus`, `TransferStatus` ni la maquinaria de QR.** Es el diseño ya implementado (D-085 / D-086 / D-104).

**Alternativa descartada:** claim diferido (QR `pending` con TTL largo y activación días después). Se descartó por costo —requería estado nuevo en `QrStatus`— sin benefit para el journey real.

## D-130 — Registro obligatorio en destino, opcional en el mostrador

**Decisión:** el comprador debe tener `Identity` para recibir la titularidad (el QR es bearer: `token @unique`, one-shot). Pero **el registro no es una puerta en el mostrador**.

| Si el comprador… | Resultado |
|---|---|
| Se registra en la entrega | Transferencia inmediata. |
| Dice "después" | **La titularidad queda en la dealership.** Se crea un registro de venta pendiente de activación. **El dealer NO se bloquea.** |

**Razón:** si el registro fuera un bloqueo duro y el comprador no se registra, el dealer tiene un auto vendido en papel cuyo sistema dice que sigue siendo suyo → se traba una operación comercial ya cerrada.

**Restricción estructural verificada:** la alternativa "transferir al entregar y vincular la cuenta después" está **bloqueada por la arquitectura aprobada**. `VehicleOwnership` exige XOR y ninguno de los dos lados puede ser nulo, así que **no existe ownership sin titular identificado**. La única vía coherente con D-DB-1 es transferencia contra aceptación.

**Alternativas descartadas:**

- **Transferencia automática al momento de la entrega** (sin aceptación del receptor). Descartada: rompe el consentimiento de `ownership`. Cualquiera podría "venderle" un auto a un tercero.
- **Registro directo en el mostrador con verificación por SMS.** Descartada explícitamente: el ida-y-vuelta al email **no es fricción, es el mecanismo de verificación**. Reemplazarlo por SMS conserva la fricción y abre una vía de toma de control sobre la propiedad por número de teléfono reciclable — un agujero en el activo central del producto.

## D-131 — Estado "venta pendiente de activación" visible en el panel

**Decisión:** el panel de la dealership muestra el vehículo como *vendido, pendiente de activación* mientras la titularidad no se haya transferido.

**Razón:** honestidad del panel. El dealer ve que vendió aunque la titularidad siga siendo suya. Sin este estado el panel sería optimista y el dealer asumiría entrega.

**Impacto:** estado nuevo en `VehicleTransfer` (no en `QrStatus`). Decisión técnica de modelado en manos del Tech Lead.

## D-132 — VIN: normalización permanente + exclusión de I/O/Q

**Decisión:** el VIN se **normaliza siempre** (uppercase, sin espacios, sin guiones) en alta y en edición. Se rechazan las letras `I`, `O` y `Q`.

**Razón:** el `@unique` de Postgres compara strings crudos. Sin normalización, `JH12AB1234567890`, `jh12ab1234567890` y `JH12 AB1234567890` son **tres vehículos distintos con tres historias distintas** en la base. Para un producto cuya tesis es "historial confiable", la identidad del vehículo no puede depender de cómo alguien tipeó un código.

`I`/`O`/`Q` están excluidas por el estándar ISO 3779 porque se confunden con `1`/`0`/`9`. No es purismo: es la detección del error de tipeo más común, gratis.

**Naturaleza:** es una **transformación**, no una validación. El valor almacenado es siempre el canónico.

**Estado previo verificado:** `@unique` ya existe (`schema.prisma:1189`) y el `P2002` ya se mapea a 409 (D-041). **Lo que faltaba era la normalización** — la restricción estaba ~70% cumplida.

**Pendiente de definición técnica:** longitud exacta (17 estándar; algunos mercados difieren).

## D-133 — La dealership edita el vehículo solo mientras es titular activo

**Decisión:** la dealership puede modificar los datos del vehículo, incluido el VIN, **únicamente mientras es titular activo**. Al transferirse la titularidad, pierde toda escritura.

**Razón:** sin este límite, una concesionaria puede seguir editando el auto que le vendió a un cliente hace un año. La escritura muere con la transferencia, en línea con la regla de que el timeline del vehículo es inmutable una vez que arranca la historia del dueño.

**Alternativa descartada:** editar sin límite (el dealer "ya no tiene nada que perder"). Descartada.

## D-134 — El VIN solo se ve en el detalle del vehículo, vista de owner

**Decisión:** el VIN se expone únicamente en la vista de owner. **Nunca** en la ficha pública del QR de transferencia, **nunca** en la URL del QR.

**Razón:** el comprador tiene el vehículo físico enfrente — leer 17 caracteres no aporta nada. Y un identificador enumerable en una URL pública es vectos de fuga.

**Consistencia verificada:** `DealershipVehicleResponseDto` expone `vin`, pero el panel lista solo vehículos donde la dealership **es titular activa**, así que el VIN se ve *porque es owner*. No es una excepción al principio: es su aplicación. **Nunca decir "el VIN no se muestra al dealer"** — durante exhibición sí se muestra, y debe.

## D-135 — Google OAuth aprobado, con rollout acotado

**Decisión:** se incorpora login con Google. **Rollout:** usuarios **nuevos** que llegan por QR de dealership. El login por contraseña **se mantiene** para cuentas existentes. **Desvincular cuentas queda fuera de MVP.**

**Linking por email:** auto-link silencioso + notificación al email vinculado. Sin confirmación explícita.

**Razón:** la fricción real del mostrador no son los campos del formulario, es la **cadena de pasos**: el usuario recién registrado nace con `status = 'pending'` y `LoginHandler` rechaza `status !== 'active'` → ida y vuelta al email obligatorio → segundo login. Sumado al deep link perdido, son ~9 pasos para ver un auto que tiene enfrente.

OAuth **elimina la cadena entera**, no solo la cantidad de campos.

**Por qué es la única opción que resuelve fricción y seguridad a la vez:** `email_verified: true` viene de Google por construcción. Se conserva la verificación de email — que es la que impide que cualquiera que conozca el email de Juan acepte la titularidad del auto de Juan.

**Estado previo verificado (corrige un supuesto erróneo):** el modelo `OauthAccount` **ya existe y está migrado** (`schema.prisma:365-384`, `enum OauthProvider` incluye `google`), con `@@unique([provider, providerUserId])`. Fue creado y nunca cableado.

**Alternativas descartadas:**

- **OTP / magic link por email como solución primaria.** Reemplaza un ida-y-vuelta al email por otro. Peor en mostrador.
- **Optimizar solo el formulario.** `autoComplete` ya está en los campos. Es prácticamente un no-op.
- **Confirmación explícita de linking.** Agrega fricción exactamente en el mostrador, que es lo que se busca eliminar.
- **Desvincular cuentas.** Endpoint nuevo con implicaciones de seguridad reales. No se necesita para lanzar.

## D-136 — El `redirect_uri` de Google vive en el dominio del frontend

**Decisión:** `redirect_uri` = `https://autentia-ui.vercel.app/api/auth/google/callback`. **No** en el dominio de Render.

**Razón:** el frontend y la API están en **dominios distintos** (`vercel.app` / `onrender.com`). El frontend llama a la API vía rewrite same-site de Vercel (`vercel.json`), de modo que las cookies del backend quedan **host-only de `vercel.app`**. Si el callback de Google se sirviera desde `onrender.com`, la cookie quedaría host-only de ese dominio y **el frontend nunca la enviaría** → sesión muerta justo después de aceptar una transferencia de propiedad.

**Impacto:** es la única opción que **no requiere cambiar el modelo de sesión actual**. La alternativa (tokens en body) obligaría a rehacer el modelo de auth en medio de una feature de concesionarias.

**Estado verificado de producción:** `NEXT_PUBLIC_API_URL` en Vercel es `https://autentia-ui.vercel.app/api` (**relativa al rewrite, no al backend**). La sesión actual es **correcta y está sana**. No debe tocarse.

## D-137 — `LOWER(email)` es prerrequisito de seguridad, no una mejora

**Decisión:** se agrega índice único funcional `LOWER(email)` y se normalizan los lookups por email.

**Razón:** el índice unique de email actual es **case-sensitive**. `Juan@Gmail.com` (de Google) y `juan@gmail.com` (existente) **pueden coexistir como dos cuentas distintas** → dos titulares sobre el mismo vehículo. Para login es un bug; para este producto es **integridad de la historia**.

**Alcance verificado — no es una migración, es cambio cross-cutting:** hay **7 call sites case-sensitive** que deben corregirse. El más crítico:

```
vehicles/commands/transfer-vehicle:41   where: { email: value }   ← resuelve el comprador del QR
```

Si ese lookup no normaliza, **el flujo QR de venta falla en silencio**. Está en el camino crítico de D-079..D-083.

**Precedente:** existe el patrón correcto ya en el repo (`mode: 'insensitive'`, e índice funcional en `migrations/20260916000000_add_user_alias:21`). No se aplicó de forma uniforme.

## D-138 — El preflight de duplicados es gate bloqueante; nunca auto-mergear

**Decisión:** antes de aplicar la normalización de email, un preflight busca duplicados por `LOWER(email)`. Si encuentra casos, **la migración no corre** y los casos se resuelven **a mano**.

**Razón:** mergear dos cuentas que difieren solo en casing puede **fusionar dos cadenas de ownership distintas** → dos vehículos con la misma historia. Eso no lo arregla un script; lo arregla una persona mirando los casos. El preflight es un gate, no un reporte informativo.

## D-139 — La transferencia de titularidad nunca se bloquea por datos de perfil

**Decisión:** si el proveedor OAuth no devuelve nombre, la transferencia de titularidad **no se bloquea**. Perfil incompleto con placeholder neutro + prompt posterior en UI.

**Razón:** que un auto no se pueda transferir porque el comprador no tiene nombre cargado es absurdo. `User.firstName`/`lastName` son NOT NULL; **cómo** resolverlo (relajar NOT NULL vs valor derivado) es decisión técnica del Tech Lead, pero la **restricción de producto es firme: el perfil no bloquea la titularidad**.

## D-140 — Secuencia: el alta de 0km antes que OAuth. OAuth no bloquea el 0km

**Decisión:** se implementa primero el alta de vehículo por dealership y después OAuth.

**Razón:** OAuth **no es requisito del 0km**. El flujo completo funciona con email+password, que es lo que hay hoy. OAuth es optimización de fricción, no habilitador. El 0km no puede quedar bloqueado detrás de un trabajo de auth de 16 días.

**Encuadre correcto:** OAuth no es "16 días por el 0km". Es una **mejora de auth de todo el producto** que esta feature dispara.

## D-141 — La dealership puede registrar kilometraje posterior al ingreso

**Decisión:** `POST /vehicles/:id/mileage` se extiende a la dealership titular.

**Razón:** la pre-entrega genera kilómetros, las pruebas generan kilómetros. Un vehículo **clavado en 0 km para siempre** es un producto roto — y contradice la distinción de confianza que el producto necesita sostener.

**Impacto:** habilita pasar de **"0 km"** a **"0 km + primera lectura real"**. `mileage: 0` es un valor válido y presente: `GET /vehicles/:id` ya devuelve los últimos 5 → `[]` = sin registro, `[{ mileage: 0 }]` = 0 km. **No requiere cambiar el contrato.**

## D-142 — Alcance de cierre de la feature de 0km

Confirmado como **Gap 1** (~3 días, **cero migraciones**):

1. Alta de vehículo en contexto DEALERSHIP → `Vehicle` + `VehicleOwnership(type=company)` + kilometraje inicial, en transacción.
2. Permiso de alta/edición para dealership + matriz de roles (dueño/vendedor/admin).
3. Normalización de VIN (D-132) en alta y edición, una sola definición.
4. Regla de escritura acotada a titular activo (D-133).
5. Extender registro de kilometraje a dealership (D-141).
6. **Fix del deep link del QR** en el registro — el link a `/register` no propaga `next`, hoy el comprador que entra por QR **pierde el token al registrarse**. P0, e impacta directo el journey de D-129/D-130.

## Hallazgo técnico de infraestructura (no decisión de producto, pero condiciona OAuth)

**El comportamiento de `SameSite: Strict` tras un redirect cross-site es divergente por navegador:**

| Navegador | Cookie `Strict` en el callback OAuth |
|---|---|
| Chrome / Edge (macOS) | Se envía (usa el iniciador, ignora la cadena de redirects) |
| Firefox | **No se envía** ([Bug 1465402](https://bugzilla.mozilla.org/show_bug.cgi?id=1465402)) |
| Safari iOS | **No se envía** |
| WebKit | Alineándose a no enviarla ([PR #27522](https://github.com/WebKit/WebKit/pull/27522)) |

Dos consecuencias:

1. La cookie anti-CSRF de `state` **debe** ser `Lax`. Hay precedente en el repo (`impersonationTokenCookieOptions`).
2. El callback **no** debe responder `302`: debe responder `200` + `meta-refresh`, para que la navegación nueva la inicie un documento ya servido desde `vercel.app`.

**El fallo no se reproduce en desarrollo** (en dev el access token es `lax`). Pasa QA en Chromium y rompe en producción para Firefox e iOS → **E2E en build con `NODE_ENV=production` y en Firefox/Safari es obligatorio.**

## Bug latente detectado (destapado por OAuth)

`auth/commands/reset-password/reset-password.handler.ts:35` usa `userCredential.update(...)` en lugar de `upsert`. Un usuario creado con Google no tiene fila `credential` → `P2025` → **HTTP 500**. "Olvidé mi contraseña" quedaría roto para usuarios Google-only. `ChangePasswordHandler` sí lo maneja correctamente.

## Bug latente detectado (preexistente, en el camino crítico del QR)

`register/page.tsx` enlaza a `/register` **sin propagar `next`**, mientras `login/page.tsx` sí lo maneja. Quien entre por el QR de transferencia y se registre **aterriza en el home sin ver su vehículo**. Está en el punto de D-142 #6.

## Estado

- **ACEPTADAS (2026-10-02):** D-128..D-142.
- **Diseño técnico:** cerrado por el Tech Lead Backend (A-0..A-7). Incluye `assertDealershipVehicleWrite` en `VehicleAccessService`, autorización por rama de handler (no `@Permissions` en ruta, porque `POST /vehicles` hoy no tiene `PermissionsGuard` y agregarlo rompería el alta personal), y `VIN_PATTERN` como una sola definición heredada por `UpdateVehicleDto` vía `PartialType`.
- **Sin implementar.** Nada de esto tiene código todavía.
- **Estimaciones:** Gap 1 ~3 días / 0 migraciones. Gap 2 (OAuth) ~16 días / 5 migraciones. La estimación inicial de OAuth (~6 días) fue incorrecta: no incluía los 7 call sites de `LOWER(email)` (~2.5 días) ni el E2E multi-navegador (~1.5 días).

## Pendientes

- **Producto:** nombre de fallback cuando OAuth no devuelve nombre (restricción ya fijada en D-139; la forma es técnica).
- **Producto/Comunicación:** el código llama al producto **"Autentia"** (aparece en D-100) y la documentación interna **HCDV**. Hay que alinear antes de escribir microcopy definitivo.
- **Arquitectura:** confirmación de que `google-auth-library` es la dependencia única aceptada.
- **Infra:** E2E de OAuth contra el redirect real de Google (los query params a través del rewrite de Vercel no están documentados — no asumir, probar).
- **Contexto multi-repo:** se creó `AGENTS.md` en `web-follow-app`, que estaba vacío de producto (solo el bloque autogenerado de Next.js). Documenta el contrato entre repos y declara el `DECISION-REGISTER` del backend como fuente de verdad de producto.

# 39. Revisión post-Security y post-Frontend (2026-10-02): D-143..D-157

Esta sección **corrige dos decisiones de la sección 38** antes de implementar. Las revisiones de Security y Frontend detectaron que **D-133 y D-141 eran incorrectas**, y que **D-130 estaba bloqueada sin que nadie lo hubiera detectado**.

## Verificación previa (lo que sobrevive y lo que no)

Todo lo decidido abajo se verificó contra el código, no contra reportes.

| Afirmación | Resultado |
|---|---|
| `VehicleResponseDto` no expone `mileages` | **CONFIRMADO** — y es peor de lo reportado |
| `recordedByMemberId` nunca se escribe | **CONFIRMADO en runtime** — el handler no lo escribe; el seed sí |
| `source` lo elige el cliente | **CONFIRMADO** — `record-mileage.dto.ts:9` `@IsEnum(MileageSource)` |
| El preview del QR exige JWT | **CONFIRMADO** — `vehicles.controller.ts:102` |
| `MileageSource` ya incluye `dealership` | **CONFIRMADO** — `schema.prisma:85`. Sin cambio de enum |
| "El VIN es editable por la dealership titular" | **ERROR PROPIO — revertido en D-143** |

### Corrección 1 — el bug de `mileages` es peor de lo reportado

`get-vehicle.handler.ts:55` **sí consulta** `mileages: { orderBy: { recordedAt: 'desc' }, take: 5 }`. Pero `VehicleResponseDto.from()` **no lo copia al response** (`vehicle-response.dto.ts:51-73`).

**La API hace una query que después tira el resultado a la basura.** No es "no se expone": es "se paga el costo y se descarta".

Esto **invalida el impacto declarado en D-141** ("`GET /vehicles/:id` ya devuelve los últimos 5... **No requiere cambiar el contrato**"). Era falso. Corregido en D-157.

### Corrección 2 — un bug de monotonía que nadie había detectado

`record-mileage.handler.ts:28-32` compara contra:

```ts
orderBy: { recordedAt: 'desc' }, take: 1   // el ÚLTIMO por fecha
```

**No contra `max(mileage)`.** Con la secuencia `100 → 200 → 150`, el último por fecha es `150`, así que `175` se acepta — aunque el máximo histórico sea `200`.

**El odómetro puede retroceder respecto del máximo histórico.** La monotonía existe (Security Review #14, P1, línea 25) pero está mal formulada. Corregido en D-150.

Además: no hay `$transaction` entre el `findFirst` (línea 28) y el `create` (línea 43). Dos requests concurrentes leen el mismo valor y ambos pasan.

### Corrección 3 — el preview público era la intención original, nunca implementada

El propio controller lo dice, en el comentario de `vehicles.controller.ts:209-210`:

> *"GET: preview del QR (vehicle + emisor) — no requiere ser owner (el receptor debe poder consultarlo antes de aceptar)."*

**La intención está documentada en el código y el guard nunca se abrió.** No es una funcionalidad nueva: es terminar algo que ya se decidió. Pero hoy el comentario miente. Corregido en D-151.

## D-143 — El VIN es inmutable desde el alta *(corrige D-133)*

**Decisión:** el VIN **no es editable**, ni siquiera por el titular activo. La escritura del VIN ocurre **una sola vez**, en el alta.

**Razón:** D-133 decía que la dealership podía editar "los datos del vehículo **incluido el VIN**". El vector es directo:

1. Se crea el 0km con VIN `X`
2. Se le cargan 200.000 km de historial falso
3. Se edita `X` → `Y`
4. El historial falso queda atribuido a `Y`
5. `X` queda **libre** → otro vehículo lo reclama

El propio razonamiento de D-133 lo condemnaba: *"el timeline es inmutable una vez que arranca la historia del dueño"* — eso es cierto, pero D-133 limitaba **cuándo** se edita, no **qué**. **Editar un VIN no es editar un atributo: es reescribir la identidad del sujeto del registro.** Un VIN no es un dato; es el sujeto.

**Efecto sobre D-133:** la regla "escritura acotada a titular activo" **se mantiene intacta**. Lo único que cambia es que el VIN sale del conjunto editable.

**Alternativa descartada:** edición libre del VIN mientras se sea titular. Descartada por el vector de contaminación cruzada arriba.

## D-144 — La corrección de VIN es un flujo auditado en el producto, no un ticket de soporte

**Decisión:** si el VIN es incorrecto, se corrige **dentro del producto** mediante un flujo dedicado. No hay ticket de soporte.

Requisitos del flujo:
- Solo **owner y admin**. El vendedor no cambia identidad.
- **Motivo obligatorio.**
- Se registran **valor anterior y nuevo**.
- Se emite evento y queda visible en el timeline del vehículo.
- El VIN nuevo debe pasar la validación de D-145.

**Razón:** el argumento decisivo no es la fricción — es la **trazabilidad**. Si el cambio de identidad de un vehículo vive en un ticket de soporte, queda **fuera de la historia del vehículo**, y la historia del vehículo *es* el producto. Un ticket es un canal paralelo donde nadie va a buscar.

Secondary: el ticket escala mal y degrada la operación; además genera un cuello de botella que el flujo auditado no tiene.

**Alternativa descartada:** ticket de soporte (propuesta inicial del PM). Descartada por dejar la identidad del vehículo fuera de su propia historia.

## D-145 — ~~Validación de dígito verificador VIN~~ → REDUCIDA A FORMATO (2026-10-02)

> **SUPERADA el 2026-10-02 antes de implementar.** Ver abajo el texto original y la decisión vigente.

### Texto original (supersedado)

**Decisión original:** se implementa validación del dígito verificador VIN (posición 9), con alcance condicionado: **dura** cuando el prefijo WMI (primeros 3 caracteres) corresponde a un fabricante norteamericano conocido; **suave** en el resto.

**Por qué se cayó:** dos razones, y la segunda es la importante.

1. **El flujo dominante no lo necesita.** En una concesionaria moderna el VIN llega por integración de fábrica, escaneo de código de barras o **copy-paste desde el DMS**. El PM Borne el caso de que el copy-paste hace que el error de tipeo sea raro.

2. **El dígito verificador detecta corrupción, no vehicles equivocados — y el error más probable no es corrupción.** Si el dealer copia la fila equivocada del DMS, pega un VIN **perfectamente válido**: el de otro auto, de otro cliente, del lote anterior. El dígito verificador **pasa**, porque el número está bien; lo que está mal es a qué auto corresponde.

El control que detectaría eso —verificar contra fabricante o NHTSA— es otra cosa y está muy fuera de Gap 1. **El dígito verificador no protege el error más probable; solo detecta `JH12AB` donde iba `JH1ZAB`, y eso ya lo cubre la exclusión de `I/O/Q` de D-132, gratis.**

### Decisión vigente (2026-10-02)

**D-145 se reduce a validación de formato, ya cubierta por D-132.** En Gap 1:

- 17 caracteres, alfanumérico, sin `I`, `O`, `Q` → **ya decidido en D-132**, sin trabajo nuevo
- **Sin allowlist de WMI.** No hace falta el catálogo.
- **Sin dígito verificador.**
- **Sin validación de norma.** Ningún VIN es rechazado por una regla de dígito verificador.

**Efecto sobre la UI:** D-147 pierde el escalón *"Verificado por dígito verificador"*. La tabla de presentación queda con un nivel menos.

**D-147 no se cae.** Sigue diciendo *"Declarado por Concesionaria X"*, que es honesto y era el punto. La señal de confianza que el producto necesita es la **atribución** (D-146), y esa funciona sin validar el VIN.

**Efecto sobre el diseño técnico:** la decisión D-04 del diseño —"validador en backend + espejo con tests idénticos"— existía por la complejidad del algoritmo del dígito verificador (tabla de transliteración, pesos, módulo). **Sin ese algoritmo, D-04 colapsa a una expresión regular**, que es trivial de duplicar. No se necesita paquete compartido ni tercer repo.

**Qué se elimina del alcance de Gap 1:** la allowlist de WMI, el algoritmo de dígito verificador, los tests de vectores publicados, la duplicación backend/frontend con suite compartida, y el riesgo de rechazar un vehículo real.

**Datos, no justificación:** el OCR existe y tiene tasa de error, pero es un flujo de despliegue lento, no del mostrador. No se usa para resucitar el control. Si aparece en métricas, se revisa con datos.

**Alternativa que se mantiene viva:** verificación del VIN contra fabricante o catálogo oficial (NHTSA vPIC). Es la que detectaría el error real. **Fuera de Gap 1** — es una capability de verificación, no una validación de formato, y pertenece a la discusión de `D-060 Trust`, hoy diferido.

## D-146 — `source` derivado por servidor y `recordedByMemberId` obligatorio *(completa D-141)*

**Decisión:**
1. `source` **se deriva del contexto activo en el servidor**. El cliente no lo elige.
2. `recordedByMemberId` **se escribe siempre** que la escritura venga de un contexto organizacional (dealership o workshop).

**Razón:** D-141 se justificó diciendo que extender el odómetro a la dealership *"contradice la distinción de confianza que el producto necesita sostener"* — pero **esa distinción estaba diferida por el propio PM** (`D-060 Trust / nivel de confianza: DIFERIDO`).

El resultado era una **contradicción producto↔producto**: se le daba a una contraparte con interés comercial en el precio el poder de escribir el campo de integridad crítico, sin ninguna capa de confianza.

Consecuencias concretas del estado actual, verificadas:
- `RecordMileageDto.source` es `@IsEnum(MileageSource)` → el cliente puede declarar `inspection` o `system` sin serlo.
- `recordedByMemberId` existe en el schema desde el diseño de consignación organizacional (`schema.prisma:1241`) y **el handler nunca lo escribe** (`record-mileage.handler.ts:46-51`).
- `vehicle-detail-flow.md:179` ya lo reconocía: *"`recordedByMemberId` preparado pero sin ruta con contexto de taller"*. La infraestructura preveía la atribución desde el diseño y nunca se conectó.

**`MileageSource` NO requiere cambios:** ya incluye `dealership` (`schema.prisma:85`).

## D-147 — La UI nunca renderiza la ausencia de registro como `0 km`

**Decisión:** la ausencia de registro y el cero son estados distintos y se muestran distintos:

| Estado | Presentación |
|---|---|
| Sin `VehicleMileage` | **"Sin kilometraje registrado"** — *"Nadie registró el odómetro de este vehículo todavía."* |
| `{ mileage: 0 }` de dealership | **"0 km"** + *"Declarado por Concesionaria X."* |
| `{ mileage: 85000 }` de tercero | **"85.000 km"** + *"Registrado por Taller Y."* |

**Tabla reducida el 2026-10-02** junto con D-145: el escalón *"Verificado por dígito verificador"* se elimina. **La atribución queda como única señal, y es suficiente** — era el punto de esta decisión desde el principio.

**Razón:** el producto **no sabe** que un auto tiene 0 km hasta que alguien lo registra. Afirmar 0 sin registro es **inventar un dato**, y esa es exactamente la clase de mentira que destruye la confianza que el producto promete.

**Encuadre de producto:** no existe "un odómetro confiable" — existe **una serie de lecturas con atribución**. Un número aislado no es confiable ni no confiable; el consumidor juzga mirando la serie y ve el patrón. El producto no necesita decidir: necesita darle los datos para decidir. Eso es coherente con "el vehículo es el centro" y es más fuerte que cualquier verificador.

## D-148 — El kilometraje inicial es obligatorio en el alta

**Decisión:** en el alta de vehículo por dealership, el kilometraje es **campo obligatorio**.

**Razón:** el odómetro es el primer dato de la historia, y la historia arranca en 0 km. Sin lectura inicial, el vehículo entra con su tramo más importante —el de fábrica y traslado— sin registrar. La obligatoriedad no es burocracia: es que **D-147 no es verificable sin un primer registro.**

**Consecuencia:** se elimina la necesidad de heurísticas de plausibilidad contra año de fabricación. Con lectura obligatoria en el ingreso y atribución por lectura (D-146), la plausibilidad no es necesaria en Gap 1. Si aparece más adelante, será **advertencia, no bloqueo** — bloquear rompe usados de bajo kilometraje e importados legítimos.

## D-149 — Matriz de roles: owner, admin y seller equivalentes en Gap 1

**Decisión:** los tres roles del sistema reciben los mismos permisos de Gap 1:

| Permiso | owner | admin | seller |
|---|---|---|---|
| `dealership.vehicle.create` | ✅ | ✅ | ✅ |
| `dealership.vehicle.edit` | ✅ | ✅ | ✅ |
| `dealership.mileage.record` | ✅ | ✅ | ✅ |

**Razón:** revisión del PM sobre la matriz original, que excluía a `seller`. El argumento operativo es decisivo: **el vendedor es quien está con el dueño nuevo en el mostrador.** Si aparece una corrección ahí, un 403 en ese momento rompe el journey de transferencia.

Además, con el VIN inmutable (D-143) laxes la definición de "editar": quedan patente, color, año, notas y kilometraje.

**Encuadre honesto:** si los tres roles tienen todo, la matriz **no discrimina**. Y está bien para Gap 1. El control real **no es el rol**: es la regla técnica de D-133 — la escritura muere con la transferencia. Un vendedor puede editar hoy un auto que mañana ya no le pertenece. **El rol no protege eso; la titularidad sí.** La diferenciación real para concesionarias grandes viene con roles custom, ya diferidos por `D-103` a post-MVP.

**Requisito que no se va solo:** los permisos nuevos deben entrar también en la lista de lectura de `assertDealershipVehicleRead` (`vehicle-access.service.ts:229-233`, hoy hardcodeada). Si no, un vendedor crea un vehículo y **no puede verlo**.

## D-150 — La monotonía del odómetro se mide contra el máximo histórico

**Decisión:** la validación de no-regresión compara contra **`max(mileage)`**, no contra el último registro por fecha. Verificación y escritura ocurren **en la misma transacción**.

**Razón:** el check actual (`record-mileage.handler.ts:28-32`) usa `orderBy: { recordedAt: 'desc' }, take: 1`. Con la secuencia `100 → 200 → 150`, el último por fecha es `150` y `175` se acepta, aunque el máximo histórico sea `200`. **El odómetro puede retroceder respecto del máximo.** La regla existe pero está mal formulada.

Sin `$transaction`, dos escrituras concurrentes leen el mismo valor y ambas pasan.

**Costo:** un `aggregate({ _max })` o un índice parcial en lugar de un `findFirst` ordenado. Trivial.

## D-151 — El preview del QR de venta es público *(habilita D-130)*

**Decisión:** `GET /vehicles/transfer/qr/:token` se expone como **público**, sin `JwtAuthGuard`, manteniendo el rate limit existente (`10 req/min`, `vehicles.controller.ts:214`).

**Razón:** sin esto, **D-130 no existe**. Verificado: `vehicles.controller.ts:102` aplica `@UseGuards(JwtAuthGuard, ContextGuard)` a **nivel de clase**, y no hay ningún `@Public()` en el controller. El comprador anónimo que escanea el QR en el mostrador recibe un 401 y la UI redirige a `/login` antes de consultar.

El propio código documenta que esto **no era la intención**: el comentario de `vehicles.controller.ts:209-210` dice *"no requiere ser owner (el receptor debe poder consultarlo antes de aceptar)"*. **La intención estaba escrita; el guard nunca se abrió.**

**Alcance de la exposición:** sin VIN, sin datos personales, sin `ownerships`. El token es un hex de 32 caracteres y ya está rate-limited.

**Alcance del cambio:** además del guard, hay que corregir el **comentario del controller**, que hoy describe un comportamiento que el código no tiene.

## D-152 — `next` se valida por allowlist, no por blacklist

**Decisión:** la validación del parámetro `next` — en login y en el deep link del registro — pasa a **allowlist de rutas internas**. Se descarta todo lo que no sea una ruta relativa conocida.

**Razón:** Security y Frontend detectaron independientemente que la blacklist actual es insuficiente. Los dos convergen en la misma conclusión y en el mismo riesgo: `next` **transporta el token del QR**, así que una redirección a un host externo filtra un token bearer hacia un atacante.

**Riesgo real y calibrado:** no es robo de sesión — las cookies son host-only HttpOnly en `vercel.app` y no viajan cross-site. Es **phishing post-autenticación**: el usuario se autentica legítimamente y es redirigido a una copia hostil del login.

**Alcance:** es una corrección de seguridad pequeña que no pertenece a la feature de 0km, pero está **en el camino crítico del QR** y no puede quedar para después.

## D-153 — D-131 se deriva del estado existente; no se persiste *(revisa D-131)*

**Decisión:** "venta pendiente de activación" **no es una entidad persistente**. Se deriva del estado que ya existe.

**Razón:** Frontend señaló que un estado persistente requiere tabla nueva, migración yDatabase. Pero el estado real ya está implícito: **si el QR expira sin consumirse, no hay transferencia y la titularidad sigue en la dealership.** Eso *es* el estado. La dealership lo ve y regenera el QR.

**Encuadre honesto:** lo que el sistema **no** sabe es si el comprador se registró y no terminó, o nunca se registró. Esa distinción no cambia quién es el dueño y no vale una migración en Gap 1.

Si en el futuro UX quiere tracking más rico, es follow-up.

## D-154 — 409 específico de VIN, con rate limit en el alta

**Decisión:** el `409` que distingue "ya existe un vehículo con esa patente" de "ya existe con ese VIN" **se mantiene**, por actionabilidad para el dealer legítimo. Se agrega rate limiting en `POST /vehicles`.

**Razón:** con el `409` específico, cualquier cuenta recién creada puede iterar VINs contra el alta y leer `409` vs `201` — un **oráculo de inventario**. El rate limit vuelve la enumeración impracticable sin degradar el mensaje.

**Parámetro propuesto:** `10 por hora` por identidad. Un dealer registra 5–20 vehículos por día; 10/hora no lo afecta.

**Pendiente para Tech Lead:** el límite exacto debe expresarse con el mecanismo de throttling ya presente en el proyecto (`@Throttle`), no con un contador propio.

## D-155 — Índice único parcial sobre el ownership primario activo

**Decisión:** un índice único parcial:

```sql
CREATE UNIQUE INDEX vehicle_ownerships_one_active_primary
  ON vehicle_ownerships (vehicle_id)
  WHERE ends_at IS NULL AND type <> 'co_owner';
```

más ordenamiento determinista en toda lectura de ownership activo.

> **CORREGIDO (2026-10-02).** El texto original decía `ended_at` — **columna que no existe**. La columna real es `ends_at`. Error del PM, detectado por Database. El diseño técnico siempre dijo bien. Si alguien hubiera implementado desde este texto, la migración fallaba.

> **CORREGIDO (2026-10-02).** El primer borrador de esta versión decía `AND type = 'owner'`. **Dejaba el hueco exacto sin cubrir:** el ownership de la concesionaria es `type = 'company'` (D-128), y el duplicado que Gap 1 va a crear es justamente de company. Error del PM.

**Razón:** la unicidad "un vehículo, un titular primario activo" hoy **no es una invariante de base de datos**. El índice actual (`vehicle_ownerships_dealership_id_ends_at_idx`) no es único, y `generate-consignment-qr.handler.ts:254` lee el ownership activo con `take: 1` **sin `orderBy`** → la fila elegida es arbitraria. La autorización existente ya es no determinista.

**Impacto:** esto **rompe la afirmación de "cero migraciones"** de D-142. Se acepta: la invariante es necesaria y ya existe un precedente de CHECK en la migración `20260918000002_add_organizational_owner`.

## D-155-bis — `co_owner` queda habilitado, no excluido

**Decisión:** el índice excluye `co_owner` del predicado. **No se cierra la co-titularidad.**

**Razón:** fue decisión del PM (2026-10-02) sobre la recomendación de Database. Dos personas con un auto a nombre de ambos es un caso real y no exótico. Cerrar `co_owner` —drop de índice con datos encima, más decidir qué pasa con un enum declarado— es una decisión mucho más grande que su apariencia.

**La alternativa:** un índice sobre `WHERE ends_at IS NULL AND type = 'owner'` era la opción que Database puso en la mesa. **Se descarta:** no cubre `company`, que es el tipo que Gap 1 va a crear.

**Estado de `co_owner`:** declarado en el enum, **0 usos en `src/`, 0 filas.** El índice no lo activa ni lo bloquea — simplemente lo deja vivo para cuando se implemente. Si nunca se implementa, su existencia es indiferente para este índice.

**Pendiente Database:** decidir si `co_owner` queda o se declara fuera de alcance en algún momento. **No bloquea la migración** — el índice no lo toca.

**Reporte de integridad (2026-10-02):**

| Veredicto | Resultado |
|---|---|
| Duplicados que bloquean la migración | **0** — GO |
| CHECK XOR y `company` | **`convalidated = true`** — garantía real de PostgreSQL |
| Huérfanos / intervalos solapados / `ends_at <= starts_at` | **0** |
| Filas que el índice rechazaría | **0** |

**Salvedad metodológica, es la que más importa:** 36 de las 39 filas son del seed, que **construye la invariante a propósito** (`prisma/seed.ts:2620` — *"24 activas (1 por vehículo, endsAt null = INVARIANTE)"*). **El reporte mide que el seed es consistente, no que el sistema lo sea.** Solo 3 filas las escribió el flujo real, en 2 transferencias completadas, y ambas cierran antes de abrir.

**Secuencia corregida:** el fix de `orderBy` **va ANTES de la migración**, no después. Si la migración corre primero, hay una ventana donde la DB ya rechaza el duplicado pero la lectura sigue arbitraria.

**Alcance real del fix de determinismo: 6 sitios en 4 archivos, no los 2 que dice el diseño técnico:**

| Archivo | Líneas |
|---|---|
| `generate-consignment-qr.handler.ts` | 172, 254 |
| `generate-transfer-qr.handler.ts` | 29 |
| `transfer-vehicle.handler.ts` | 56 |
| `revoke-transfer-qr.handler.ts` | 31, 103 |

**D-154 (rate limit) no aplica al reporte de duplicados, pero sí afecta a esto:** los 4 comandos son los que **escriben** ownerships. Es el mismo conjunto que tiene que respetar el orden close-then-open.

## D-155-ter — No existe "producción"; ambas bases son de prueba

**Decisión:** no hay base de producción real. La instancia de Render es un despliegue de **pruebas**. Se aplican los mismos reporte y migración a **ambas**: la de Render y la local de Docker.

**Razón:** confirmado por el PM (2026-10-02). El "go" del reporte de Database cubría **solo la local** (`postgres-followapp`, `followapp`, PostgreSQL 18.4). El alcance era acotado porque solo había `DATABASE_URL` de desarrollo.

**Consecuencia:** la advertencia sobre "prod no verificada" queda **sin efecto** — no hay prod por verificar. Pero **el reporte de Render sigue sin correr**: es una instancia distinta con posiblemente más filas escritas por la aplicación, no por el seed.

**Condición para migrar:** el reporte de duplicados debe dar **cero en ambas instancias**. Se migran juntas o con el mismo criterio.

**Nota sobre `CONCURRENTLY`:** el diseño técnico lo justifica citando documentación del `db migrate` de **Prisma 8**. Este proyecto corre **Prisma 6.19.3** con el pipeline clásico `prisma/migrations/*/migration.sql`. Ninguna de las 21 migraciones existentes usa `CONCURRENTLY` ni lleva `BEGIN`/`COMMIT` explícito — **no hay precedente.** Database recomienda `CREATE UNIQUE INDEX` pelado: 39 filas, 96 KB, microsegundos, sin el debate de transacciones. **Verificar contra la versión instalada antes de escribir la línea** — citar documentación de otra versión es exactamente lo que prohíbe `AGENTS.md`.

## D-156 — Auditoría mínima en cambios de identidad y de odómetro

**Decisión:** Gap 1 incluye un registro de auditoría para dos eventos: **corrección de VIN** (D-144) y **escritura de odómetro** (D-146).

**Razón:** **hoy no existe audit log en el sistema.** Sin él, D-143 y D-144 no son verificables a posteriori: no se puede responder *"¿quién cambió el VIN de X a Y y por qué?"*. Una regla de inmutabilidad sin evidencia de cumplimiento es una regla que no existe.

**Alcance acotado:** solo estos dos eventos. Un audit log general es follow-up.

**Pendiente para Tech Lead:** la forma concreta (tabla, o columnas de provenance en la entidad) es decisión técnica.

## D-157 — `GET /vehicles/:id` expone `mileages` en el response

**Decisión:** `VehicleResponseDto` incluye `mileages` (últimas 5, ordenadas por `recordedAt desc`, tal como ya las consulta el handler).

**Razón:** el handler **ya trae los datos** (`get-vehicle.handler.ts:55`) y el DTO **los descarta** (`vehicle-response.dto.ts:51-73`). Es una query pagada que se tira a la basura.

Esto **corrige el impacto declarado en D-141**, que afirmaba que el contrato ya exponía las lecturas y "no requería cambiar el contrato". **Era falso.**

Sin esto, **D-147 no es implementable**: la UI no puede distinguir "sin registro" de "0 km" si nunca recibe las lecturas.

## D-142 revisado — Alcance de cierre tras la revisión

Gap 1 **ya no es "cero migraciones" ni "~3 días"**.

**Bloqueantes de producto resueltos (antes de implementar):**

| # | Ítem | Origen |
|---|---|---|
| 1 | Alta en contexto DEALERSHIP + `OwnershipType.company` + km inicial obligatorio | Original + D-148 |
| 2 | Matriz de roles + seed + permisos nuevos en la lista de lectura | D-149 |
| 3 | `default: 403` en el switch de contexto — nunca caer en la rama PERSONAL | Security (fail-open) |
| 4 | Kilometraje en DTO **dealer-only**, no en el compartido | Security |
| 5 | **VIN inmutable** + flujo de corrección auditado | D-143, D-144 |
| 6 | Validación de dígito verificador condicional por WMI | D-145 |
| 7 | `source` derivado + `recordedByMemberId` | D-146 |
| 8 | Monotonía contra `max()` en transacción | D-150 |
| 9 | Índice único parcial de ownership activo (**requiere migración**) | D-155 |
| 10 | Rate limit en `POST /vehicles` | D-154 |
| 11 | **`GET :id` expone `mileages`** | D-157 |
| 12 | **Preview del QR público** | D-151 |
| 13 | `next` por allowlist | D-152 |
| 14 | Auditoría mínima VIN + odómetro | D-156 |

**Correcciones honestas al registro:**
- D-142 decía "cero migraciones" → **incorrecto**, D-155 requiere una.
- D-141 decía "no requiere cambiar el contrato" → **incorrecto**, D-157 dice lo contrario.
- D-133 autorizaba editar el VIN → **incorrecto**, revertido por D-143.

**Estimación:** Gap 1 pasa de ~3 a **~6–7 días**. Los tres ítems que más la mueven son la migración con posible limpieza de datos (D-155), la auditoría mínima (D-156) y el preview público (D-151).

## Veredicto de Security, aceptado

Security conditioned its approval on a PM ruling: *"If the PM decides the odometer is self-declared without any trust distinction and the VIN is editable, the feature can ship — but then the README should say the mileage is seller-declared, because today the UI communicates the opposite."*

**Ese escenario no es aceptable.** D-143, D-146, D-147 y D-157 existen para que la UI comunique exactamente lo que el producto es.

## Estado

- **ACEPTADAS (2026-10-02):** D-143..D-157, más la revisión de D-131, D-133, D-141 y D-142.
- **Correcciones registradas:** D-133 (VIN), D-131 (derivado, no persistido), D-141 (capa de confianza), D-142 (alcance y migraciones).
- **Sin implementar.** Nada de esta sección tiene código.
- **Verificado contra código,** no contra reportes de subagentes.

## Pendientes que esta revisión abre

- **Producto:** el nombre de la señal de atribución en la UI. "Declarado por" es provisional.
- **Producto/Comunicación:** el marketing actual llama al producto **"confiable"** como si la verificación estuviera resuelta. Con D-147 la UI será honesta; el mensaje de marca tiene que alinearse.
- **Arquitectura:** forma del registro de auditoría de D-156.
- **Database:** confirmar si datos actuales violarían el índice parcial de D-155.
- **Security:** revalidar D-151 (preview público) y D-152 (`next`) — ambos exponen superficie y se agregaron después de la revisión.
- **Frontend:** la distinción "sin registro" vs "0 km" de D-147 tiene que llegar hasta el panel de exhibición, no solo al detalle.
- **Fuera de Gap 1:** soft-delete de vehículos. `delete-vehicle.handler.ts:12` menciona ownerships en el comentario, pero **no está verificado** si realmente los chequea; con la FK `RESTRICT` un 0km con ownership podría devolver 500. Contradicción entre comentario y reporte — a verificar antes de tocar.

# 40. Diseño técnico de Gap 1 (2026-10-02): cerrado, sin implementar

> Documento: `docs/gap-1-0km-dealer-registration-design.md` (754 líneas). **Ningún archivo de `src/` cambió, ni `schema.prisma`, ni migraciones.**

## Corrección: D-146 es imposible con el schema actual

En la sección 39 afirmé que `recordedByMemberId → WorkshopMember` confirmaba que *"el camino de atribución ya existe: falta cablearlo"*. **Era falso, y el error es del PM.**

`WorkshopMember` (`schema.prisma:532`) y `DealershipMember` (`schema.prisma:752`) son **dos modelos distintos** en dos tablas distintas. El contexto DEALERSHIP entrega un `DealershipMember.id`, que **no puede escribirse** en un campo que referencia `WorkshopMember`. D-146 no es "cablear un campo huérfano": **requiere cambiar el schema.**

**Peor: el schema induce al error.** El comentario de `DealershipMember` (líneas 779-780) dice:

> *"QRs de consignación consumidos por este miembro en representación de la concesionaria (patrón `recordedByMemberId` de VehicleMileage)"*

El schema **señala seguir un patrón que está cableado al modelo equivocado**. Quien implemente siguiendo el comentario que él mismo indica va a producir una FK inválida.

**D-146 queda upgraded:** pasa de "escribir un campo que existe" a **cambio de schema con migración**.

## El precedente correcto ya existe

`VehicleTransferQr` resuelve exactamente el mismo problema y **sí está bien cableado**: `createdByUserId` (persona) + `createdByDealershipId` (contexto) + `consumedByMemberId` → **`DealershipMember`**.

**Decisión D-01:** replicar ese patrón en `VehicleMileage` en lugar de inventar una FK polimórfica sin integridad referencial. El modelo a seguir ya está verificado en producción por la maquinaria de QR.

## El frontend ya está escrito para D-147 — y roto en silencio

El detalle de vehículo **ya lee `vehicle.mileages`** y **ya distingue "sin registros" de "0 km"**. Pero el backend nunca manda el campo (D-157). Netamente, la tarjeta muestra **siempre** *"Todavía no hay registros de kilometraje."*

**Consecuencia:** D-157 no es una funcionalidad nueva — es **habilitar código que ya existe y nunca funcionó.** Eso de-risca D-147 backend y confirma que el razonamiento de la sección 39 era correcto.

## Decisiones técnicas cerradas (12)

| | Decisión | Alternativa descartada |
|---|---|---|
| D-01 | Réplica del patrón `VehicleTransferQr` para atribución | FK polimórfica sin integridad referencial |
| D-02 | Auditoría append-only **en la misma transacción** | Listener `@OnEvent` — EventEmitter2 es in-process y no durable |
| D-03 | `vin` sale de `PATCH`; corrección por comando dedicado | Permiso condicional dentro de `PATCH` |
| D-04 | Validador VIN en backend + espejo con **tests idénticos** | Paquete npm compartido — exige un tercer repo y su pipeline |
| D-05 | `source` derivado del contexto | Ignorar el `source` del cliente |
| D-06 | Lock de fila `SELECT ... FOR UPDATE` sobre `vehicles` | Serializable + retry P-2034 |
| D-07 | **Sin campo "0km": es derivable** | `isZeroKm` — inventaría un concepto |
| D-08 | Índice parcial único + remediación **previa** | Corregir duplicados dentro de la migración |
| D-09 | Controller público separado | Metadata `@Public()` global |
| D-10 | Throttler set nombrado con `getTracker` | Contador propio en BD |
| D-11 | `mileages` + `mileageCount` + `recordedBy` normalizado | Exponer FKs crudas |
| D-12 | `capabilities` en `GET /:id` | Derivar permisos en la UI |

**D-07 es una decisión de producto disfrazada de técnica y me parece la correcta:** un vehículo es 0 km si su máximo de kilometraje registrado es 0. Un campo `isZeroKm` almacenado puede desincronizarse del odómetro y volver a mentir por la puerta de atrás. Se deriva, no se guarda.

**D-02 confirma una restricción que la sección 39 ya establecía:** EventEmitter2 no es durable. Si la auditoría fuera un listener, un reinicio perdería el registro. Va en la misma transacción.

## Tres breaking changes — requieren release coordinado

| # | Cambio | Impacto |
|---|---|---|
| 1 | `vin` sale de `PATCH /vehicles/:id` | El frontend que hoy lo mande **rompe** |
| 2 | `source` sale de `POST /:id/mileage` | El frontend que hoy lo mande **rompe** |
| 3 | `initialMileage` obligatorio en el alta de dealership | El frontend que no lo mande **rompe** |

**Consecuencia de producto:** backend y frontend **no pueden desplegarse independientemente** en esta feature. Es un release coordinado. Los tres cambios son deliberados —salen de D-143, D-146 y D-148— pero el costo de coordinación es real y hay que asumirlo.

## Décisión de producto abierta: ~~¿allowlist de WMI?~~ → CERRADA (2026-10-02)

> **RESUELTA: D-145 se reduce a formato.** El PM descartó la validación de dígito verificador. Ver D-145.

El diseño proponía por defecto **validar estructura + dígito verificador sin allowlist de WMI**, para no bloquear la implementación.

**Ese default era incorrecto y por dos razones**, ambas discutidas con el PM:

1. Sin la allowlist no hay forma de saber qué norma aplica, y aplicarla a la equivocada **rechaza un vehículo real**.
2. Más profundo: **el dígito verificador no detecta el error más probable.** Un VIN equivocado pero perfectamente válido — la fila equivocada del DMS — **pasa la validación.**

**Impacto en el diseño técnico:** la decisión **D-04** del documento —"validador en backend + espejo con tests idénticos"— existía por la complejidad del algoritmo (tabla de transliteración, pesos, módulo). **Sin ese algoritmo, D-04 colapsa a una expresión regular.** Se elimina la necesidad de paquete compartido y de suite de tests replicada.

**Lo que Gap 1 valida del VIN:** únicamente lo que D-132 ya decidió — normalización a uppercase sin espacios ni guiones, rechazo de `I`/`O`/`Q`, y unicidad ya existente en el schema.

**Lo que Gap 1 no hace:** ninguna regla de dígito verificador, ninguna allowlist de WMI, ningún rechazo de VIN por norma. **Ningún vehículo es bloqueado por una regla de verificación.**

**Revisitarla cuando:** aparezca un flujo de carga masiva, o el DMS demonstrablemente no sea fuente confiable, o `D-060 Trust` sereative. Con datos, no por anticipación.

## Riesgos que requieren atención

- **R-01 (Alta):** el índice único de ownership **falla si hay duplicados existentes**. La migración queda **bloqueada** hasta que un reporte dé cero. **No se corrigen automáticamente** — es el mismo criterio que D-138 fijó para los duplicados de email.
- **R-04 (Media):** si `ThrottlerGuard` corre antes de `JwtAuthGuard`, el límite por identidad **cae silenciosamente a IP**. El diseño exige orden explícito + test. Si se invierte, el rate limit protege contra bots, no contra cuentas.
- **R-10:** el soft-delete de un 0 km con ownership y kilometraje queda como **no verificado**. Solo consta la lectura del código, sin afirmar resultado.

## Revisiones requeridas antes de implementar

- **Database** — migración A (índice parcial) y R-01.
- **Security** — D-01, D-09, D-10, D-12. Y revalidar D-151 y D-152, que se agregaron **después** de la revisión original.
- **QA** — R-01, R-10.
- **Frontend** — los tres breaking changes y la undistinción "sin registro" vs "0 km" ya implementada.

## Conflicto detectado

**D-043** tiene un test que limpia `vin` con `null`. Ese test debe reorientarse bajo D-143. Señalado, no tocado.

## Estado

- Diseño técnico: **cerrado**, con una revisión de D-04 requerida (ver abajo).
- Decisión de producto abierta: **ninguna**. La única —la allowlist de WMI— se cerró reduciendo D-145.
- Código: **cero**. Ninguna migración aplicada.
- Estimación revisada: Gap 1 **~6–7 días**, con D-146 upgraded a migración y release coordinado.

## Revisión pendiente al documento de diseño

`docs/gap-1-0km-dealer-registration-design.md` fue escrito contra D-145 original. **Un punto queda desactualizado:**

- **D-04** (validador VIN en backend + espejo con tests idénticos): sin el algoritmo de dígito verificador, esto **colapsa a una expresión regular.** No se necesita paquete compartido ni suite replicada. Revisar si el documento propone un paquete o una estructura de archivos que ya no hacen falta.

El resto del documento no depende de D-145 y sigue vigente.

---

# 41. Registro (2026-10-09): Decisión de arquitectura pendiente — filtrado de soft-delete (D-TL-21)

## D-TL-21 — Política de filtrado de soft-delete (`deletedAt`)

**Estado:** `PENDING`
**Tipo:** Architecture / Security / Data
**Prioridad:** P1

> **DECISIÓN DE ARQUITECTURA PENDIENTE.** Los agentes **NO** deben implementarla silenciosamente (§2 y §8.2; AGENTS.md §4). Requiere aprobación del Tech Lead y definición del PM en los puntos funcionales marcados abajo.

### Problema

El esquema usa soft-delete (`deletedAt DateTime?`) en entidades clave (`Vehicle`, `schema.prisma:700`; `Dealership`, `schema.prisma:370`; también `User` `:25` y `Workshop` `:205`), pero no existe una política de filtrado consistente: cada query decide de forma ad-hoc si excluye o no los registros retirados. Resultado: comportamiento divergente entre endpoints para la misma entidad y riesgo de exponer u operar datos que el producto considera retirados.

### Contexto

#### Qué sabemos (evidencia verificada)

- No hay middleware ni extensión global de Prisma: `src/common/database/prisma.service.ts` extiende `PrismaClient` sin `$use` ni `$extends`.
- **SÍ filtran `deletedAt: null`:** `src/modules/dashboard/queries/super-admin-stats.handler.ts:23-31`; los `wizard-validation.handler.ts` de `users`, `workshops` y `dealerships`.
- **NO filtran `deletedAt`:** `src/modules/vehicles/queries/list-vehicles/list-vehicles.handler.ts:52-79` y `src/modules/dealerships/queries/get-dealership-vehicles/get-dealership-vehicles.handler.ts:24-46`.
- ADR-005 T3 (`docs/ADR/ADR-005--Vehicle Care Lifecycle.md:842-897`) fijó el principio —retiro con `deletedAt` y FKs `RESTRICT` para historia— pero **no** la regla de lectura.

#### Qué no sabemos

- Qué endpoints DEBEN mostrar retirados (auditoría/histórico/timeline, reintento de alta, validación de unicidad).
- Si el retiro de `Vehicle` es reversible y cuál es la semántica de respuesta (`404` vs `410` vs listar con marca).
- Si aplica a `Dealership` / `Workshop` / `User` con la misma regla o **por entidad**.
- Si se requiere un escape hatch explícito (`includeDeleted`) auditable.

### Opciones

#### Opción 1 — Filtros explícitos consistentes por query/repository

- **Ventajas:** cero infraestructura, simple, control por caso, testeable.
- **Desventajas:** fácil de olvidar, repetitivo.
- **Riesgos:** IDOR/exposición si se omite; inconsistencia list/detail/history/patch.

#### Opción 2 — Extensión global de Prisma Client / middleware soft-delete

Inyectar `deletedAt: null` vía `$extends`, con opt-out.

- **Ventajas:** enforcement central.
- **Desventajas:** nuevo patrón (AGENTS.md §6 exige decisión explícita); complica `findUnique`/`update`/`include`; rompe queries que necesitan ver borrados (p.ej. `wizard-validation`); cambio transversal silencioso.

#### Opción 3 — Reglas en DB (vistas / índices parciales / RLS)

- **Ventajas:** invariante fuerte en el motor (precedente D-079).
- **Desventajas:** Prisma no modela vistas fácilmente; RLS requiere sesión por request; migración compleja; bypass explícito para historia.

#### Opción 4 — Híbrido

Helper/repositorio de lectura con filtro por defecto + `includeDeleted` explícito y auditoría de call sites.

### Recomendación preliminar (sujeta a aprobación)

- Adoptar la **Opción 1** como regla obligatoria para listado/detalle de `Vehicle` (y luego evaluar `Dealership` / `Workshop` / `User` **por entidad**).
- **NO** introducir extensión global en el MVP (AGENTS.md §6).
- Reservar la **Opción 3** para performance/enforcement si aparece una necesidad real.
- Excepciones explícitas y documentadas: auditoría/histórico/timeline y `wizard-validation`.

### Impacto

Handlers de lectura de `Vehicle` (`list-vehicles`, `get-dealership-vehicles`, `get-vehicle`, búsqueda, history); contratos API (un retirado podría desaparecer del listado); tests de regresión; definición de producto.

### Información necesaria para decidir

- **Producto** (**DECISIÓN DE PRODUCTO PENDIENTE**): visibilidad de retirados, reactivación, `404`/`410`.
- **Alcance:** solo `Vehicle` o más entidades.
- **Lista cerrada** de "casos que ven borrados".
- Suficiencia de índices sobre `deletedAt`.
- Aprobación del Tech Lead sobre **no** introducir extensión global.

### Referencias cruzadas (sin duplicar)

- Deuda `findById` no filtra `deletedAt`: §18, ítem 2 (línea 2135).
- Follow-up sistémico de soft-delete filtering: §19, ítem 1 (línea 2184) y §20, ítem 2 (línea 2248), ambos apuntando a §18 ítem 2.
- `DELETE /vehicles/:id` → 500 con history: §35 §2, ítem 1 (línea 3832), que remite a ADR-005.
- R-10, soft-delete de 0 km: §39 (línea 4720) y §40 (línea 4806).
- Principio de lifecycle por entidad, sin soft-delete universal: ADR-005 T3 (`docs/ADR/ADR-005--Vehicle Care Lifecycle.md:842-897`).

---

# 42. Registro (2026-10-31 / 2026-11-01): Check-in unificado del taller y conexión con reclamos (D-158..D-186)

Consolida las decisiones de producto del spec `docs/specs/workshop-checkin-flow.md` (check-in unificado del taller: alta de vehículo desde WORKSHOP + `CareEpisode` con cierre) y las del módulo de reclamos (`docs/designs/vehicle-claim-technical-design.md`) que el fundador cerró el **2026-10-31** (Decisions A/B/C/D) y el **2026-11-01** (lote OA-03/04/05/09/10/11 más F-1/F-2/F-4/F-5/F-6/F-12/S-1/S-2 del módulo de reclamos). Las enmiendas "Amendment 1" de **D-035** y **D-038** citan **D-159/D-160 de esta sección**.

Convención de estados: `ACCEPTED` = confirmada por el fundador; `PROPOSED` = propuesta de producto en el spec, a validar en el diseño técnico; `PENDING` = decisión abierta (ver la tabla final de esta sección).

## D-158 — Ingreso unificado en un solo acto (sin permiso nuevo)

**Fecha:** 2026-10-31 · **Estado:** PROPOSED · **Tipo:** Product / API

**Contexto:** `GET /care-episodes/lookup` devuelve 404 si la placa no existe y `POST /care-episodes` exige `vehicleId`: un vehículo que llega por primera vez no tenía dónde registrarse desde el taller.

**Decisión:** un solo endpoint (`POST /api/care-episodes/check-in`) resuelve la placa — existe → reutiliza con confirmación; no existe → crea `Vehicle` + `CareEpisode(open)` + contacto **en una transacción**. **No** se crea permiso `workshop.vehicle.create`: rige el `care-episode.create` existente (el alta del vehículo es efecto del mismo acto).

**Consecuencias:** dos formularios separados quedan descartados; la rama "crear" solo se activa con 404 **confirmado** del lookup; placa repetida en el check-in → reutilizar, nunca 409; P2002 por carrera (RF-15) → reintenta como reutilización.

## D-159 — Enmienda: el taller registra vehículos desde el día 1 *(enmienda de D-035 y de F-020 §5)*

**Fecha:** 2026-10-31 (Decisión D del fundador) · **Estado:** ACCEPTED · **Tipo:** Product / Domain

**Contexto:** D-035 prohibía el alta de vehículos fuera de contexto PERSONAL, y la spec F-020 §5 decía "el taller NO lo registra en esta iteración". El GTM del MVP es "el taller primero".

**Decisión:** el taller registra vehículos desde el día 1, **como efecto del check-in unificado** (D-158), y **sin crear titularidad** — el vehículo queda sin `VehicleOwnership` hasta el reclamo/transferencia (D-171; consistente con D-155). Enmienda aplicada inline en **D-035 (Amendment 1)** y en la spec `docs/specs/care-episode-create-flow.md` F-020 §5 (actualización de texto = Fase G).

**Consecuencias:** la alta PERSONAL (F-010, `POST /api/vehicles`) **no cambia** (sigue con 409 por placa duplicada); D-004/D-021 no cierran su PENDING — la rama WORKSHOP se habilita acotadamente a este journey.

## D-160 — Enmienda: texto libre de marca/modelo desde el taller *(enmienda de D-038)*

**Fecha:** 2026-10-31 (Decisión D del fundador) · **Estado:** ACCEPTED · **Tipo:** Product / Data

**Contexto:** D-038 prohibía texto libre de marca/modelo/versión; en el mostrador la marca/modelo real muchas veces no está en el catálogo.

**Decisión:** selects de marca/modelo con opciones finales **"Otra marca" / "Otro modelo"** que habilitan texto libre (obligatorio si se elige), persistido en columnas nuevas `Vehicle.brandName`/`modelName` (nullable) — **solo en el alta desde taller**. Precedencia de lectura: `versionId` (catálogo) → `brandName`/`modelName` (texto libre) → `null`. Enmienda aplicada inline en **D-038 (Amendment 1)**.

**Consecuencias:** el alta PERSONAL (F-010) queda como está (unificación = OA-06, abierta); el diseño de reclamos §1.2/§3.2 **ya fue corregido** el 2026-11-01 (cita D-038 como enmendada — choque cerrado al final de esta sección).

## D-161 — Contacto del propietario en tabla nueva `vehicle_owner_contacts`

**Fecha:** 2026-10-31 · **Estado:** PROPOSED · **Tipo:** Product / Data

**Contexto:** el celular del propietario (canal del link de reclamo) no tiene dónde guardarse sin crear `User` (exige email unique) ni `VehicleOwnership` (implicaría titularidad y ocuparía el slot único de D-155).

**Decisión:** tabla nueva `vehicle_owner_contacts` (un registro **activo** por vehículo, patrón de índice único parcial de D-155), con `status: available | unavailable` y auditoría quién/cuándo. **Por qué no columnas en `Vehicle`:** preserva historial de correcciones y deja crecer a otros canales.

**Consecuencias:** el módulo de reclamos lee el registro activo como fuente del contacto; sin `User`, sin sesión, sin credenciales. *Enmendada en detalle por D-173 (celular opcional + E.164).*

## D-162 — "Sin canal de reclamo" nunca bloquea el mostrador

**Fecha:** 2026-10-31 · **Estado:** PROPOSED · **Tipo:** Product

**Decisión:** si el taller no puede registrar un celular (excepción explícita "No disponible", y desde D-173 también si simplemente no lo informa), el vehículo queda con `status=unavailable` = **sin canal de reclamo**: el check-in y el cierre **proceden igual**; el link de reclamo se entrega **solo QR en mostrador**.

**Consecuencias:** el cierre jamás depende del contacto; el fallback QR es obligatorio en el panel del taller (F-7 del diseño de reclamos).

## D-163 — Odómetro obligatorio (ingreso y egreso) con excepción "no legible"

**Fecha:** 2026-10-31 · **Estado:** PROPOSED · **Tipo:** Product / Data

**Decisión:** `mileageIn` (check-in) y `mileageOut` (cierre) son obligatorios, enteros ≥ 0. Única excepción: flag `*Unreadable` + motivo (≥3 caracteres) + **foto del tablero** obligatoria (`phase=before` en ingreso, `phase=after` en egreso), XOR en handler.

**Consecuencias:** enmienda C-3 sobre F-020 (DTO hoy lo tiene opcional); el modelo sigue nullable para episodios legacy y para el alta del propietario.

## D-164 — Odómetro regresivo: contra el MÁXIMO HISTÓRICO + excepción "tablero reemplazado"

**Fecha:** 2026-10-31 (Decisión A del fundador) · **Estado:** ACCEPTED · **Tipo:** Product / Data

**Contexto:** OA-02 preguntaba si comparar contra el último registro por fecha o contra el máximo histórico (D-150 ya comparaba contra el máximo).

**Decisión:** la validación de no-regresión compara contra el **máximo histórico** del vehículo. Si la lectura es menor → backend responde código de aviso + referencia; la UI muestra **modal de confirmación** y reenvía con confirmación explícita. **Nunca bloquea.** Opción del mismo modal: **"tablero reemplazado"** — la lectura persiste marcada como excepción y **reinicia la base de comparación** a partir de ese punto; la marca es **auditable** (quién/cuándo, patrón D-156).

**Consecuencias:** coherencia con D-150 confirmada. **NOTA DE CONSISTENCIA (2026-10-31):** el reinicio de la base aplica a **ambas rutas** de escritura de km — `POST /vehicles/:id/mileage` (D-150) y el check-in/cierre de este spec —; deben usar la misma base de comparación (§13-9 del spec, diseño técnico pendiente).

## D-165 — Catálogo global de tipos de atención `ServiceType` (relación con especialidad M:N)

**Fecha:** 2026-10-31 · **Estado:** ACCEPTED en lo esencial (M:N + semilla confirmados 2026-11-01 vía D-174) · **Tipo:** Product / Data

**Decisión:** catálogo **global** `ServiceType` (jamás enum por taller) filtrado por las especialidades del taller del contexto; relación episodio↔tipo **M:N** (`CareEpisodeServiceType`), **máximo 3** por episodio, más opción **"Otro"** con texto libre obligatorio (XOR `serviceTypeId`/`customLabel`). La relación tipo↔especialidad es **M:N** (`ServiceTypeSpecialty`) y la semilla es de **14 tipos aprobados** para las 3 especialidades del piloto — ver D-174/D-192.

**Consecuencias:** seed en `prisma/seed.ts`; sin especialidades cargadas → catálogo completo + aviso de onboarding (no bloquea el ingreso).

## D-166 — Tipos de atención: obligatorios AL CIERRE, opcionales al ingreso

**Fecha:** 2026-10-31 (Decisión B del fundador) · **Estado:** ACCEPTED · **Tipo:** Product

**Contexto:** OA-01 preguntaba cuándo exigir el tipo.

**Decisión:** al **cierre ≥1** (si no → 400 "Agregá al menos un tipo de atención" con el selector); al **ingreso puede nacer sin tipo** (el ingreso puede venir de un diagnóstico).

**Consecuencias:** el valor (historial confiable) vive donde aporta: el cierre; episodios legacy se muestran sin chip y no bloquean lectura.

## D-167 — Cierre `open → delivered` con `closedAt` + evento `care-episode.closed`

**Fecha:** 2026-10-31 · **Estado:** PROPOSED (específico) / ACCEPTED (genérico) · **Tipo:** Product / API / Events

**Decisión:** comando de cierre `POST /api/care-episodes/:id/close`: solo desde `open` (si ya está cerrado → 409), exige odómetro de egreso + ≥1 tipo; transacción primero (`open → delivered`, `closedAt = now`) y **eventos después**. El evento se llama **`care-episode.closed`** (no `care-episode.delivered`) con payload `{ careEpisodeId, vehicleId, workshopId }`. El fallo del consumidor de reclamo **no** revierte ni retrasa el cierre (best-effort + reintento desde el módulo).

**Consecuencias:** `CareEpisodeStatus` no cambia; sin reapertura en MVP (D-176); refinada por D-172 (solo el primer cierre genera enlace).

## D-168 — Lectura multi-taller en proyección resumida

**Fecha:** 2026-10-31 · **Estado:** ACCEPTED (detalle de visibilidad enmendado por D-175) · **Tipo:** Product / Security

**Decisión:** cada taller escribe solo en **sus** episodios; un taller con ≥1 atención sobre el vehículo **lee** el historial y el detalle de episodios de otros talleres en **proyección resumida** (resumen + adjuntos, solo lectura). Lo que se oculta: **`internalNotes`** y la PII del propietario (email/nombre/teléfono). Sin relación previa sobre el vehículo → 404/403 controlado (no revelar existencia).

**Consecuencias:** requiere B-2 (pata `care_episodes` en el UNION de `assertWorkshopVehicleAccess`) y B-7 (proyección "resumida" en `GET /care-episodes/:id`); select explícito, patrón Security Review #13. *El alcance exacto de lo visible fue confirmado el 2026-11-01 en D-175.*

## D-169 — El onboarding del taller pasa a pedir especialidad

**Fecha:** 2026-10-31 · **Estado:** PENDING (ver OA-07) · **Tipo:** Product

**Decisión (propuesta):** `WizardClaimDto` pasa a exigir `specialtyIds: string[]` (mín. 1), persistido `WorkshopSpecialty` en la misma transacción del claim. **Queda abierta (OA-07)** el tratamiento de talleres ya activos sin especialidad — recomendación por defecto: exigirla solo en el wizard nuevo; para los existentes, fallback de catálogo completo + banner "Completá tu perfil".

## D-170 — Fotos opcionales, con recomendación de 1 en `before`

**Fecha:** 2026-10-31 · **Estado:** ACCEPTED (confirmada 2026-11-01 vía D-177) · **Tipo:** Product

**Decisión:** las fotos de ingreso/egreso son **opcionales** (no frenan el mostrador); la UI **recomienda 1 en `before`** (copy de ayuda + contador, sin bloqueo). Única foto obligatoria: la del odómetro ilegible (D-163).

## D-171 — El alta desde taller NO crea titularidad

**Fecha:** 2026-10-31 · **Estado:** PROPOSED · **Tipo:** Product / Domain

**Decisión:** el vehículo registrado en el check-in queda **sin `VehicleOwnership`**: "el vehículo sin titular no es propiedad del taller". El titular lo define el módulo de reclamo (o una transferencia posterior).

**Consecuencias:** consistente con D-155 (el índice único parcial reserva el slot del titular activo) y con la enmienda D-159; sin `User` ni credenciales con el celular.

## D-172 — El link de reclamo se genera SOLO en el primer cierre del vehículo

**Fecha:** 2026-10-31 (Decisión C del fundador) · **Estado:** ACCEPTED · **Tipo:** Product / Integración

**Contexto:** el diseño de reclamos prevé "un invite activo por vehículo" (índice único parcial); el cierre puede repetirse en el tiempo.

**Decisión:** el consumidor del módulo de reclamos genera el invite **solo en el primer cierre efectivo** del vehículo — si hay invite **vigente** o el vehículo ya fue **reclamado**, se **omite** (sin error). Payload mínimo consumido: `{ vehicleId, careEpisodeId, workshopId }`. "Sin canal de reclamo" (D-162) → invite igual, entrega **solo QR**; nunca bloquea el cierre.

**Consecuencias:** el módulo no implementa "cierre inexistente" como premisa (la fase C de este spec lo implementa, B-4); el evento que consume es `care-episode.closed` (D-167).

---

## Lote 2026-11-01 — decisiones del fundador sobre el spec de check-in (OA-03/04/05/09/10/11)

## D-173 — Celular OPCIONAL en el alta + dos inputs + E.164 canónico *(enmienda de D-161/D-162; cierra OA-03 y F-7 parcial)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Data / UI

**Contexto:** OA-03 preguntaba el formato del celular; el fundador fue más allá: en ~90% de los casos el taller ya tiene el contacto del propietario, exigirlo no aporta y frena el mostrador.

**Decisión:** el celular pasa a ser **opcional en el alta** (si no se informa → `status=unavailable`, sin canal de reclamo, D-162). UI: **dos inputs separados** — código de área + número — validados **en par, sin longitud fija** (ej. `336 4687486`, `11 22681000`). **País fijo en configuración:** `DEFAULT_PHONE_COUNTRY_CODE` (default `+54`); **sin selector de país en MVP**. Persistencia: **E.164 canónico en columna única** `phoneE164` (fuente de verdad; el `wa.me` se arma **solo** desde el E.164, nunca desde el formato local) + dos campos de display `phoneAreaCode` / `phoneNationalNumber`.

**Consecuencias:** `phoneE164` se construye servidor-side (`+<país><área><número>`); el módulo de reclamos debe leer `phoneE164` del registro activo de `vehicle_owner_contacts`; RF-4/RF-6/§7.3.3 del spec actualizados. *F-7 del diseño de reclamos (alcance del override `ownerPhone`) sigue abierto.*

## D-174 — `ServiceType↔Specialty` es M:N; semilla de 14 tipos aprobados *(revierte la 1:N propuesta; cierra OA-04)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Data

**Contexto:** el borrador del spec modelaba `ServiceType.specialtyId` 1:N y descartaba M:N "para MVP". El fundador eligió **M:N + semilla chica**.

**Decisión:** tabla intermedia **`ServiceTypeSpecialty`** (unicidad par tipo/especialidad). Un tipo puede pertenecer a varias especialidades (ej. "Diagnóstico por escáner" en mecánica y electricidad; "Batería"; "Alineación y balanceo"). Semilla: **14 tipos aprobados por el fundador el 2026-11-01** para las 3 especialidades del piloto (**mecánica general, chapa y pintura, electricidad**; lista en D-192). **Regla de mantenimiento:** si la opción "Otro" supera ~10% del uso del catálogo, falta un tipo — se da de alta por admin (**sin deploy**).

**Consecuencias:** filas extra en la migración §7.3 (5 objetos nuevos: `VehicleOwnerContact` + enum, `ServiceType`, `ServiceTypeSpecialty`, `CareEpisodeServiceType`); el catálogo que ve el taller = **unión** de sus especialidades.

## D-175 — Visibilidad multi-taller = "todo salvo `internalNotes`" *(enmienda de D-168; cierra OA-09)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Security

**Decisión:** la proyección resumida para el taller con relación **incluye `customerComplaint`** (motivo de ingreso) **y `customerNotes`** (notas del cliente). Lo **único** oculto: **`internalNotes`** y la PII del propietario (email/nombre/teléfono).

**Razón:** la información del vehículo es del vehículo; el taller B que ya trabajó el vehículo necesita el motivo y las notas del cliente para continuar el diagnóstico. Enmienda explícita del "sin `internalNotes`" original de D-168.

**Consecuencias:** RF-10/CV-9/AC-25/AC-35 del spec actualizados; el `select` explícito de la proyección ahora **sí** incluye esas dos columnas — revisar que el timeline del propietario (D-072/D-F023-2) no se confunda con esta proyección (son superficies distintas).

## D-176 — Sin reapertura de atención cerrada en el MVP *(cierra OA-10)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Lifecycle

**Decisión:** una atención cerrada (`delivered`) **no se reabre** en el MVP; no existe comando de reapertura. La corrección de errores de cierre es por registro nuevo / edición futura (candidate 2-5, D-075).

**Consecuencias:** si en el futuro se pide reapertura, debe resolver la interacción con el link de reclamo generado (invalidar/regenerar) — por eso queda fuera del MVP.

## D-177 — Foto `before` recomendada, no bloqueante *(confirma OA-05)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product

**Decisión:** confirmado lo que el cuerpo del spec ya decía: la foto `before` es **recomendada** (contador "0/1 fotos" en la UI), **nunca bloquea** el check-in ni el cierre; obligatoria **solo** en la excepción de odómetro ilegible (D-163).

## D-178 — Testing: solo 3 tests críticos (+ suites existentes en verde) *(cierra OA-11)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Process / QA

**Contexto:** F-023 registró "sin testing" para su iteración; OA-11 preguntaba si aplica a este flujo, que toca transiciones críticas.

**Decisión:** el testing amplio se pospone, **con 3 excepciones críticas**: (1) **transiciones de estado** — guard `updateMany` de episodio e invite (un estado mal salido = vehículo reclamado dos veces); (2) **atomicidad del check-in** — `Vehicle` + `CareEpisode` en la misma transacción (fallo = vehículo huérfano); (3) **test de contrato del GET pre-verificación** del módulo de reclamos (no expone datos antes de verificar; control de seguridad). **Además:** las suites existentes de backend y frontend deben seguir **en verde**.

---

## Módulo de reclamos (`docs/designs/vehicle-claim-technical-design.md`) — decisiones cerradas el 2026-11-01

## D-179 — F-1: si el vehículo ya tiene titular activo (por transferencia), se OMITE el invite

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Domain

**Decisión:** en el primer cierre (D-172), si el vehículo **ya tiene `VehicleOwnership` activa** (transferencia posterior a la generación), **no se genera invite nuevo** — el panel del taller muestra el aviso "ya tiene titular". Los invites ya creados resuelven por identidad en el commit: `already_owner` o `claim_blocked` (T8/T9, D-TL-VC-12, como guarda residual).

**Consecuencias:** sin escrito cross-module de ownership en el listener; coherente con "el taller no otorga titularidad" (D-171).

## D-180 — F-2: el VIN EXCLUYE al odómetro como factor de verificación

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Security

**Decisión:** verificación de identidad del vehículo: patente + factor — si hay **VIN** registrado y capturado → **últimos 4 del VIN y nada más** (el odómetro **no** se pregunta); si **no** hay VIN → **odómetro** de la última atención; sin dato verificable → **revisión manual**, nunca aprobación automática.

**Consecuencias:** elimina la ambigüedad de pedir ambos datos (D-VC-2, T5/T6, §6.6); el factor restante queda abierto en F-3 (tolerancia vs exacto).

## D-181 — F-4: 5 fallos → `locked` (auto-liberación 30 min); 3 lockouts → auto-revocación

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Security / Abuse

**Decisión:** escalera de bloqueo en `POST /claim`: **5 fallos** → estado `locked` con **auto-liberación a los 30 min** (contador `failedAttempts`); **3 lockouts** acumulados → **auto-revocación** del invite + **notificación al taller** (`lockoutCount`). **Lock ≠ revoke:** la revocación jamás es accionable por un atacante (el lock es reversible por tiempo, el revoke es terminal y notifica).

**Consecuencias:** `lockoutCount` y outcomes de lockout en `VehicleClaimAttempt` (PR-1); números exactos de throttle/ventana quedan por confirmar en S-3.

## D-182 — F-5: `review`/`revoke` solo rol `owner` del taller + `super_admin`

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Security / AuthZ

**Decisión:** las acciones de revisión y revocación de invites se restringen al rol **`owner`** del taller y a **`super_admin`**. `mechanic` y roles custom **no** las reciben por defecto.

**Consecuencias:** matriz de permisos en seed (PR-1); `super_admin` sigue con el bypass de `PermissionsGuard` pero **después** de `WorkshopOnlyGuard` (anti-bypass D-024 A2).

## D-183 — F-6: se CONSERVA `POST /api/vehicle-claims` manual

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / API

**Decisión:** el endpoint manual `POST /api/vehicle-claims` **se mantiene** como **única salida** tras una revocación (o `claim_blocked`): el taller puede generar un invite nuevo de forma explícita. No se elimina "porque ya está el listener".

**Consecuencias:** convive con las reglas de primer cierre (D-172): el listener genera solo donde corresponde y la vía manual cubre los casos restantes.

## D-184 — F-12: reactivar un invite expirado rota el token y resetea contadores

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Security / Data

**Decisión:** al reactivar (T18) un invite `expired`, se **rota el token** (hash nuevo) y se **resetean** `failedAttempts`/`lockoutCount`. El token anterior queda inválido.

**Consecuencias:** sin tokens viejos válidos tras la reactivación; el QR viejo (si se persistió) deja de servir — coherente con S-1.

## D-185 — S-1: token hasheado (SHA-256) + QR persistido en R2

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Security / Data

**Decisión:** en BD **solo** `tokenHash` (SHA-256, unique) — **sin token crudo**. El token en claro existe únicamente en la respuesta de creación, en el **QR persistido en R2** (`qrObjectKey`, re-mostrable desde el panel) y en el navegador del propietario. Lookup público por **hash**, nunca por token en claro.

**Consecuencias:** riesgo residual de filtración por URL (proxy/historial/`Referer`) cubierto por single-use + expiración 7 días + rate-limit (controles independientes); requiere dependencia `qrcode` (backend) en `package.json`.

## D-186 — S-2: IP truncada en el log de intentos + retención 90 días

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED (política definitiva sujeta a revisión legal) · **Tipo:** Security / Privacy

**Decisión:** la IP registrada en `VehicleClaimAttempt` se guarda **truncada** (`/24` en IPv4, `/48` en IPv6) y la retención de los datos de intentos es de **90 días** (depuración por runbook — sin cron en el repo).

**Consecuencias:** suficiente para detección de abuso sin conservar PII precisa; la política definitiva queda sujeta a asesoría legal.

## D-187 — F-3: verificación del odómetro por multiple choice *(solo sin VIN)*

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Security

**Decisión:** cuando el vehículo **no** tiene VIN registrado (F-2/D-180 fijó: si hay VIN → últimos 4 y nada más), la pregunta del odómetro se resuelve por **multiple choice**: **4-6 rangos de ~250 km** generados **server-side** alrededor del valor real de la última atención + opción **"No lo sé"** (que deriva a **revisión manual**, nunca aprueba). El **orden se aleatoriza** por request. El GET pre-verificación **no expone nada** (control de seguridad, test de contrato — D-178).

**Riesgo residual aceptado y documentado:** con 4 opciones y 5 intentos el acierto por azar es **~76%**. El multiple choice **filtra accidentes, no autentica** — el factor real de autenticidad del módulo es el token del invite (single-use + hash + expiración). **Mitigación en capas:** aviso pasivo al taller (D-190) + revocación (F-5/D-182) + disputa del dueño real (D-191).

**Consecuencias:** reemplaza la pregunta exacta de km (que el dueño recuerda aproximado); sin dependencia de tolerancia numérica; PR-2 deja de estar bloqueado por F-3.

## D-188 — S-3: throttle y lock del módulo de reclamos

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Security

**Decisión:** números finales de rate limit y bloqueo: **10 GET/min por token** (bucket `vehicleClaimToken`), **5 POST/5 min** (claim), **ventana de conteo de `failedAttempts` 15 min**, **5 fallos → lock 30 min** (D-181), **3 lockouts → auto-revocación** + notificación al taller.

**Consecuencias:** PR-2 deja de estar bloqueado por S-3; los números se implementan con el mecanismo `@Throttle` existente (no contador propio, patrón D-154).

## D-189 — F-10: orden verificar → registrar/login → reclamar

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Frontend

**Decisión:** el flujo del propietario que escanea el link es: **(1) verificar** (patente + factor), **(2) registrarse o loguearse** — reusando el **auth existente** (`/register`, `/login`, compatible con **Google**) preservando el contexto del reclamo, **(3) reclamar** (confirmar y atar el vehículo a su cuenta). La verificación deja un estado intermedio **`verified`** con un **ticket firmado de 15-30 min** que porta el resultado. La verificación **no consume el token**: solo lo consume el **compromiso** (el claim efectivo).

**Consecuencias:** no se construye un wizard de alta dentro del flujo de reclamo (no pedía email en el invite); el token sigue siendo single-use para el compromiso final; PR-6 deja de estar bloqueado por F-10.

## D-190 — Aviso pasivo al taller al reclamarse un vehículo

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Integración

**Decisión:** cuando un invite se consuma en un reclamo efectivo, el taller recibe **mail + aviso en panel** ("tu vehículo ABC123 fue reclamado"). El aviso **no confirma nada** (no es un paso del flujo): es informativo, y el taller **puede revocar** después (F-5/D-182) si lo considera indebido.

**Alternativa descartada:** **confirmación obligatoria del taller** antes de dar titularidad — **rechazada por el fundador** (2026-11-01): no escala operativamente (todo taller tendría que atender cada reclamo) y frenaría el journey del propietario legítimo.

**Consecuencias:** listener `vehicle-claim.*` → mail (patrón PR-4) + badge en panel; la seguridad no depende de esta confirmación (token fuerte + revisión manual + disputa).

## D-191 — Disputa del dueño real: modelo `VehicleClaimDispute`

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Domain / Legal

**Decisión:** si el propietario real detecta un **reclamo indebido** (alguien reclamó su vehículo sin ser el dueño), abre una **disputa con evidencia** (cédula verde / título de propiedad u otro documento que acredite titularidad). Las disputas las revisa **HCDV (la plataforma)** — **nunca el taller** (es parte interesada). Resolución: **revoca el reclamo indebido y reasigna** la titularidad al disputeante, **con auditoría** completa de quién, cuándo y con qué evidencia.

**Consecuencias:** modelo nuevo `VehicleClaimDispute` (evidencia adjunta, estados de revisión, resolución auditable — patrón D-156); es la contraparte del aviso pasivo D-190: el taller avisa, pero el árbitro final es la plataforma; requiere bandeja de revisión interna (super_admin) en el MVP-administrativo.

## D-192 — Semilla de `ServiceType` aprobada (lista del 2026-11-01)

**Fecha:** 2026-11-01 · **Estado:** ACCEPTED · **Tipo:** Product / Data

**Decisión:** la semilla del catálogo global es la **lista aprobada por el fundador**, enumerada con `code`/`name`/especialidades en el spec `docs/specs/workshop-checkin-flow.md` §7.3.4: 6 de mecánica general, 4 de chapa y pintura, 4 de electricidad — con **"Diagnóstico por escáner"** (`diagnostico_escanner`) y **"Batería / alternador"** (`bateria_alternador`) en **dos especialidades** cada uno (2 filas en `ServiceTypeSpecialty`). **"Otro"** con texto libre **no** es una fila del catálogo (existe en todos los rubros, se persiste como `customLabel`).

**Conteo:** **14 códigos distintos** (6+4+4, de los cuales 2 son multi-especialidad), **confirmado por el fundador el 2026-11-01**. La regla de mantenimiento ">10% de 'Otro' ⇒ falta un tipo" cubre cualquier ajuste futuro.

**Consecuencias:** seed en `prisma/seed.ts` (filas `service_types` + `service_type_specialties`, con las 2 excepciones multi); si el fundador ajusta el conteo, el cambio es de datos, no de diseño.

---

## D-193 — Copy de la variante `already_owner` del aviso al taller

**Fecha:** 2026-11-10 · **Estado:** ACCEPTED (RESUELTA / adoptada) · **Tipo:** Product / UX / Copy

**Fuente:** `docs/specs/vehicle-claim-copy.md` §3.2 (`vehicle_claim_workshop_notification`), nota "Alcance — variante `already_owner`".

**Contexto:** el evento `vehicle-claim.claimed` avisa **siempre** al taller (D-190) y tiene dos desenlaces: `ownership_created` y `already_owner` (el reclamante ya era el titular activo del vehículo; T8/AC-12). El mail de `already_owner` ya estaba implementado en `src/common/mail/mail.service.ts` (`case 'claimed'` con `alreadyOwner: true`) y documentado en el listener `vehicle-claim-claimed`, pero su copy no estaba aprobado en el spec.

**Decisión:** se aprueba y documenta el copy de la variante `already_owner` del aviso al taller: asunto, título, cuerpo y CTA **idénticos** a la variante `claimed` (`{Nombre} reclamó el vehículo {patente} - Autentia` · `Reclamo completado` · `{Nombre} ({email}) reclamó el vehículo {patente} y el historial ya quedó a su nombre.` · `Ver el reclamo` → panel del vehículo), con el **Cuerpo 2 reducido a `No necesitás hacer nada.`** — se omite `Si el reclamo no corresponde, podés revocarlo desde el panel.` porque no hay vínculo nuevo que revocar. En el fallback sin reclamante rige su propia fila `Cuerpo 2 (already_owner)` (ya existente en §3.2.a).

**Consecuencias:** el copy spec queda alineado con el comportamiento real de `mail.service.ts` y de los listeners del módulo; **cero cambios de código**. Se conservan las reglas del módulo: asunto termina en ` - Autentia`, patente permitida en el asunto de mails transaccionales (§0, regla 9), mail sin link ni token de reclamo (§0, regla 10), sin emojis ni firma, tono rioplatense, y **sin afirmar titularidad cuando no hay reclamante verificado**.

---

## D-202 — Rechazo de registros del propietario en el MVP (enum `rejected` + `POST /:id/reject`)

**Fecha:** 2026-11-13 · **Estado:** ACCEPTED · **Tipo:** Product / Backend

**Fuente:** decisión del usuario 2026-11-13; spec `docs/specs/owner-service-records-verification-flow.md` (RF-9, enmienda 2026-11-13).

**Contexto:** D-066 y el diseño del PM fijaban que en el MVP el taller responsable "solo confirma o ignora" (sin rechazo). El usuario solicitó agregar el rechazo de los episodios `source=owner`.

**Decisión:** se implementa **rechazo completo y terminal**: enum `CareEpisodeVerification` gana el valor **`rejected`** (migración aditiva con `ALTER TYPE ... ADD VALUE IF NOT EXISTS`, sin backfill); nuevo endpoint **`POST /api/care-episodes/:id/reject`** con exactamente los mismos guards que verify (`JwtAuthGuard` + `ContextGuard` + **`WorkshopOnlyGuard` ANTES de `PermissionsGuard`** + `@Permissions('care-episode.verify')` — permiso D-067 **reutilizado, cero cambios de seed**) y `@HttpCode(200)`; campos nuevos `rejectedAt`, `rejectedByMemberId` (FK WorkshopMember, relación `RejectedCareEpisodes`) y `rejectionReason` (todos nullable/aditivos); evento `care-episode.rejected`. El registro **no se borra ni se oculta**: sale de la cola solo porque el filtro de RF-4 es exactamente `unverified` (sin cambios de backend). Amenda **D-066**.

**Consecuencias:** migración `20261113120000_care_episode_rejected` (generada manualmente por drift preexistente en `20261013115218` — deuda documentada, usar `db:deploy`); matriz de verify ampliada (`rejected` → 409, antes caía en el 404 defensivo); el gate FROZEN de adjuntos cubre `rejected`; el detalle `GET /:id` expone los tres campos nuevos (el listado/historial **no** cambia contrato); **el UI/frontend de rechazo queda fuera de esta enmienda** (badge "Rechazado por {taller}", botón Rechazar + motivo).

---

## D-203 — Motivo de rechazo opcional visible para el propietario + notificación

**Fecha:** 2026-11-13 · **Estado:** ACCEPTED · **Tipo:** Product / UX / Email

**Fuente:** decisión del usuario 2026-11-13; spec RF-9.

**Contexto:** al habilitar el rechazo, el usuario pidió que el propietario pueda **ver el motivo** y quede **notificado** (el diseño del PM no preveía motivo visible ni notificación).

**Decisión:** `RejectCareEpisodeDto { reason?: string }` (`@IsOptional @IsString @MaxLength(500)` + trim; vacío tras el trim → `NULL`). El motivo es **opcional para el taller pero visible para el propietario**: se persiste en `rejectionReason`, se expone en `GET /:id` y se incluye en el **email de notificación cuando existe**. Para mitigar el riesgo de que el rechazo se use como "feedback loop" agresivo contra el propietario, se registra el listener **`CareEpisodeRejectedEmailListener`** (`@OnEvent('care-episode.rejected', { async: true })`, best-effort) que resuelve al **propietario vigente** (ownership sin `endsAt`, semántica D-155) y le envía el mail. Auditoría completa igual: `rejectedByMemberId`, `rejectedAt`, `rejectionReason`.

**Consecuencias:** copy es-AR voseo aprobada en este registro (asunto `Rechazaron tu registro «{título}» - Autentia`); el segundo rechazo del mismo taller es 200 idempotente y **no** sobreescribe el motivo original; un fallo de mail jamás rompe el `POST` (try/catch interno del listener, patrón `CareEpisodeClosedListener`, `suppressErrors` por defecto).

---

## D-204 — EMAIL al propietario al rechazo (decisión del usuario 2026-11-13, enmienda al diseño del PM)

**Fecha:** 2026-11-13 · **Estado:** ACCEPTED · **Tipo:** Product / Email

**Fuente:** decisión del usuario 2026-11-13 — **enmienda directa** a la recomendación "sin notificación" del diseño del PM (el PM asumía que el propietario lo vería en el detalle del vehículo).

**Decisión:** al emitirse `care-episode.rejected` se envía un **email al propietario** con el asunto **`Rechazaron tu registro «{título}» - Autentia`** y cuerpo con: taller responsable, fecha calendario del servicio, patente del vehículo y — **si existe** — el motivo del rechazo; CTA `Ver el registro` → `${FRONTEND_URL}/vehicles/{vehicleId}/servicios/{careEpisodeId}`. Destinatario = **propietario ACTUAL resuelto de BD**, nunca un id enviado en el evento (evita mail al titular histórico). Template nuevo `care_episode_rejected` (`CARE_EPISODE_REJECTED`) en `mail.service.ts` con `CareEpisodeRejectedEmailParams`. Sin tokens ni datos de sesión en el mail; asunto es texto plano (solo `headerSafe`, no html-escaping).

**Consecuencias:** el envío vive en el listener de D-203 (best-effort `async: true`, in-process EventEmitter2 — sin retries/outbox, deuda aceptada igual que los demás mails de la plataforma); el email es la única superficie nueva de copy (sin cambios de frontend).

---

## D-205 — Rechazo terminal: sin reversión ni reenvío; verify sobre `rejected` → 409

**Fecha:** 2026-11-13 · **Estado:** ACCEPTED · **Tipo:** Product / Backend

**Fuente:** decisión del usuario 2026-11-13; spec RF-9.

**Contexto:** con el rechazo habilitado había que definir qué pasa después: ¿el taller se arrepiente? ¿el propietario reintenta?

**Decisión:** el rechazo es **terminal**: (a) **sin reversión** — el taller no puede volver el registro a `unverified`/`verified` (el único write es el one-shot); (b) **sin reenvío** — el propietario no puede resubmitir el mismo registro (si persiste, crea un **recurso nuevo** bajo el throttle existente 30/60s de `POST /owner`); (c) `POST /:id/verify` sobre un episodio `rejected` responde **409** (rechazo terminal — antes caía en el 404 defensivo final, semántica incorrecta; corregido en esta enmienda); (d) idempotencia: segundo rechazo del **mismo** taller → **200** con estado actual, motivo original preservado y **sin** segundo evento; `rejected` por **otro** taller → 409 (defensivo); (e) la evidencia queda **congelada**: `DELETE /:id/attachments/:attachmentId` → 409 con `verification !== 'unverified'` (mismo gate FROZEN que `verified`).

**Consecuencias:** matriz de verify y de reject documentadas y testeada en ambos handlers; el propietario queda **sin "segunda oportunidad"** sobre el mismo registro — límite aceptado explícitamente (el registro rechazado permanece visible en su historial con el motivo); riesgo de "feedback loop" mitigado por D-203/D-204 (motivo visible + email), no por reversibilidad.

---

## D-206 - El alta PERSONAL acepta kilometraje actual opcional

**Fecha:** 2026-11-15 · **Estado:** ACCEPTED · **Tipo:** Product / Backend / Contrato

**Fuente:** pedido del usuario 2026-11-15. **Enmienda** a `docs/gap-1-0km-dealer-registration-design.md` §"En `PERSONAL` el campo se rechaza (comportamiento actual preservado)".

**Contexto:** el alta personal (`POST /api/vehicles` en contexto `PERSONAL`) rechazaba `initialMileage` con 400. El propietario está cargando **su propio** vehículo y conoce (o puede consultar) el odómetro: es la única oportunidad gratuita de abrir la historia con una lectura real. Rechazarla obliga a un segundo paso (`POST /vehicles/:id/mileage`) que muchos usuarios nunca dan, y deja el tramo más importante de la historia sin registrar.

**Decisión:** en `PERSONAL`, `initialMileage` pasa a ser **opcional**. Cuando viaja:

- se persiste como `VehicleMileage` con `source = owner`, `recordedByUserId = actor`, `recordedAt = now`;
- junto con `VehicleOwnership` (`type = owner`) y `VehicleAuditLog` (`action = mileage_recorded`, `previousValue = null`, `contextType = 'personal'`) en **una sola transacción** (`createPersonalRegistration`), mismo criterio atómico que el alta por concesionaria (D-128);
- sin kilometraje, el alta sigue usando el `create` clásico (vehículo + ownership) sin lectura de odómetro.

**Sin cambios:** en `DEALERSHIP` sigue siendo **obligatorio** (D-148) con `source = dealership`; el campo de contrato sigue llamándose `initialMileage` en ambos contextos; `PATCH /vehicles/:id` sigue **sin** aceptarlo (`UpdateVehicleDto` no lo declara — el kilometraje se corrige por `POST /vehicles/:id/mileage`, D-05/D-06).

**Consecuencias:** no hay migración de esquema (`MileageSource.owner` y el audit log ya existen); la invariante de monotonía (D-141) no aplica en el alta porque es la primera lectura; el dato aparece en el timeline del vehículo como "Propietario". El frontend muestra el campo como **"Kilometraje actual (opcional)"** en PERSONAL (PROD-015 del registro de frontend) y mantiene "Kilometraje inicial" obligatorio en DEALERSHIP.

**Deuda aceptada:** el alta personal no registra el lock `FOR UPDATE` que usa `RecordMileageHandler`; no hace falta porque el vehículo todavía no existe para ningún otro escritor (el `INSERT` es el primer acceso a esa fila).

---

## D-207 — Cierre de atención con diagnóstico / resumen obligatorio

**Fecha:** 2026-11-17 · **Estado:** ACCEPTED · **Tipo:** Product / Backend / Contrato

**Fuente:** decisión del fundador 2026-11-17; spec `docs/specs/workshop-checkin-flow.md` (actualización 2026-11-17, RF-13).

**Contexto:** el cierre `open → delivered` (D-167) existía con `closeNotes` opcional, documentado solo como motivo de excepción (D-TL-B4). Una atención entregada podía quedar sin información sobre qué se hizo en el taller.

**Decisión:** `closeNotes` pasa a ser **obligatorio** en `POST /api/care-episodes/:id/close`, con **10 a 1000 caracteres** (trim en servidor) y significado ampliado: **diagnóstico / resumen de lo que se hizo**, con el motivo de excepción como caso particular. Se **reutiliza la columna existente** `close_notes VARCHAR(1000)` — sin migración ni campo nuevo. La UI del panel del taller rotula el campo "Diagnóstico / resumen de la atención".

**Consecuencias:** `CloseCareEpisodeDto` declara el campo como requerido con `@MinLength(10)`/`@MaxLength(1000)`; `CloseCareEpisodeHandler` revalida la presencia y el mínimo para llamadas directas. Sin resumen válido → 400 y la atención permanece `open`. El detalle ya expone `closeNotes` al taller y al propietario (D-175), sin cambios de contrato de lectura. La corrección posterior del resumen sigue siendo post-MVP (D-176).

---

## D-208 — Cualquier miembro del taller puede cerrar una atención

**Fecha:** 2026-11-17 · **Estado:** ACCEPTED · **Tipo:** Product / Backend / Permisos

**Fuente:** decisión del fundador 2026-11-17; spec `docs/specs/workshop-checkin-flow.md` (actualización 2026-11-17, RF-11).

**Contexto:** el permiso `care-episode.close` se sembraba solo para los roles sistema `owner` y `mechanic` (misma matriz que `care-episode.create`), de modo que un `employee` recibía 403 al intentar cerrar.

**Decisión:** el permiso `care-episode.close` se otorga también al rol sistema **`employee`**. En MVP, **cualquier miembro activo del taller dueño del episodio** puede cerrar, en contexto `WORKSHOP`, con `WorkshopOnlyGuard` antes de `PermissionsGuard` (D-024 A2). `care-episode.create`, `attach`, `list` y `verify` **no** cambian: siguen excluidos para `employee`.

**Consecuencias:** cambio de datos en `prisma/seed.ts` (matriz de roles y `seedCareEpisodeClosePermission`); sin cambios de guards ni de endpoints. Roles **custom** de taller requieren asignación explícita del permiso (no cubiertos por el seed, igual que el resto de la matriz). La edición/corrección posterior (F-021) y el estado `cancelled` quedan fuera de este alcance.

---

## D-209 — `CareEpisode.verification` es NULL para episodios `source='workshop'`

**Fecha:** 2026-11-18 · **Estado:** ACCEPTED · **Tipo:** Product / Backend / Contrato / Schema

**Fuente:** decisión de producto 2026-11-18 (bug UI reportado por el usuario); enmienda/completado de D-065 y del contrato D-071, y ajuste del gate FROZEN de D-202.

**Contexto:** un episodio `source='workshop'` cerrado con normalidad (ej. **NIC383 CHEVROLET Spin** — taller **Lo de Dario**) aparecía en el detalle/historial con el badge **"Pendiente de verificación"**, como si el taller estuviera esperando que otro verificara su propio trabajo. La causa raíz: `verification` nace con `@default(unverified)` para **todos** los episodios, incluidos los de origen taller — D-065 fijaba el estado de nacimiento según el origen pero no el valor del campo para `source='workshop'`, de modo que "no aplica" era indistinguible de "pendiente de verificación". Un taller no verifica su propio episodio: la verificación existe para la afirmación del propietario, no para el origen confiable (D-064).

**Decisión:** `CareEpisode.verification` pasa a ser **NULLABLE**; para `source='workshop'` el valor es **NULL**:

- **Semántica:** `NULL` = **no aplica** (origen confiable, D-064). Los valores `unverified` / `verified` / `rejected` existen **únicamente** en episodios `source='owner'`.
- Los episodios `source='workshop'` **existentes** se backfillean a `NULL`.
- El `check-in` (`POST /api/care-episodes`) crea los episodios con `verification = NULL` (nacimiento workshop inalterado en lo demás: `status='open'`, D-065 intacto para owner).
- Detalle (`GET /:id`), listado (`GET /api/care-episodes`) e historial del vehículo (`GET /api/vehicles/:id/history`) exponen `verification` **nullable**.
- La cola `/verifications` y `verify` / `reject` siguen restringidos a **`source='owner' AND verification='unverified'`** — sin cambios; los NULL nunca entran (mismo filtro, mismo comportamiento que hoy).
- El badge del timeline se muestra **solo con `source='owner'`**. **D-071 se mantiene** (workshop: sin badge) — ahora, además, el contrato **no emite** el `unverified` falso que disparaba el estado/badge "Pendiente de verificación".
- Los consumidores son **source-aware**: `null` se interpreta como "no aplica", nunca como pendiente.
- **Gate FROZEN de adjuntos:** pasa a tratar `NULL` como **"no congelado por verificación"** — el congelamiento ocurre solo cuando `verification IS NOT NULL AND verification != 'unverified'` (es decir, `verified` o `rejected`). Un episodio workshop nunca se congela por este gate.
- **Alcance: CareEpisodes únicamente.** Ningún otro recurso ni tabla cambia.

**Alternativas descartadas:**

1. **Nacer `verified`** (el taller "ya verificó" su propio trabajo): congelaría los adjuntos de los episodios **abiertos** vía el gate FROZEN (`verified` ⇒ `DELETE /:id/attachments/:attachmentId` → 409), impidiendo corregir la evidencia antes del cierre — comportamiento incorrecto para atenciones en curso.
2. **Mantener `unverified` por siempre para workshop** y ocultarlo solo en el frontend: deja un dato semánticamente falso en el contrato y en todo consumidor source-agnostic (reportes, exports, integraciones); la UI engañosa reaparece con cada nueva superficie que se construya sobre el campo.

**Consecuencias:**

- Requiere migración con **backfill** (`source='workshop'` ⇒ `verification = NULL`) **y relajación del `NOT NULL`** en `care_episodes.verification`; el índice `(workshopId, source, verification)` se mantiene. El default del esquema queda acotado al nacimiento `source='owner'` (`unverified`, explícito en el handler — D-065 intacto para owner). *(Mecanismo exacto — default NULL vs. default por path — lo define el Tech Lead; el contrato de producto es: workshop ⇒ NULL, owner ⇒ `unverified`.)*
- Contrato OpenAPI / tipos: `verification: CareEpisodeVerification | null` en todas las lecturas (detalle, listado, historial). La cola `/verifications` no cambia su shape (el filtro `unverified` garantiza no-null en esa superficie).
- Frontend: ningún badge ni estado de verificación cuando `source='workshop'` (o `verification == null`); badge "Pendiente de verificación" / "Verificado por…" / "Rechazado por…" **solo con `source='owner'`** (D-071). El bug del episodio NIC383 desaparece de raíz, no por ocultamiento.
- Consumidores source-aware: ningún consumidor puede inferir "pendiente" de `null`. El gate FROZEN de adjuntos (`remove-care-episode-attachment`) cambia su condición a `verification IS NOT NULL AND verification != 'unverified'`; `verified` y `rejected` (siempre owner, nunca NULL) congelan igual que hoy — D-202/D-205(e) sin cambio de comportamiento.
- **D-064 y D-065 quedan intactas** en su espíritu (confianza discreta sobre el origen declarado); D-071 se mantiene (regla de badge sin cambios, ahora respaldada por el contrato); D-202 no cambia (rechazo terminal; `rejected` sigue siendo siempre owner ⇒ nunca NULL).
- **Deuda aceptada:** sin CHECK de BD para la invariante (`source='workshop' ⇔ verification IS NULL`); enforcement en handlers + tests de matriz (mismo criterio que la 2-2 / F-020).

**Referencias:** D-064 (confianza discreta, no puntaje), D-065 (estado de nacimiento según origen), D-071 (título/actor/badge del timeline), D-202 (rechazo de registros del propietario; gate FROZEN).

---

## Decisiones aún ABiertas (consolidadas 2026-11-01)

> **Actualizada 2026-11-01:** **F-3, S-3 y F-10 RESUELTAS** (→ D-187, D-188, D-189); del lado del módulo de reclamos queda como **único bloqueante P-2** (contenido, PR-6).
> **Actualizada 2026-11-10:** **P-2 RESUELTA** (→ copy aprobado por el fundador el 2026-11-01, `docs/specs/vehicle-claim-copy.md`; el hueco final del copy `already_owner` se cerró con **D-193**) y **F-8 RESUELTA** (→ endpoint admin implementado en `b263cef`). **Ya no queda ningún bloqueante de contenido para PR-6.**

⛔ = bloqueante para el PR del módulo de reclamos indicado. Recomendación por defecto = lo propuesto en cada documento, para aprobar de una si el fundador no objeta.

| ID | Decisión abierta | Bloqueante | Recomendación por defecto |
|---|---|---|---|
| ~~**F-3**~~ **RESUELTA (D-187, 2026-11-01)** | **Verificación del odómetro por multiple choice (solo sin VIN):** 4-6 rangos de ~250 km generados server-side + "No lo sé" → revisión manual; orden aleatorizado; el GET pre-verificación no expone nada. **Riesgo residual aceptado y documentado:** ~76% de acierto por azar (4 opciones × 5 intentos) — el MC filtra accidentes, no autentica. | — | Mitigación en capas: aviso pasivo (D-190) + revocación (D-182) + disputa (D-191). |
| **F-7** | Override `ownerPhone` del body de `POST /vehicle-claims`: ¿solo afecta el **snapshot** del invite (no escribe `VehicleOwnerContact`) o debe corregir el registro de contacto (write cross-module)? | No (menor) | **Solo snapshot** — la fuente dueña del módulo de check-in es el registro activo (D-161/D-173) |
| ~~**F-8**~~ **RESUELTA (2026-11-10, implementado en `b263cef`)** | Revocación por `super_admin`: ¿endpoint nuevo en `administration` con `admin.vehicle-claims.manage` o solo por impersonación? | — | **Endpoint nuevo** con permiso dedicado (implementado: `POST /api/admin/vehicle-claims/:id/revoke`, diseño §5.3, revisado en `6bc1d17`) |
| **F-9** | Copy: ¿distinguir estados terminales del link (`expired`/`revoked`/`claimed`) o un único "este reclamo ya no está disponible"? | No | **Distinguir** (mejor UX para el dueño real) |
| ~~**F-10**~~ **RESUELTA (D-189, 2026-11-01)** | **Orden verificar → registrar/login → reclamar:** estado `verified` intermedio con **ticket firmado de 15-30 min**; la verificación **no** consume el token (solo el compromiso); reusa el auth existente y es compatible con Google. | — | Sin wizard de alta nuevo dentro del flujo de reclamo. |
| **F-11** | Con propietario ya con cuenta: ¿mail de invitación automático además del WhatsApp manual o solo envío manual del taller? | No | **Solo manual** (sin mail automático en MVP) |
| ~~**S-3**~~ **RESUELTA (D-188, 2026-11-01)** | **Números finales:** 10 GET/min por token; 5 POST/5 min; ventana de conteo de `failedAttempts` **15 min**; 5 fallos → lock 30 min; 3 lockouts → auto-revocación (D-181). | — | Implementar con el mecanismo `@Throttle` existente (patrón D-154). |
| **S-4** | Asignación de `vehicle-claim.*` a roles custom de taller. | No | **Aceptar y documentar** (patrón F-023) |
| **P-1** | Métricas del piloto: ¿`meta.counts` del listado alcanza o se quiere bloque en el dashboard? | No | **`meta.counts`** (listado) |
| ~~**P-2**~~ **RESUELTA (2026-11-01, aprobación del fundador — `docs/specs/vehicle-claim-copy.md`)** | Copy de la página pública "Reclamá tu vehículo" y de los 4 mails (es-AR, tono Autentia) — aprobación de contenido. | — | El copy del diseño, sujeto a aprobación del fundador |
| **OA-06** (D-160) | ¿Unificar también el alta PERSONAL con texto libre de marca/modelo? | No | **No en esta iteración** (F-010 queda como está) |
| **OA-07** (D-169) | Especialidad obligatoria en el wizard + tratamiento de talleres ya activos sin especialidad. | No | Exigirla **solo en el wizard nuevo**; existentes → fallback de catálogo completo + banner (RF-9) |
| **OA-08** | ¿Replicar el km de ingreso del episodio en `VehicleMileage`? | No | **No duplicar en MVP** (el episodio es la fuente de esa lectura) |

**Nota:** del lado del spec de check-in quedan abiertas **solo OA-06, OA-07 y OA-08** (todas no bloqueantes, con recomendación por defecto); el resto de las OA fueron resueltas el 2026-10-31 (OA-01/02/12) y el 2026-11-01 (OA-03/04/05/09/10/11). **F-3, S-3 y F-10 quedaron RESUELTAS el 2026-11-01 (D-187/D-188/D-189)**, **P-2 quedó RESUELTA** (copy aprobado el 2026-11-01 en `docs/specs/vehicle-claim-copy.md`, cierre del hueco `already_owner` → D-193) y **F-8 quedó RESUELTA el 2026-11-10** (endpoint admin implementado en `b263cef`) — siguen abiertas F-7, F-9, F-11, S-4, P-1, OA-06, OA-07 y OA-08; **ninguna bloqueante de contenido** (P-2 era el último bloqueante de PR-6).

---

## Choques detectados contra `docs/designs/vehicle-claim-technical-design.md` — estado al 2026-11-01

1. ~~**§1.2/§3.2 citan "D-038 vigente, sin texto libre"**~~ **RESUELTO:** el diseño ya cita D-038 como **enmendada** por D-160 (texto libre `brandName`/`modelName` en alta desde taller).
2. ~~**Nombre del evento**~~ **RESUELTO:** el diseño ya usa `care-episode.closed` (D-167) en D-TL-VC-9, §4, §7 y PR-7.
3. ~~**Premisa "cierre de atención inexistente"**~~ **RESUELTO:** el diseño ya remite a la fase C de este spec (B-4, D-167) como precondición de PR-7.
4. **Fuente del contacto — RESUELTO en la fuente, ABIERTO en el alcance:** el diseño ya declara el registro activo `VehicleOwnerContact` (D-161) y su campo canónico `phoneE164` (D-173) como fuente de `ownerPhone`. El alcance del override `ownerPhone` sigue abierto (F-7).
5. **C-5 (verificado, matiz correcto):** `VehicleOwnership.userId` es nullable **pero** el CHECK `vehicle_ownerships_owner_xor` exige `user_id XOR dealership_id NOT NULL` — no puede existir una fila sin persona ni concesionaria; el problema real sigue siendo titularidad + slot de D-155 (resuelto con D-161).

---

## Decisión — Teléfono alternativo de quien trae el vehículo (MVP)

**Decisión:** usar CareEpisode.internalNotes (nota interna del taller) para
registrar el teléfono del tercero que lleva el vehículo. No se agrega un campo
estructurado en esta iteración.

**Motivación:** el dato no tiene consumidor estructurado hoy (no hay
notificación/búsqueda/click-to-call al traedor); internalNotes ya posee la
frontera de privacidad correcta (workshop-only, oculto a otros talleres y al
propietario por RF-10/D-175) y no requiere migración ni nuevas superficies de
proyección. Evita complejidad prematura.

**Convención de texto:** Tel. alternativo: <número>.

**Reglas operativas:**
- El número va en internalNotes, NUNCA en customerNotes (visibles a otros
  talleres con relación → fuga de PII).
- No loguear el número en claro (Pino) ni incluirlo en eventos.
- El módulo de reclamo sigue usando únicamente
  VehicleOwnerContact.phoneE164 (contacto del propietario).

**UI:** placeholder sugerido "Notas internas del taller… Ej.: Tel. alternativo:
11 2233 4455, entrega a las 18 hs." y resaltar el aviso "Solo las ve tu taller"
(badge/chip o negrita + ícono de candado).

**Disparador para migrar a campo estructurado:** cuando exista una feature que
opere sobre ese número (notificación, búsqueda, click-to-call). En ese caso:
columna nullable lternateContactPhone (E.164) en CareEpisode, misma
proyección que internalNotes, enmascarado con maskPhone, validación con
uildE164. Decisiones de producto pendientes: capturar también el nombre de
quien trae el auto; política de retención/borrado de ese PII.

---

## D-210 - Rewrite `/api` del frontend: de `vercel.json` a `next.config.ts` con `API_PROXY_TARGET`

**Fecha:** 2026-11-21 · **Estado:** ACCEPTED · **Tipo:** Infra / Frontend / Deploy

**Fuente:** recomendación del Frontend Tech Lead (2026-11-21), aprobada por el usuario. Continúa el patrón same-origin de D-136.

**Contexto:** el proxy same-origin `/api/*` (D-136) vivía en un `vercel.json` con destino estático. Ese archivo no puede leer variables de entorno ni scopearse por environment de Vercel, y su destino había quedado apuntando a un dev tunnel efímero (`4rk90pjm-3001.brs.devtunnels.ms`) → `502 Bad Gateway` en producción (2026-11-18).

**Decisión:**

- El rewrite pasa a `next.config.ts` con destino dinámico `API_PROXY_TARGET` (**server-side**, sin prefijo `NEXT_PUBLIC_`; se evalúa en build time).
- **Default:** `https://api-follow-app.onrender.com` — Production y Preview no requieren definir la variable (con un backend de staging disponible, Preview pasa a apuntar a staging cambiando solo esa env en Vercel).
- **Validación fail-fast:** si el valor no matchea `^https?:\/\/[^/]+$` (sin path ni trailing slash), el build corta con error explícito.
- `rewrites()` en **array form** (afterFiles): el filesystem tiene prioridad; no coexiste con `vercel.json` — **`vercel.json` fue eliminado** en las ramas `refactor/ux-ui`, `development` y `main`.
- **Vercel:** `NEXT_PUBLIC_API_URL=/api` (relativa, same-origin) en Production y Preview. **Local/`vercel dev`:** `API_PROXY_TARGET=http://localhost:3001` en `.env.local` (el backend Nest corre en 3001).
- Verificación E2E 2026-11-21: registro → email Resend → verificación → login contra `https://autentia-ui.vercel.app` funcionando.

**Consecuencias:** cambiar el destino exige redeploy (la variable queda horneada en el build). Los previews pegan al backend de producción hasta que se apunte `API_PROXY_TARGET` del environment Preview al staging (D-210 es el mecanismo para hacerlo sin tocar código). El rewrite funciona igual en `next dev`, self-hosting y Vercel (portabilidad).

---

## D-211 - Emails en producción: Resend + subdominio `mail.pawgo-pet.com`

**Fecha:** 2026-11-21 (dominio verificado en Resend: 2026-11-18) · **Estado:** ACCEPTED · **Tipo:** Infra / Email

**Contexto:** Render free bloquea tráfico saliente SMTP (puertos 25/465/587 desde 2025-09-26; el 25 en todos los planes), por lo que Ethereal/nodemailer **no funcionan desde producción**. El backend ya soporta `MAIL_PROVIDER=resend` (HTTPS, puerto 443) y Resend exige un dominio verificado para enviar a destinatarios arbitrarios (sin verificar, solo entrega al dueño de la cuenta, desde `onboarding@resend.dev`).

**Decisión:**

- `MAIL_PROVIDER=resend` + `RESEND_API_KEY` en Render (production).
- `SMTP_FROM=Autentia <no-reply@mail.pawgo-pet.com>` — subdominio verificado en Resend. **El dominio debe coincidir exactamente con el verificado** (alineación DKIM); cambiar el remitente exige re-verificación.
- `FRONTEND_URL=https://autentia-ui.vercel.app` en Render: todos los links de email (verificación, reset de password, invitaciones) se arman con esta variable. Enlace directo: `sendTransferRequestEmail` pasó a usar `FRONTEND_URL` (bug: usaba `CORS_ORIGIN`, ver D-212).
- **Ethereal/nodemailer queda exclusivamente para dev local**; `MAIL_PROVIDER=mock` para tests que no envían nada.
- **Caveat aceptado:** `pawgo-pet.com` es el dominio de otro proyecto del dueño — identidad de remitente y reputación de envío quedan acopladas entre ambos productos. Si Autentia crece con tráfico real, evaluar un dominio propio (~10 USD/año).

**Consecuencias:** para enviar a usuarios reales el dominio debe permanecer verificado en Resend (rotar DNS = cortar emails). Los emails de prod salen del free tier de Resend (límite diario/mensual); SMTP_HOST/USER/PASS/SECURE no aplican con `resend`.

---

## D-212 - `CORS_ORIGIN` gobierna el CORS del backend (antes estaba hardcodeado en `main.ts`)

**Fecha:** 2026-11-21 · **Estado:** ACCEPTED · **Tipo:** Backend / Seguridad · **Enmienda:** 2026-11-21 (ver "Decisión")

**Contexto:** `envs.CORS_ORIGIN` nunca configuró el CORS: `main.ts` declara los orígenes permitidos en un array literal (hardcodeado). El único consumidor de la variable era `sendTransferRequestEmail`, que la usaba para armar un link (bug, corregido en D-211).

**Decisión:**

- `sendTransferRequestEmail` usa `FRONTEND_URL` como base de sus links.
- **Enmienda:** el CORS del backend lee **siempre** `CORS_ORIGIN` (nueva util `resolveCorsOrigins` en `src/common/utils/cors-origins.ts`): parsea lista separada por comas, normaliza cada entrada (trim, minúsculas, sin `/` final), agrega `http://localhost:3000` en no-producción y traduce `*`/vacío a `true` (reflejar el origen del request; con `credentials: true` el `*` literal lo rechazan los browsers). La redacción anterior ("quedó huérfana, puede eliminarse") queda **derogada**: la variable sí gobierna el CORS.
- Valor en producción: `https://autentia-ui.vercel.app` (agregar el alias de preview si algo necesita llamar cross-origin directo). Con el rewrite same-origin de D-136/D-210 el browser casi no hace requests cross-origin a Render, pero el CORS es red de seguridad si algo llama directo al backend.

**Consecuencias:** requiere redeploy del backend para que el fix del link de transferencia (D-211) y el CORS basado en `CORS_ORIGIN` tomen efecto.

---

## D-213 - Miniatura de la foto principal del vehículo en el listado de atenciones del taller

**Fecha:** 2026-11-28 · **Estado:** ACCEPTED · **Tipo:** Product / API / Seguridad

**Contexto:** la vista "Resumen" del taller necesita la miniatura de la foto principal del vehículo en "Atenciones recientes". El fallback del frontend a `GET /vehicles/:id/photos?signed=true` devuelve **403** en contexto WORKSHOP: ese endpoint corre en modo estricto (D-024 A1.4, D-048), sin membresía de taller. El 403 es correcto; la brecha es de contrato/proyecto, no de autorización.

**Decisión:** `GET /api/care-episodes?signed=true` emite de forma **aditiva y opt-in** `data[].vehicle.primaryPhoto = { url, expiresAt } | null`. Se firma **una sola foto** del vehículo (primaria, o la más reciente; `orderBy isPrimary desc, createdAt desc`, `take: 1`), sin exponer `key`, `id`, `caption`, la galería, documentos ni adjuntos del episodio. Sin `?signed=true` el campo está **ausente** y el contrato F-023 queda intacto. La autoridad es el **episodio del workshop activo** (WorkshopOnlyGuard + `care-episode.list`), no el acceso genérico al vehículo. Aplica igual a `source='workshop'` y `source='owner'` con `workshopId` del contexto.

**Razón:** preserva D-024 A1.4 y D-048 (`/vehicles/*` sigue estricto) y no adopta la semántica pendiente de D-019; reutiliza la proyección por episodio ya aceptada y reduce N requests firmadas del frontend a una sola por página.

**Alternativas descartadas:** (B) usar `care_episode_attachments` (no es la foto principal del vehículo y puede contener más PII); (C) ampliar `assertVehicleAccess` en `/vehicles/*` (contradice D-024 A1.4 / D-048); (D) un endpoint derivado en `/workshops/:id` (duplica contrato y autorización).

**Consecuencias:** sin migración, seed ni permisos nuevos. Hasta `limit` firmas por request (default 20, máx. 100) con TTL `SIGNED_URL_EXPIRES_SECONDS`; el consumidor debe refrescar antes del vencimiento y mantener el fallback `CarFront` si `primaryPhoto == null`. El frontend debe consumir `item.vehicle.primaryPhoto` en lugar de `vehicleApi.listPhotos` por fila. Esta decisión **no** modifica D-024 A1.4 ni resuelve D-019.

---

## D-214 - CTAs de registro del taller condicionados a sucursales activas

**Fecha:** 2026-11-29 · **Estado:** ACCEPTED · **Tipo:** Product / UX / API

**Contexto:** en contexto WORKSHOP, "Nueva atención" y "Registrar servicio" llevaban a `/atenciones/nueva`, donde el submit se deshabilitaba con 0 sucursales — pero la explicación estaba oculta dentro de un acordeón cerrado y ningún CTA lo anticipaba. El backend exige `branchId` perteneciente al taller (`create-care-episode.handler.ts`, `check-in.handler.ts`) pero no validaba `isActive`, aunque `GET /workshops/:id` ya expone solo sucursales activas.

**Decisión (confirmada por el usuario 2026-11-29):**

1. El CTA bloqueado se **reemplaza**, no se deshabilita: con `workshop.branch.create` (solo `owner`, ver seed) pasa a "Agregar sucursal" (`/workshops/{id}?tab=sucursales`); sin ese permiso, a "Ver sucursales". El `<Link>` no se renderiza cuando la acción está bloqueada.
2. Se **quita el chevrón** de "Registrar servicio" en `/workshops/{id}`: hoy no abre ningún menú. Un selector de sucursal que preseleccione `branchId` sería una feature nueva, fuera de este cambio.
3. Desde `/atenciones/nueva`, la sucursal se agrega mediante un **diálogo inline** que reutiliza el formulario de alta, para no perder la patente ya buscada.

**Reglas de producto:** el gate aplica solo a **registrar** atenciones. Ver atenciones, verificaciones y reclamos sigue funcionando con 0 sucursales. El alta del propietario (contexto PERSONAL, `source=owner`, `branchId: null`) **no** se condiciona. La fuente de verdad es `branches` de `GET /workshops/:id` (activas), nunca `_count.branches` (incluye inactivas). Estado derivado en la queryKey existente `["workshop", workshopId]`; sin banderas persistidas. Si la consulta falla, no se afirma que no hay sucursales y el CTA permanece navegable (el destino revalida). Sin `sessionStorage`: la sesión sigue 100% cookie httpOnly (D-001).

**Backend (defensa en profundidad, sin contrato nuevo):** `POST /care-episodes` y `POST /care-episodes/check-in` rechazan con 400 `Branch is not active` si la sucursal existe y pertenece al contexto pero está dada de baja (`isActive === false` en el handler). Se mantiene 404 si no existe y 403 si es de otro taller. No se agrega permiso, endpoint, evento ni columna.

**Consecuencias:** el copy es voseo ("necesitás", "agregá") y siempre dice "sucursales activas". Hay que actualizar los tours que referencian "Nueva atención"/"Registrar servicio". Queda pendiente (no resuelto aquí): listar/reactivar sucursales inactivas (BE-002) y validar unicidad de sede en backend (BE-003).

---

## D-215 - Contacto del propietario asociado al período de propiedad + confirmación explícita *(enmienda de D-161/D-173)*

**Fecha:** 2026-12-09 · **Estado:** ACCEPTED · **Tipo:** Data / Backend / API

**Contexto:** el registro activo `VehicleOwnerContact` (D-161/D-173) guarda el celular canónico E.164, pero no sabe *de quién* es ese dato: un mismo número puede corresponder a períodos de propiedad distintos y el lookup del taller necesita distinguir "contacto vigente" de "contacto del titular anterior". El alta desde taller no crea titularidad (D-171), así que no siempre hay un período al que asociar.

**Decisión (aprobada por el usuario 2026-12-09):**

1. `vehicle_owner_contacts.ownership_id UUID NULL` → FK a `vehicle_ownerships(id)`, `ON DELETE SET NULL ON UPDATE CASCADE`, con índice simple `vehicle_owner_contacts_ownership_id_idx`. Define `VehicleOwnerContact.ownershipId` / `VehicleOwnership.ownerContacts` en Prisma.
2. `last_confirmed_at TIMESTAMP(3) NULL`: última vez que el taller **confirmó explícitamente** el dato. Se setea con `new Date()` cuando el DTO trae `ownerPhoneConfirmed: true`; si el número ya era el activo, se actualiza solo esa columna (`updateMany` sobre la fila activa) **sin INSERT**. No se setea por el solo hecho de registrar un número sin confirmación. Distinto de `created_at`/`updated_at` (auditoría de fila) y del timestamp del episodio.
3. El check-in resuelve el período vigente con `vehicleOwnership.findFirst({ where: { vehicleId, endsAt: null }, orderBy: { startsAt: 'desc' } })` **dentro de la transacción** y solo cuando va a INSERTar. `userId == null` (concesionaria) también se asocia; `ownershipId` queda `null` si no hay titular (D-171).
4. Historial intacto: si el número cambia → `isActive=false` en la fila anterior + INSERT nuevo con `ownershipId` del período actual; si no viene teléfono → no se borra nada; nunca se UPDATEa el teléfono de una fila existente. Un número anterior puede volver a insertarse en otro momento.

**Razón:** asociar a la **titularidad** (y no a `User`) evita duplicar identidad cuando el titular es una concesionaria y respeta D-171. `ON DELETE SET NULL` preserva el historial del contacto aunque se elimine el período.

**Precisión del fundador (2026-12-09):** cuando cambia el titular, el número de celular **nunca** es el mismo. Por lo tanto no existe el caso "mismo número con nuevo período de propiedad": un cambio de titular siempre produce un `isActive=false` + INSERT nuevo con el `ownershipId` vigente. La confirmación del mismo número solo refresca `lastConfirmedAt` dentro del período actual; no hace falta reasociar la fila activa.

**Alternativas descartadas:** (A) columna `is_current`: duplica `is_active` y puede divergir; (B) columna `phone` adicional: ya existen `phoneE164` + display `phoneAreaCode`/`phoneNationalNumber` (D-173); (C) `@@unique([ownershipId, phoneE164])`: impediría reinsertar un número anterior del mismo propietario y rompería el historial de correcciones; (D) `ON DELETE CASCADE`: destruiría un dato histórico por borrar un período; (E) `ownershipId` NOT NULL: contradice D-171.

**Consecuencias:** migración aditiva `20261209120000_owner_contact_ownership` (sin transformación de datos: las filas existentes quedan con `ownership_id = NULL`). Contrato: nuevo campo opcional **`ownerPhoneConfirmed`** en `CheckInDto` (JSON booleano; multipart `'true'/'1'/'false'/'0'`, validado con `@IsBoolean`); el frontend debe enviarlo si quiere dejar constancia de la confirmación. El lookup de Fase 1 consume el registro activo y compara con la titularidad vigente; este cambio **no** modifica `lookup-vehicle`. Sin permisos, eventos ni seed nuevos.

---

**Registro de implementación (2026-12-09):** FASE 2 (modelo de dominio/persistencia) del plan de "contacto del propietario". Archivos: `prisma/schema.prisma`, `prisma/migrations/20261209120000_owner_contact_ownership/migration.sql`, `src/modules/care-episodes/commands/check-in/check-in.handler.ts`, `src/modules/care-episodes/dto/check-in.dto.ts` y sus specs.
