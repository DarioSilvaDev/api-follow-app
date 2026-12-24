# Documento de contrato — P1-07 (Customer)

> **Fecha:** 2026-12-23
> **Estado:** Cerrado como documentación de contrato. No se crea entidad `Customer` ni se modifica `prisma/schema.prisma`.
> **Origen:** Reevaluación de P1-07 del plan 08 (`docs/plans/08-mvp-pilot-hardening-plan.md`) tras inspección de código real y contexto funcional del taller (propietario sin cuenta, contacto ingresado en mostrador, flujo de reclamo del vehículo).

---

## 1. Decisión

**No crear la entidad `Customer` en esta etapa.** El modelo actual ya permite identificar al propietario del vehículo antes de que tenga una cuenta en Autentia, sin duplicar información ni convertir P1-07 en un CRM prematuro.

La entidad `VehicleOwnerContact` (ya existente y poblada en el piloto) cumple la función de contacto comercial del propietario. `customerId` en `Appointment`, `WorkOrder` y `Estimate` cumple la función de identificación del titular al momento de crear el registro.

---

## 2. Modelo actual (verificado en código)

### 2.1 Contacto del propietario: `VehicleOwnerContact`

| Campo | Línea `schema.prisma` | Significado |
|---|---|---|
| `vehicleId` | 1524 | Vehículo al que pertenece el contacto |
| `ownershipId` | 1528 | Período de propiedad vigente (opcional; `null` si alta desde taller sin titular) |
| `phoneE164` | 1529 | Celular canónico del propietario |
| `phoneAreaCode` / `phoneNationalNumber` | 1530-1531 | Partes del número |
| `status` | 1532 | `available` / `unavailable` |
| `source` | 1533 | `"workshop_counter"` (capturado en mostrador del taller) |
| `recordedByMemberId` | 1534 | Miembro del taller que ingresó el dato |
| `isActive` | 1535 | Solo uno activo por vehículo (historial de correcciones) |
| `lastConfirmedAt` | 1538 | Última confirmación explícita del taller |

**Relaciones:** FK directa a `Vehicle` (`onDelete: Restrict`, `:1541`) y FK opcional a `VehicleOwnership` (`onDelete: SetNull`, `:1542`).

### 2.2 `customerId` en atenciones

| Modelo | Línea `schema.prisma` | Tipo | Relación |
|---|---|---|---|
| `Appointment` | 998 | `String` NOT NULL | `customer User` (`onDelete: Cascade`, `:1012`) |
| `WorkOrder` | 1120 | `String` NOT NULL | `customer User` (`:1140`) |
| `Estimate` | 1205 | `String` NOT NULL | `customer User` (`:1222`) |

Todos con `@@index([customerId])`.

**Semántica desde P0-06 (`src/modules/maintenance/utils/vehicle-customer.ts`):**
- `customerId` = titular activo del vehículo al crear el registro (`VehicleOwnership` con `endsAt = null` y `userId` no nulo).
- Desempate: `startsAt desc`, luego `id asc`.
- **Fallback explícito:** si no hay titular usuario (sin ownership, o titular concesionaria con `userId = null`), se usa el `userId` del miembro del taller que ejecuta la operación (staff). Esto no significa que el staff sea el cliente; es el único `User` válido disponible mientras `customerId` siga siendo FK a `User`.
- Documentado como limitación conocida (P1-07).

### 2.3 Flujo de reclamo del vehículo

- `VehicleClaimInvite.ownerPhone` (`schema.prisma:1593`) se resuelve desde `VehicleOwnerContact` del vehículo (`src/modules/vehicle-claims/commands/create-claim-invite/create-claim-invite.handler.ts:493-505`, `resolveOwnerPhone`).
- Al reclamar, `CommitClaimHandler` crea `VehicleOwnership` con `userId = claimantUserId` y `acquiredByClaimInviteId`. No toca `customerId` de citas, órdenes de trabajo ni presupuestos previos.
- El `whatsappUrl` del reclamo se construye con `VehicleOwnerContact.phoneE164`, no con notas internas.

---

## 3. Respuestas a las preguntas funcionales

### 3.1 ¿Es `customerId` obligatorio u opcional?

**Obligatorio en los tres modelos** (`NOT NULL` en Prisma).

### 3.2 ¿Qué representa funcionalmente?

El titular activo del vehículo al momento de crear la atención / OT / presupuesto. No representa al responsable que llevó el auto ni al contacto de WhatsApp.

### 3.3 ¿Qué consumidores dependen de él?

**Backend:**
- DTOs de respuesta: `AppointmentResponseDto`, `WorkOrderResponseDto`, `EstimateResponseDto`.
- Evento `AppointmentCreatedEvent`.
- Repositorios Prisma en `createAppointment`, `createWorkOrder`, `createEstimate`.
- `convert-estimate` copia `customerId` del `Estimate` al `WorkOrder`.
- Filtro opcional `?customerId=` en `list-appointments` y `list-work-orders`.

**Frontend (`web-follow-app`):** No existe consumo de `customerId` hoy (solo `customerComplaint`/`customerNotes` del check-in, texto libre).

