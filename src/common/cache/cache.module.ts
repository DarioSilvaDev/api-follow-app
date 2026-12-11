import { Global, Module } from '@nestjs/common';
import { CatalogCache } from './catalog-cache';

/**
 * CacheModule — provee una única instancia de `CatalogCache` para todo el
 * proceso. Es @Global para que cualquier módulo (vehicle-catalog, workshops,
 * care-episodes, administration) comparta la MISMA caché y la invalidación de
 * una escritura se vea en todas las lecturas.
 */
@Global()
@Module({
  providers: [CatalogCache],
  exports: [CatalogCache],
})
export class CacheModule {}
