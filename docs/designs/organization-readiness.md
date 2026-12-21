# Organization Readiness (P1-02) — F-08 / F-09 / F-19

> **Fecha:** 2026-12-21
> **Autor:** BE-TL-2
> **Estado:** Diseño para revisión. **No implementar.**
> **Alcance:** preparación conceptual de `Organization`. No cambia código de producción, schema, migraciones ni base de datos.
> **Fuentes:** `docs/plans/08-mvp-pilot-hardening-plan.md` (P1-02), `prisma/schema.prisma`, `src/common/context/`, `src/common/guards/`, `docs/designs/dealership-service-center-technical-design.md`, `DECISION-REGISTER.md`, `docs/ROADMAP/03-modelo de Dominio.md`.

---

## 0. Resumen ejecutivo

- El modelo actual (C+) funciona para el piloto: `Workshop` y `Dealership` son dos agregados separados, cada uno con su propio RBAC, contexto y membresías, unidos por un vínculo 1:1 **opcional y no autoritativo**.
- El modelo objetivo (B) consiste en introducir `Organization` como **raíz de la persona jurídica/tenant**, dejando a `Workshop` y `Dealership` como **unidades operativas** de esa organización.
- La migración es viable de forma **aditiva y por fases** si se mantiene el piloto congelado y se conservan los contextos `WORKSHOP`/`DEALERSHIP` hasta una decisión explícita.
- Los mayores riesgos no son de schema sino de datos: **CUIT duplicados entre tablas**, formatos distintos de CUIT, `Subscription` atada solo a `Workshop`, y RBAC duplicado.
- **No hay razón para implementar Organization ahora.** Los triggers concretos están en §7.

---

## 1. Convenciones y estado verificado

### 1.1 Términos

| Término | Significado en este documento |
|---|---|
| **Organization** | Persona jurídica (CUIT) y raíz de tenant. Concentra datos legales, billing y administración de unidades. |
| **Workshop** | Unidad operativa de servicio técnico: atención de vehículos, sucursales, horarios, CareEpisodes, mantenimiento. |
| **Dealership** | Unidad operativa comercial: consignación, venta, transferencias, custodia/stock, ownership de vehículos. |
| **C+** | Modelo actual: `Workshop` y `Dealership` separados con vínculo 1:1 opcional. |
| **B** | Modelo objetivo: `Organization` como raíz, con unidades `Workshop`/`Dealership`. |

> El repositorio solo menciona "Alternativa B" como objetivo fuera de alcance; no define formalmente C+ ni B. La interpretación de arriba surge del pedido de la tarea y del diseño existente. **Confirmar nomenclatura (D-ORG-01).**

### 1.2 Evidencia del modelo actual

