/**
 * Caché en memoria con TTL y cota de tamaño (LRU).
 *
 * Motivo: el `PermissionCache` original era un `Map` sin límite. Con usuarios
 * efímeros (impersonaciones, cuentas de prueba) el `Map` crecía sin techo y
 * `invalidateUser` recorría TODAS las claves (O(n)) en cada invalidación.
 *
 * Garantías:
 * - `maxEntries` acota la memoria: al superarlo se descarta la entrada menos
 *   usada recientemente (LRU por orden de inserción del `Map`).
 * - `ttlMs` acota la vida de cada entrada, incluso si nadie invalida.
 * - `get()` NO devuelve entradas vencidas y las purga en el acto.
 *
 * Alcance deliberado: es una caché LOCAL al proceso. Con más de una instancia
 * cada proceso tiene su copia (ver la nota en `PermissionCache`). Si eso deja
 * de ser aceptable, esta clase es el único punto a reemplazar por un adapter
 * de Redis: la interfaz pública (`get`/`set`/`delete`/`clear`) se mantiene.
 */
export interface TtlLruCacheOptions {
  /** Cota dura de entradas. Debe ser >= 1. */
  maxEntries: number;
  /** TTL por defecto en milisegundos. */
  ttlMs: number;
  /** Reloj inyectable (tests). Por defecto `Date.now`. */
  now?: () => number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlLruCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: TtlLruCacheOptions) {
    if (!Number.isInteger(options.maxEntries) || options.maxEntries < 1) {
      throw new Error('TtlLruCache: maxEntries debe ser un entero >= 1');
    }
    if (!Number.isFinite(options.ttlMs) || options.ttlMs <= 0) {
      throw new Error('TtlLruCache: ttlMs debe ser un número > 0');
    }
    this.maxEntries = options.maxEntries;
    this.ttlMs = options.ttlMs;
    this.now = options.now ?? Date.now;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    if (this.now() >= entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }

    // Refrescar recencia: reinsertar al final. Un `Map` preserva el orden de
    // inserción, así que la primera clave es siempre la menos usada.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number = this.ttlMs): void {
    // Borrar antes de insertar: actualiza valor y posición de recencia.
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
    this.evictIfNeeded();
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  /** Borra todas las claves que empiezan con `prefix`. Devuelve cuántas borró. */
  deleteByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
  }

  /** Entradas actualmente almacenadas (incluye vencidas aún no purgadas). */
  get size(): number {
    return this.entries.size;
  }

  private evictIfNeeded(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) return;
      this.entries.delete(oldest.value);
    }
  }
}
