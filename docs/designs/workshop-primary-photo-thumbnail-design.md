# Propuesta de diseño: miniatura de la foto principal del vehículo en el listado de atenciones del taller

> **Autor:** Backend Tech Lead — HCDV (análisis) / Frontend — HCDV (contexto de producto)
> **Fecha:** 2026-11-28
> **Basado en:** pedido del usuario en `web-follow-app` (tab **Resumen** de `Mi taller`), D-024 A1.1/A1.4, D-048, D-019 y el contrato F-023.
> **Estado:** **IMPLEMENTADA (2026-11-28)** — aprobada y registrada como **D-213** en `DECISION-REGISTER.md`. El contrato aditivo `vehicle.primaryPhoto` ya está aplicado en el backend.
> **Registro sugerido:** nueva decisión **D-213** (o, si se prefiere, *D-024 Amendment 4* — aclaración de alcance).

---

## 0. Resumen ejecutivo

La captura aprobada para el tab **Resumen** de `/workshops/[id]` muestra la tabla "Atenciones recientes" con una **miniatura de la foto principal del vehículo**. El frontend implementó el fallback con el endpoint existente `GET /vehicles/:id/photos?signed=true`, pero un miembro con **solo membresía de taller** recibe **403**.

Ese 403 es **correcto según las decisiones vigentes**: `/vehicles/*` está en modo estricto hasta D-019. La brecha no es un bug de autorización, sino una limitación de producto/contrato.

**Propuesta:** enriquecer `GET /api/care-episodes` con un campo aditivo y opt-in `data[].vehicle.primaryPhoto = { url, expiresAt } | null` cuando se pide `?signed=true`. La autoridad es el **episodio del workshop activo + membresía activa + permiso `care-episode.list`**, no el acceso al vehículo. Sin `?signed=true` el contrato queda intacto. Sin cambios de DB, seed, permisos ni guards.

---

## 1. Contexto y hallazgo: por qué el 403 es correcto

| Fuente | Contenido relevante |
|---|---|
| `DECISION-REGISTER.md:1142` (D-024 A1.1) | La membership de taller requiere **asociación vehículo↔taller**; evita "cualquier miembro puede leer cualquier vehículo". |
| `DECISION-REGISTER.md:1145` (D-024 A1.4) | `/vehicles/*` (**findOne, photos, documents, history, grantAccess**) usa modo **estricto**: ownership / `VehicleAccess` / super_admin, **sin membership**, "comportamiento idéntico al actual hasta D-019". |
| `DECISION-REGISTER.md:2277,2288-2290` (D-048) | Solo los *writes* pasan a `assertVehicleOwned`; los *reads* se mantienen con `assertVehicleAccess`. Se define el patrón aditivo `?signed=true`. |
| `vehicles.controller.ts:145-155,375` | `assertVehicleAccess` delega a `assertOwnershipOrSharedAccess`; el `ctx` solo agrega la rama DEALERSHIP titular, nunca WORKSHOP. |
| `vehicle-access.service.ts:475-490,491-519` | Modo estricto sin rama WORKSHOP; `assertWorkshopVehicleAccess` SÍ resuelve asociación vía appointments / work_orders / estimates / service_records / **care_episodes** (con reglas de `cancelled`). |
| `DECISION-REGISTER.md:848-879` (D-019) | `ACCEPTED`, pero con recomendación **provisional**: "requiere aprobación antes de convertirse en contrato definitivo". No habilita media del vehículo al taller. |
| `get-care-episode.handler.ts:247-258` | El miembro activo del **mismo** workshop sí puede leer el episodio (y su vehículo básico). Esa es la frontera ya aceptada. |
| `list-care-episodes.handler.ts:155-188` | El `select` de fase 2 trae patente/marca/modelo/versión, **pero no fotos**. |

**Conclusión:** mantener el 403 en `GET /vehicles/:id/photos` para personal sin ownership/shared access. No relajar `assertVehicleAccess`.

**Aclaración sobre `source='owner'`:** los episodios con `workshop_id = null` **no aparecen** en `GET /care-episodes` ni en la cola de verificaciones (el listado filtra por `workshopId` del contexto; la creación owner es XOR `workshopId`/`workshopName`). Los episodios owner que sí aparecen tienen el `workshopId` del taller y entran en la propuesta **sin distinción por `source`**.

---

## 2. Decisión propuesta (D-213)

**Decisión:** agregar, de forma **aditiva y opt-in**, `data[].vehicle.primaryPhoto` a `GET /api/care-episodes` cuando se solicite `?signed=true`.

- La foto se selecciona del vehículo del episodio y se firma en el handler de `care-episodes`.
- La autoridad es el **episodio del workshop activo**, no el acceso genérico al vehículo.
- No se exponen galería, documentos, adjuntos del episodio ni la clave de storage.