| Hecho verificado | Evidencia |
|---|---|
| `Workshop` y `Dealership` son tablas separadas, cada una con `legalName`, `taxId @unique`, contacto, `isActive`, `status`, `claimedAt`, `deletedAt`. | `prisma/schema.prisma:214-249`, `:408-438` |
| El vínculo es 1:1 opcional: `Workshop.dealershipId String? @unique` ↔ `Dealership.workshop Workshop?`. | `schema.prisma:230,242,434`; diseño `dealership-service-center-technical-design.md` D-TL-1 |
| `taxId` es único **por tabla** y nullable. No hay unicidad cross-table. | `schema.prisma:218,412` |
| El CUIT se guarda en formatos distintos: create/update normalizan a dígitos, el seed usa CUIT con guiones. Un `@unique` sobre texto no detecta `30-72010031-5` vs `30720100315`. | `create-workshop.handler.ts:37`, `create-dealership.handler.ts:76`, `update-workshop.handler.ts`, `update-dealership.handler.ts:93`, `wizard-claim.handler.ts:317`; `seed.ts` (D-TL-8) |
| RBAC duplicado: `WorkshopRole`/`WorkshopRolePermission` y `DealershipRole`/`DealershipRolePermission`, ambos apuntando al mismo catálogo `Permission`. | `schema.prisma:282-298,396-406,440-456,502-512,377-394` |
| Matrices de permisos separadas: taller `owner/mechanic/employee`; concesionaria `owner/admin/seller`. | `seed.ts:1006-1157`; `workshops.constants.ts` |
| Contexto separado: `WORKSHOP` exige `WorkshopMember` activo; `DEALERSHIP` exige `DealershipMember` activo. El vínculo 1:1 no participa de la autorización. | `context-resolver.service.ts:90-147`; `current-context.interface.ts:13-52`; guards `workshop.guard.ts`, `dealership.guard.ts` |
| En el claim conjunto, el dueño recibe membresía en ambas entidades; es comportamiento del flujo de claim, no una regla de autorización derivada del vínculo. | `dealership-service-center-technical-design.md` D-TL-3/D-TL-4 |
| `Subscription` exige `workshopId`; no existe suscripción de concesionaria ni de organización. | `schema.prisma:643-657` |
| `Dealership` es referenciada por `VehicleOwnership`, `VehicleTransfer`, `VehicleMileage`, `VehicleAuditLog`; `Workshop` por `CareEpisode`, `Appointment`, `WorkOrder`, `Estimate`, `ServiceRecord`. | `schema.prisma:833-889`, `:1028-1084` |
| `Workshop` tiene auditoría administrativa (`WorkshopAuditLog`, con `contextType` string); `Dealership` no tiene equivalente. | `schema.prisma:303-320` |

---

## 2. Responsabilidades: Organization vs Workshop vs Dealership

| Concernimiento | Organization (objetivo) | Workshop | Dealership |
|---|---|---|---|
| Identidad legal / CUIT | **Dueña y única fuente** | Solo snapshot legacy durante la migración | Solo snapshot legacy durante la migración |
| Nombre comercial | Nombre legal + marca | Nombre operativo de la unidad | Nombre operativo de la unidad |
| Contrato / plan / billing | **Dueña** (decisión D-ORG-05) | Hoy es dueña de `Subscription` | No participa |
| Membresías y roles | Administración de la organización (decisión D-ORG-04) | `WorkshopMember` + `WorkshopRole` | `DealershipMember` + `DealershipRole` |
| Sucursales / ubicaciones | Puede administrar ubicaciones comunes (abierto) | `WorkshopBranch` | No tiene modelo de sucursales |
| Vehículos | **No los posee** (D-012/D-014: el vehículo es independiente) | Opera la atención (CareEpisode, mantenimiento) | Opera consignación, transferencia y ownership empresarial |
| Atención / historia clínica | No opera | **Dueña del proceso** de atención | Puede crear CareEpisode (`care-episode.create`) en su contexto |
| Invitaciones | Invitación de organización (abierto) | `WorkshopInvitation` | `DealershipInvitation` |
| Contexto activo | `ORGANIZATION` es una decisión abierta (D-ORG-10) | `WORKSHOP` | `DEALERSHIP` |
| Ciclo de vida | `active` / `suspended` (a definir) | `status`, `isActive`, `deletedAt` | `status`, `isActive`, `deletedAt` |
| Auditoría | A definir | `WorkshopAuditLog` | Sin audit log administrativo equivalente |

**Regla de diseño:** Organization agrupa legalmente y administra; no opera vehículos ni atenciones. Workshop y Dealership siguen siendo las unidades que operan y las que definen el contexto activo. Esto preserva D-004, D-009, D-012 y D-020.

---

## 3. Cardinalidades

### 3.1 Actual vs objetivo

