# Caché de permisos: alcance in-process y decisión de store compartido

> P1-09 (F-11). Fecha: 2026-12-21. Estado: **decisión tomada, sin cambios de infraestructura**.

## Contexto

`PermissionCache` (`src/common/cache/permission-cache.ts`) guarda permisos
resueltos por `(usuario, scope)` sobre `TtlLruCache`: máximo 5.000 entradas, TTL de
5 minutos, evicción LRU. `PermissionResolver` la lee/escribe y
`RoleCacheInvalidator` la invalida cuando cambian los permisos de un rol.

La caché vive **en el proceso**. Cada instancia del API tiene su propia copia.

## Evaluación: ¿hay más de una instancia?

Evidencia disponible en el repositorio:

- No hay manifiesto de despliegue (`render.yaml` u otro) que declare
  `numInstances`; la configuración de Render vive fuera del repo.
- `staging.md` apunta a un único servicio de API
  (`https://autentia-api-dev.onrender.com`) y un único frontend.
- No hay dependencia de Redis/Key Value en `package.json` ni variable de entorno
  de store compartido en `src/config/envs.ts`.
- Todas las cachés del backend son in-process: `PermissionCache`,
  `UserSessionCache`, `SignedUrlCache`, `CatalogCache` y el throttle de mails.

**Conclusión de la evaluación:** no hay evidencia ni configuración de
multi-instancia, y no hay store compartido ya configurado que se pueda usar. No se
puede afirmar desde el repo cuántas instancias corre Render en un momento dado; si
eso cambia, la configuración es externa.

## Decisión

**No se agrega Redis/Key Value.** Se mantiene la caché in-process mientras el
servicio corra con una sola instancia. Agregar infraestructura distribuida sin
medición sería especulativo.

El criterio de aceptación del plan («una revocación se ve en todas las instancias
dentro del TTL acordado») **no se cumple entre instancias** por diseño: en
multi-instancia, una revocación solo limpia la instancia que la ejecuta y las
demás pueden servir el permiso viejo hasta el TTL de 5 minutos. Esa ventana es el
límite aceptado explícitamente para el MVP con una instancia.

## Límite conocido (documentado, no resuelto)

- **Revocación con ventana:** tras revocar un permiso, otra instancia puede
  conservarlo hasta 5 minutos (TTL).
- **Rolling deploy:** aunque `numInstances = 1`, un despliegue puede solapar dos
  procesos brevemente; la ventana vuelve a estar acotada por el TTL.
- **Restart:** al reiniciar se pierde la caché, lo que es seguro (se recarga desde
  la DB), no un riesgo.
- La dirección riesgosa es *stale allow* (permiso revocado que sigue permitiendo),
  no *stale deny*. El TTL de 5 minutos acota la primera.

## Cuándo revisar esta decisión

Disparador único: que el despliegue pase a **más de una instancia** de forma
estable (o que se requiera cero ventana de revocación). En ese momento:

1. Reemplazar `TtlLruCache` por un adapter de Redis/Key Value manteniendo la
   interfaz pública de `PermissionCache` (`get`/`set`/`invalidate`/
   `invalidateUser`/`clear`).
2. Propagar la invalidación a todas las instancias (pub/sub o TTL corto acordado).
3. Definir el comportamiento si el store no está disponible: ante error, resolver
   desde la DB (corrección) en vez de servir una entrada potencialmente vieja.
4. Agregar test de revocación cross-instancia y medir antes de sumar la
   dependencia.

## Riesgos si se ignora el límite

Si se escala horizontalmente sin store compartido, una revocación de permisos
(por ejemplo, quitar a un miembro de un taller) puede tardar hasta 5 minutos en
verse en todas las instancias. Para permisos sensibles, ese retraso debe ser una
decisión consciente, no un efecto colateral.