**Razón:** reutiliza la proyección por episodio ya aceptada para el detalle (S1) y la cola de verificaciones; preserva D-024 A1.4, D-048 y D-019; reduce N requests firmadas desde el front a una sola.

**Trade-offs:** hasta `limit` firmas por request (5 en esta pantalla, máx. 100); TTL `SIGNED_URL_EXPIRES_SECONDS` (default 3600 s); el consumidor debe refrescar antes del vencimiento. La miniatura es la foto que cargó el dueño, no evidencia del servicio.

**Impacto:** sin migración de schema, sin permisos nuevos, sin seed, sin cambios de guards ni de `assertVehicleAccess`.

### Implementación sugerida (a alto nivel, para delegar)

1. `care-episodes.controller.ts:261-282`: aceptar `@Query('signed')` y pasar `signed === 'true'` al handler (mismo patrón que `vehicles.controller.ts:371`). Guards y `@Permissions('care-episode.list')` **sin cambios**; `WorkshopOnlyGuard` sigue corriendo antes que `PermissionsGuard`.
2. `list-care-episodes.handler.ts:155-188`: en la fase 2 agregar solo `vehicle.photos` con `orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }], take: 1` (espejo de `list-photos.handler.ts:16-19`; cubre datos legacy sin `isPrimary`). **No** agregar documents ni attachments ni el array completo de fotos.
3. Si `signed && photo`: `storage.getSignedUrl(photo.key)` y `expiresAt = new Date(Date.now() + envs.SIGNED_URL_EXPIRES_SECONDS * 1000)` (patrón de `get-care-episode.handler.ts:169-174` y `storage-r2.service.ts:111-123`). El `where: { workshopId }` existente ya limita los vehículos; la paginación acota las firmas. `StorageR2Service` es global, no hace falta tocar `care-episodes.module.ts`.
4. **No reutilizar `PhotoResponseDto`**: expone `key`. El campo nuevo expone solo `url` + `expiresAt`.

---

## 3. Contrato propuesto

```http
GET /api/care-episodes?page=1&limit=5&q=ABC&signed=true
X-Context-Type: WORKSHOP
X-Context-Id: <workshopId>
```

```ts
// CareEpisodeListItem (aditivo)
vehicle: {
  licensePlate: string;
  brand: string | null;
  model: string | null;
  manufactureYear: number | null;
  primaryPhoto?: {            // AUSENTE si no se envía ?signed=true
    url: string;              // HTTPS presignada
    expiresAt: string;        // ISO 8601 UTC
  } | null;                   // null = el vehículo no tiene fotos
}
```

- **Sin `?signed=true`:** el campo no se emite (contrato F-023 intacto, mismo criterio que D-048 en `DECISION-REGISTER.md:2289`).
- **Con `?signed=true`:** `null` cuando no hay foto; objeto cuando hay. Nunca `key`, `id`, `caption`, `isPrimary` ni el resto de la galería.
- `expiresAt = now + SIGNED_URL_EXPIRES_SECONDS * 1000`, calculado por ítem como en el detalle de episodio.
- `source='workshop'` y `source='owner'` con `workshopId` del contexto: **mismo shape**, sin lógica por `source`.

### Comportamiento esperado del frontend

- Usar `url` solo mientras `Date.now() < Date.parse(expiresAt) - margen (30-60 s)`.
- `staleTime` por debajo del TTL o invalidación preventiva; **nunca re-firmar en el cliente** ni volver a `vehicleApi.listPhotos` para esta tabla.
- Si `primaryPhoto == null` o la imagen falla (404/403), mantener el fallback `CarFront`.
- No loguear la URL firmada: es un capability temporal.

---

## 4. Alternativas descartadas

| Opción | Motivo del descarte |
|---|---|
| Usar `care_episode_attachments` (fotos de evidencia) | No es la "foto principal del vehículo" pedida; suele ser opcional (D-170/D-177) y puede contener **más PII** (VIN, odómetro, documentos). Ya están disponibles en `GET /care-episodes/:id?signed=true`. |
| Ampliar `assertVehicleAccess` en `/vehicles/*` | Contradice D-024 A1.4, D-048 y la recomendación provisional de D-019; habilitaría la galería completa. |
| Proxy en `/workshops/:id` o endpoint derivado nuevo | Duplica contrato y autorización; no hay endpoint existente apropiado (`/workshops/:id` es configuración, `verifications` es la cola). |

---

## 5. Texto propuesto para el DECISION-REGISTER (no aplicado)