| Relación | Actual | Objetivo B | Nota |
|---|---|---|---|
| Organization ↔ Workshop | No existe | **1:N** (una org tiene 0..N talleres; un taller pertenece a 1 org) | Supuesto a confirmar (D-ORG-03) |
| Organization ↔ Dealership | No existe | **1:N** (una org tiene 0..N concesionarias) | Ídem |
| Workshop ↔ Dealership | **1:1 opcional** (`Workshop.dealershipId @unique`) | Sin vínculo directo; ambas cuelgan de la misma org | Si se necesita relación comercial, definirla aparte (D-ORG-06) |
| User ↔ Organization | No existe | **N:M** vía `OrganizationMember` | Decisión D-ORG-04 |
| User ↔ Workshop / Dealership | N:M (membresías) | Se mantiene | Ya existe |
| Workshop ↔ WorkshopBranch | 1:N | 1:N | Sin cambio |
| Organization ↔ Subscription | No existe | A definir: 1:1 o 1:N | D-ORG-05 |
| Organization ↔ Permission | No existe | N:M vía roles (si se consolida RBAC) | D-ORG-09 |
| Vehicle ↔ Organization | No existe | **No es ownership.** A lo sumo referencia histórica/operativa | D-012/D-014 |

### 3.2 Qué se rompe del 1:1 Workshop ↔ Dealership

1. **Un dealership no puede tener más de un workshop vinculado** (`@unique` sobre `Workshop.dealershipId`). Un service center con dos bocas o dos talleres especializados no puede representarse sin duplicar la concesionaria.
2. **Un workshop no puede vincularse a más de un dealership** (campo escalar). Si un taller atiende a dos concesionarias, no hay lugar en el modelo.
3. **El claim conjunto asume un único taller** por invitación de concesionaria (`WizardClaimDto.workshop?` singular, una sola transacción, un solo mail combinado).
4. **`hasOwnWorkshop`** se deriva de la existencia de un único `dealership.workshop`; con N talleres pasa a ser "tiene al menos uno" o una lista.
5. **Listeners de mail** usan guards `workshop.dealershipId != null` para no duplicar correos; con N talleres el guard booleano no alcanza.
6. **Seed** vincula pares por `taxId`; el `@unique` haría fallar el seed si un workshop quedara vinculado a otra concesionaria.
7. **Contratos de administración** exponen `workshop` singular (`DealershipDetailAdminResponseDto`).
8. **La semántica del vínculo no es autoritativa**: hoy no otorga permisos cruzados. Cualquier cambio a Organization no debe convertir automáticamente membresía de org en autorización sobre todas las unidades (D-004/D-020).

### 3.3 Dónde sí hay N:M (y dónde no)

- **N:M:** usuario ↔ organización (membership), usuario ↔ unidad (membresías existentes), organización ↔ permisos (vía roles).
- **No N:M:** organización ↔ unidad. Una unidad operativa debería pertenecer a **una** organización (tenant claro para datos y auditoría). Si un workshop puede operar para varias organizaciones, eso es una relación comercial, no pertenencia.
- **No N:M:** vehículo ↔ organización como ownership. El vehículo es independiente; las relaciones son históricas vía atenciones, ownership o transferencias.

---

## 4. Dedupe por CUIT

### 4.1 Problema actual

- `workshops.tax_id` y `dealerships.tax_id` son únicos **cada uno en su tabla**, no entre sí: la misma persona jurídica puede existir una vez como taller y otra como concesionaria.
- Ambos son nullable: varios registros sin CUIT son válidos y no se detectan como duplicados.
- El `@unique` compara texto crudo: `30-72010031-5` y `30720100315` pueden coexistir incluso dentro de la misma tabla.
- No toda escritura normaliza (el seed inserta con guiones; algunos handlers normalizan).

### 4.2 Objetivo

- `Organization.taxId` normalizado (solo dígitos), **único cuando no es null** (índice único parcial).
- `Workshop` y `Dealership` dejan de ser dueños del CUIT; durante la transición mantienen el campo legacy como snapshot de solo lectura.
- La validación de CUIT argentino ya existe (`is-valid-tax-id.ts`, módulo 11) y debería aplicarse al dato canónico.

