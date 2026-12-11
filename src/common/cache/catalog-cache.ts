import { Injectable } from '@nestjs/common';
import { TtlLruCache } from './ttl-lru-cache';

/**
 * Caché en memoria para catálogos read-heavy (marcas/modelos/versiones,
 * especialidades y service types).
 *
 * Claves namespaced por prefijo para poder invalidar por familia:
 * - `catalog:vehicle:*`      → catálogo global de vehículos
 * - `catalog:specialties:*`  → especialidades (públicas y por taller)
 * - `catalog:service-types:*`→ service types por taller
 *
 * Alcance: local al proceso, igual que `PermissionCache`. Con más de una
 * instancia cada proceso tiene su copia; el TTL acota la inconsistencia.
 * Las escrituras invalidan las familias afectadas, así que el TTL es solo la
 * red de seguridad para cambios hechos por fuera de la app (seed/SQL manual).
 */
@Injectable()
export class CatalogCache {
  private readonly cache = new TtlLruCache<unknown>({
    maxEntries: 1_000,
    ttlMs: 5 * 60 * 1000, // 5 minutos
  });

  /**
   * Devuelve el valor cacheado o ejecuta `loader` y lo guarda.
   * El valor cacheado se comparte por referencia: los callers no deben mutarlo.
   */
  async getOrSet<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs?: number,
  ): Promise<T> {
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached as T;

    const value = await loader();
    this.cache.set(key, value, ttlMs);
    return value;
  }

  /** Borra todas las claves que empiezan con `prefix`. Devuelve cuántas borró. */
  invalidate(prefix: string): number {
    return this.cache.deleteByPrefix(prefix);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}