> ## D-213 — Miniatura de la foto principal del vehículo en el listado de atenciones del taller
>
> **Fecha:** 2026-11-28 · **Estado:** PROPOSED · **Tipo:** Product / API / Security
>
> **Problema:** la vista "Resumen" del taller requiere la miniatura de la foto principal del vehículo. `GET /vehicles/:id/photos` responde 403 al personal con solo membresía de taller (D-024 A1.4, D-048), por lo que la UI degrada a placeholder.
>
> **Decisión:** `GET /api/care-episodes?signed=true` emite de forma aditiva `data[].vehicle.primaryPhoto = { url, expiresAt } | null`, solo para episodios con `workshopId` igual al taller activo, con membresía activa y permiso `care-episode.list`. Sin `?signed=true` el campo no se emite. Se firma **una sola foto** del vehículo (primaria, o primera por `createdAt`); **no** se exponen galería, documentos, adjuntos del episodio ni la key de storage. La autoridad es el episodio, no `assertVehicleAccess`.
>
> **Razón:** preserva el modo estricto de `/vehicles/*`, no adopta la semántica pendiente de D-019 y reutiliza la proyección por episodio ya aceptada en S1 y en la cola de verificaciones. Evita N requests firmadas desde el frontend y mantiene la frontera de seguridad en el backend.
>
> **Alternativas descartadas:** (B) usar `care_episode_attachments` — no representa la foto principal, es opcional y puede contener más PII; (C) ampliar `assertVehicleAccess` en `/vehicles/*` — contradice D-024 A1.4, D-048 y la recomendación provisional de D-019; (D) endpoint en `/workshops/:id` — duplica contrato y autorización.
>
> **Trade-offs:** hasta `limit` firmas por página; URLs con TTL `SIGNED_URL_EXPIRES_SECONDS`; el consumidor debe refrescar antes del vencimiento. La miniatura es la foto cargada por el dueño, no evidencia del servicio.
>
> **Impacto:** sin cambios de DB, seed, permisos ni guards. Actualizar `docs/designs/care-episode-list-technical-design.md` y el tipo `CareEpisodeListItem` del frontend. Queda explícito que **no** modifica D-024 A1.4 ni resuelve D-019.

Si se prefiere enmienda antes que decisión nueva: **"D-024 Amendment 4 — Aclaración de alcance: la proyección de miniaturas en `care-episodes` se autoriza por episodio y no constituye acceso a `/vehicles/*`"**, con el mismo texto operativo. Se recomienda la decisión nueva para no cargar más D-024.

---

## 6. Riesgos y tests que deben acompañar la implementación

1. **Controller** (`care-episodes.controller.spec.ts`): hoy no hay tests de guard para `list`. Agregar que lleva `WorkshopOnlyGuard` **antes** que `PermissionsGuard`, `@Permissions('care-episode.list')` y que reenvía `signed`.
2. **Autorización:** 403 con contexto PERSONAL/DEALERSHIP/PLATFORM; 403 con usuario sin membresía o membresía inactiva; 403 para `employee` sin permiso; 200 para owner/mechanic del mismo taller; episodio de otro taller **ausente** en `data`. Ningún test debe pasar con `assertVehicleAccess` relajado.
3. **Handler** (`list-care-episodes.handler.spec.ts`): `select` con `photos` (`take: 1`, `isPrimary desc`); no incluye `documents`/`attachments`; sin `signed` no llama a storage; con `signed` y sin foto no llama; con foto llama una vez por ítem con la key correcta; `expiresAt = now + TTL`; `q`, `meta` y orden D-070 intactos; ítem `source='owner'` incluido.
4. **DTO/contrato:** `primaryPhoto` ausente por defecto; `null` con `signed=true` sin foto; nunca `key`/`id`/`caption`/galería. Actualizar `CareEpisodeListItem` en el frontend.
5. **Signed URLs:** mock de `StorageR2Service` como en `get-care-episode.handler.spec.ts`; verificar `getSignedUrl` con `envs.SIGNED_URL_EXPIRES_SECONDS`. Si storage falla, propagar el error (igual que `vehicles.controller.ts:377-386`), no silenciar.
6. **Regresión:** los tests de D-048 en `vehicles.controller.spec.ts` siguen verificando 403 para el miembro de taller en `/vehicles/:id/photos`; `vehicle-access.service.spec.ts` conserva la pata `care_episodes` del UNION sin cambios. El fallback `CarFront` del front se mantiene.

---

## 7. Estado y siguiente paso

- **Aprobación:** **D-213 ACCEPTED** (2026-11-28) — ver `DECISION-REGISTER.md`.
- **Implementado en ambos repos:** backend (controller + handler + tests) y frontend (`CareEpisodeListItem.primaryPhoto`, `listCareEpisodes({ signed: true })` y `workshop-overview-section.tsx` sin `vehicleApi.listPhotos` por fila, con fallback por vencimiento/error).
- Originalmente este documento no proponía modificar `DECISION-REGISTER.md` ni código; tras la aprobación, **D-213 quedó registrado y el contrato implementado** en este repositorio (sin tocar `/vehicles/*`).