### 4.3 Detección (dry-run, sin escritura)

Comparar por CUIT normalizado entre ambas tablas, incluyendo soft-deleted:

```sql
select 'workshop' as kind, id, name, legal_name, tax_id,
       regexp_replace(tax_id, '\D', '', 'g') as tax_norm
from workshops
where tax_id is not null
union all
select 'dealership', id, name, legal_name, tax_id,
       regexp_replace(tax_id, '\D', '', 'g')
from dealerships
where tax_id is not null
order by tax_norm;
```

Casos a resolver por separado:

| Caso | Regla propuesta |
|---|---|
| Par workshop–dealership ya vinculado 1:1 y mismo CUIT | Un solo Organization; alta confianza. |
| Mismo CUIT, sin vínculo, sin conflicto de nombre | Candidato a merge; requiere confirmación humana. |
| Mismo CUIT, distinto `legalName` | No auto-merge: reportar a PM/legal. |
| Mismo CUIT dentro de la misma tabla (variantes de formato) | Normalizar y elegir registro canónico antes de crear índices. |
| `taxId` null | Un Organization por entidad, marcada `needsReview`; nunca agrupar nulls entre sí. |
| Entidad soft-deleted | No merge automático con activa; revisar historial. |
| CUIT inválido (módulo 11) | No usar para dedupe; marcar para corrección. |

### 4.4 Política recomendada

Para el volumen del piloto: **detección automática + merge manual curado** (no auto-merge en la migración). Un merge incorrecto es difícil de revertir y afecta datos históricos. El auto-merge solo podría aceptarse en el caso 1:1 ya vinculado y con CUIT idéntico normalizado (D-ORG-07).

---

## 5. Camino de migración C+ → B

**Principios:** aditivo, reversible, con dual-write, flag por fase y cero cambios al piloto. Ninguna fase destructiva antes de terminar el piloto y contar con backup/restore verificado (runbook existente).

| Fase | Qué se hace | Qué cambia en producción | Criterio de salida |
|---|---|---|---|
| **0. Hoy (piloto)** | Solo este diseño y las decisiones de §8 | Nada | Decisiones D-ORG-01..05 resueltas o explícitamente diferidas |
| **1. Higiene de datos** | Reporte de CUIT normalizados y duplicados; normalizar datos existentes en una migración controlada | Solo datos de CUIT (sin tablas nuevas) | Reporte aprobado; cero duplicados no explicados |
| **2. Shadow schema** | Crear `organizations`; agregar `organization_id` nullable a `workshops` y `dealerships`; backfill idempotente. Mantener `tax_id` y `dealership_id` legacy | Migración aditiva; el código no lee `organization_id` | Backfill verificado y reconciliado; rollback = ignorar columnas |
| **3. Dual-write + shadow read** | Altas admin crean/recuperan Organization por CUIT; queries de administración calculan org en paralelo y comparan | Escrituras duplicadas detrás de flag | Reconciliación sin diferencias durante N ciclos |
| **4. Cutover de contratos** | Alta admin exige/organiza por Organization; claim conjunto pasa a operar por org; `/auth/me` agrega `organizationMemberships` (aditivo); evaluar `Subscription.organizationId` | Cambios aditivos de API + flag de lectura | Frontend adaptado; contrato anterior deprecado y documentado |
| **5. Consolidación** | Eliminar `workshops.dealership_id`; retirar `tax_id`/datos legales de unidades (o dejarlos read-only); consolidar RBAC si se decidió | Migración destructiva | Piloto terminado, backup/restore probado, aceptación escrita |

**Detalle del backfill de la Fase 2 (idempotente, dry-run primero):**

1. Por cada par `workshop.dealershipId = dealership.id`: crear una Organization (datos canónicos según D-ORG-01).
2. Por cada entidad restante: agrupar por CUIT normalizado; crear una Organization por grupo; conflictos → `needsReview`.
3. Entidades sin CUIT: una Organization cada una, `needsReview`.
4. Setear `organization_id` en ambos lados; nunca borrar filas.
5. Reporte: org creadas, entidades asignadas, conflictos, huérfanos.