### 3.4 ¿Autorización, filtrado, reportes o solo identificación?

- **Identificación del cliente:** Sí, propósito principal.
- **Autorización:** No. La autorización de acceso a vehículo usa `VehicleAccess` / `assertVehicleAccess`.
- **Filtrado:** Sí, opcional en listados de citas y OT.
- **Reportes:** Puede usarse, pero no hay consumidor de reportes implementado que dependa exclusivamente de él.

### 3.5 Historial antes del reclamo

- Una atención con propietario sin cuenta queda con `customerId` = titular activo o fallback staff.
- El reclamo posterior **no modifica** `customerId` de operaciones previas.
- El historial del vehículo se consulta por `vehicleId`, no por `customerId`. Citas, OT, presupuestos y `CareEpisode` tienen `vehicleId` indexado.

---

## 4. Separación propietario vs responsable

**Confirmado: la Nota interna permanece independiente de cualquier entidad de cliente.**

- `CareEpisode.internalNotes` (`schema.prisma:1045`): texto libre privado del taller. Puede incluir el responsable que llevó el vehículo. Nunca se expone al propietario.
- `CareEpisode.customerComplaint` / `customerNotes` (`:1043-1044`): campos del cliente visible en la atención.
- `VehicleOwnerContact.phoneE164`: contacto del propietario para el canal de reclamo WhatsApp.
- No hay confusión: `internalNotes` = notas internas del taller; `VehicleOwnerContact` = propietario para reclamo.

---

## 5. Alternativas evaluadas y descartadas

| Alternativa | Veredicto | Motivo |
|---|---|---|
| `Customer` independiente de `User`, vinculación opcional | **Descartado** | Duplica `VehicleOwnerContact`; requiere migración + backfill + cambiar contrato de 3 tablas; CRM prematuro. |
| `VehicleOwnership` como fuente de identificación del cliente | **Descartado como entidad nueva** | Ya existe y se usa; no almacena teléfono ni nombre del propietario. No es entidad de contacto comercial. |
| Mantener modelo actual + resolver mediante reclamo del vehículo | **Aceptado** | Es el estado actual, funciona y no requiere cambios de schema. |

---

## 6. Contrato final (sin cambios de código)

1. `VehicleOwnerContact` es la entidad de contacto del propietario (teléfono, taller, miembro que registró). No exige `User`.
2. `customerId` en `Appointment`, `WorkOrder`, `Estimate` = titular activo del vehículo al crear; fallback documentado al staff si no hay titular usuario.
3. El reclamo del vehículo crea `VehicleOwnership` con `userId = claimantUserId`; no modifica atenciones históricas.
4. `CareEpisode.internalNotes` es privada del taller; nunca se expone al propietario ni se usa para el WhatsApp de reclamo.
5. Historial de atenciones consultable por `vehicleId`.

---

## 7. Queda fuera de este documento (post-piloto)

Si el producto decide un perfil de cliente reutilizable entre vehículos del mismo taller, ese trabajo es una entidad `Customer` tenant-scoped con backfill, endpoints de alta/listado y migración de `customerId`. No bloquea el piloto y no forma parte de esta wave.

---

## 8. Cierre de la wave P1

Con este documento, la wave P1 del plan 08 queda completa:

| Tarea | Estado | Commit |
|---|---|---|
| P1-01 Spike RLS tenant | ✅ Hecho | `977a012` |
| P1-02 Diseño Organization | ✅ Hecho | `aa35309` |
| P1-03 Consolidar autorización | ✅ Hecho | `ff6fa77` |
| P1-04 ARCHITECTURE.md | ✅ Hecho | `5583504` |
| P1-05 Índice kilometraje | ✅ Hecho | `bb0da50` |
| P1-06 Constraints compuestas tenant | ✅ Hecho | `bb0da50` |
| P1-07 Customer | ✅ Cerrado como documentación | Este documento |
| P1-08 Billing gate | ✅ Hecho | `5583504` |
| P1-09 Caché compartida | ✅ Hecho | `5583504` |
| P1-10 Miembro↔sucursal | ✅ Hecho | `d8dc619` |
| P1-11 Auditar auto-asociación | ✅ Hecho | `553a595` |
| Permiso dedicado VIN (recomendación aprobada) | ✅ Hecho | `bdc597b` |

**Verificación final:** suite backend 223 suites / 2041 tests verdes, `tsc` de producción OK.

---

## 9. Siguientes pasos recomendados

1. **Desplegar a staging** las migraciones nuevas (`20261221120000`, `20261221130000`, `20261222120000`, `20261222130000`) tras backup.
2. **Ejecutar `npm run db:seed`** en staging para activar el permiso `admin.maintenance.list` y el permiso `dealership.vehicle.vin.correct`.
3. **Ejecutar el smoke E2E del journey** (`docs/plans/pilot-e2e-smoke.md`) contra staging: login → check-in → cierre → invite → reclamo → historial.
4. **Completar G0/G4** (runbook, go/no-go, métricas) antes de invitar talleres reales.
