import { Injectable } from '@nestjs/common';
import { ResolvedPermissions } from '../types/auth.types';
import { TtlLruCache } from './ttl-lru-cache';

/**
 * Caché de permisos resueltos por (usuario, scope).
 *
 * Claves: `<userId>`, `<userId>:<workshopId>` o
 * `<userId>:dealership:<dealershipId>` (ver `PermissionsGuard`).
 *
 * Cota: 5.000 entradas con evicción LRU. Antes era un `Map` sin límite: en un
 * proceso de vida larga (Render no reinicia por request) el crecimiento era
 * monótono y `invalidateUser` recorría todas las claves.
 *
 * LÍMITE (multi-instancia): esta caché vive en el proceso. Si el servicio pasa a
 * `numInstances > 1`, cada instancia tendrá su copia y `invalidateUser` sólo
 * limpiará la local: un permiso revocado podría sobrevivir hasta el TTL en otra
 * instancia.
 *
 * DECISIÓN P1-09 (2026-12-21): con una sola instancia se mantiene esta caché
 * in-process; NO se agrega Redis/Key Value sin necesidad demostrada. El TTL de
 * 5 minutos acota la ventana de revocación. Si se escala horizontalmente, hay
 * que reemplazar `TtlLruCache` por un store compartido: la interfaz pública de
 * esta clase no cambia. Detalle y criterio de revisión:
 * `docs/designs/permission-cache-store.md`.
 */
@Injectable()
export class PermissionCache {
  private readonly cache = new TtlLruCache<ResolvedPermissions>({
    maxEntries: 5_000,
    ttlMs: 5 * 60 * 1000, // 5 minutes
  });

  get(key: string): ResolvedPermissions | undefined {
    return this.cache.get(key);
  }

  set(key: string, data: ResolvedPermissions, ttl?: number): void {
    this.cache.set(key, data, ttl);
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  invalidateUser(userId: string): void {
    // Claves exactas (`<userId>`) y con scope (`<userId>:...`). El prefijo lleva
    // el separador para no tocar ids de otros usuarios que compartan prefijo.
    this.cache.delete(userId);
    this.cache.deleteByPrefix(`${userId}:`);
  }

  clear(): void {
    this.cache.clear();
  }
}