**Qué se preserva del piloto:** `CareEpisode.workshopId`, `VehicleOwnership.dealershipId`, `VehicleTransfer.from/toDealershipId`, invitaciones, membresías, roles, datos históricos y todos los endpoints actuales. La migración no toca el dominio de atención ni el de vehículos en fases 1–4.

---

## 6. Datos existentes reutilizados y backfill necesario

| Dato | Se reutiliza | Backfill |
|---|---|---|
| `Workshop.taxId`, `legalName`, `name`, contacto | Sí, para poblar Organization | Normalizar CUIT; resolver conflictos |
| `Dealership.taxId`, `legalName`, `name`, contacto | Sí | Ídem |
| `Workshop.dealershipId` | Sí: señal fuerte de "misma org" | Crear org compartida por par |
| `Subscription.workshopId` | Fuente del billing actual | Copiar a `organization_id` (si D-ORG-05 lo define) |
| `WorkshopMember` / `DealershipMember` | Sí: membresías de unidad | No se convierten automáticamente en `OrganizationMember` |
| `WorkshopRole` / `DealershipRole` + permisos | Sí | Solo si se consolida RBAC: mapear por código y permisos |
| `WorkshopInvitation` / `DealershipInvitation` | Sí | Sin cambio (siguen siendo de unidad) |
| `WorkshopAuditLog.contextType` | String existente | Sin backfill |
| `VehicleOwnership`, `VehicleTransfer`, `CareEpisode` | No se tocan | Opcional: `organizationId` denormalizado en una fase posterior (D-ORG-11) |
| `WorkshopBranch` | Sí | Sin cambio |

**No backfillear:** passwords, tokens, refresh sessions, invitaciones pendientes, datos de vehículos ni historial clínico.

---

## 7. Triggers de negocio que justificarían implementarlo

No implementar por estética ni por "podría servir para Fleet". Señales concretas:

1. **Cliente real con concesionaria + service center** que pide administración unificada (un solo dueño, un solo equipo, una sola factura) y hoy requiere dos membresías/contextos.
2. **Segunda unidad operativa de la misma persona jurídica** (segundo taller, segunda boca, taller + concesionaria) que no entra en el 1:1.
3. **Billing consolidado**: un contrato/plan debe cubrir varias unidades; hoy `Subscription` cuelga de un `Workshop`.
4. **Cliente empresarial/Fleet** que exige contrato, facturación y reportes a nivel organización (no por taller).
5. **Requisito legal/contractual** de identificar al tenant como persona jurídica (CUIT) para tratamiento de datos, DPA o auditoría.
6. **Integración externa** (API partner, aseguradora, importador) que necesita una identidad organizacional estable por CUIT.
7. **Costo operativo medible**: soporte recurrente por onboarding duplicado o pedidos de "unir estas dos cuentas".
8. **Necesidad de RBAC común** entre taller y concesionaria que no se resuelve razonablemente con helpers compartidos dentro de C+.

**No son triggers:** la duplicación de tablas de roles por sí sola (se puede mitigar en C+), la existencia de Fleet en el roadmap, ni la posibilidad futura de holdings multi-sociedad.

---

## 8. Decisiones abiertas

> Marcadas, no resueltas. Ninguna se implementa sin decisión registrada.

| ID | Pregunta | Qué sabemos | Qué falta | Decide |
|---|---|---|---|---|
| **D-ORG-01** | ¿Qué define exactamente a Organization: persona jurídica por CUIT, tenant comercial, o workspace? ¿C+ y B significan lo que asume este documento? | El roadmap la lista como fundación (F-003) y ADR-004 usa "Workspace" para navegación | Definición formal y nomenclatura | PM + TL |
| **D-ORG-02** | ¿Una Organization puede tener más de un CUIT (holding, varias sociedades)? | Hoy cada entidad tiene un CUIT único por tabla | Si el tenant legal es uno o varios | PM + legal |
| **D-ORG-03** | ¿Toda unidad pertenece exactamente a una Organization? | El diseño asume 1:N | Confirmar; define constraints |
| **D-ORG-04** | ¿Hay membresía/rol a nivel Organization además de las membresías de unidad? ¿Cómo se combina con Active Context? | Hoy solo existen membresías de unidad | Modelo `OrganizationMember`/`OrganizationRole` y su relación con guards | TL + Security |
| **D-ORG-05** | ¿Subscription/plan/billing va a Organization o a la unidad? | Hoy `Subscription.workshopId` es obligatorio | Nivel de billing y reporting | PM |
| **D-ORG-06** | ¿Qué pasa con `Workshop.dealershipId`? ¿Se elimina o queda como relación comercial N:M? | Hoy es 1:1 declarativo y no autoritativo | Semántica futura | TL + PM |
| **D-ORG-07** | ¿Auto-merge por CUIT o curaduría manual? ¿Qué hacer con CUIT null/inválidos/soft-deleted? | Hay casos de formatos mixtos | Política de dedupe | DB-TL + PM |
| **D-ORG-08** | ¿Se impone CUIT normalizado + validación módulo 11 + unique parcial en DB? | Existe validador en código | Aceptación de migración de datos |
| **D-ORG-09** | ¿Se consolidan `WorkshopRole`/`DealershipRole` en un modelo único? ¿Dónde? | Casi todo el catálogo `Permission` ya es compartido | Modelo de roles y scopes (F-08) | TL + Security |
| **D-ORG-10** | ¿`ORGANIZATION` pasa a ser un Active Context o queda solo como concepto administrativo? | Hoy hay cuatro contextos; D-004/D-020 exigen no degradar contexto | Si se agrega contexto y cómo autoriza | TL + PM |
| **D-ORG-11** | ¿Se denormaliza `organizationId` en CareEpisode, Ownership, Transfer, Mileage? | Hoy cada tabla apunta a la unidad | Costo/beneficio de join vs columna |
| **D-ORG-12** | ¿El service center con CUIT distinto al de la concesionaria es la misma persona jurídica? | El seed los crea con CUIT diferentes y los vincula 1:1 | Dato real del cliente piloto | PM + legal |

---

## 9. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Merge incorrecto de dos personas jurídicas distintas | Alto (datos históricos irreversibles) | Curaduría manual + dry-run + backup; nunca borrar entidades |
| Membresía de Organization se interpreta como autorización sobre todas las unidades | Alto (fuga cross-tenant) | Mantener autorización por contexto/unidad; regla explícita en D-ORG-04 |
| Romper el piloto con una migración prematura | Alto | No tocar producción durante el piloto; fases con flags |
| Doble billing o pérdida de suscripción al mover a Organization | Medio-Alto | Dual-write y reconciliación antes del cutover |
| Formatos de CUIT impiden dedupe | Medio | Normalización en Fase 1 |
| Consolidación de RBAC cambia permisos efectivos | Medio-Alto | Mapeo por código + tests de autorización por rol |
| Contract break en `/auth/me` o admin APIs | Medio | Cambios aditivos; deprecación documentada |
| Seed divergente del schema | Medio | Actualizar seed en la misma fase que el schema |

---

## 10. Criterio de salida de P1-02

- [x] Responsabilidades documentadas.
- [x] Cardinalidades actuales y futuras documentadas, incluyendo qué rompe el 1:1.
- [x] Dedupe por CUIT con casos y política recomendada.
- [x] Camino de migración por fases.
- [x] Datos reutilizados y backfill.
- [x] Triggers de negocio.
- [x] Decisiones abiertas marcadas.
- [x] Ningún cambio de código, schema, migración ni base de datos.
