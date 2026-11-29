import { Injectable } from '@nestjs/common';
import { TtlLruCache } from './ttl-lru-cache';

/** URL firmada junto con su vencimiento REAL. */
export interface SignedUrlInfo {
  url: string;
  /**
   * Momento exacto en que expira la firma. No es `now + TTL` calculado al
   * devolverla: si la URL se sirve desde caché, ese cálculo mentiría y el
   * frontend (`isUrlExpiringSoon`) no refetchearía a tiempo.
   */
  expiresAt: Date;
}

interface CachedEntry {
  value: SignedUrlInfo;
  expiresAtMs: number;
  /** No reusar una firma con menos vida que esto. */
  minRemainingMs: number;
}

/**
 * Margen de seguridad para no entregar una URL a punto de vencer.
 * 1/6 del TTL, topeado en 10 min → con el TTL de 1 h se reusa hasta 50 min.
 */
export function signedUrlReuseMarginMs(expiresInMs: number): number {
  return Math.min(expiresInMs / 6, 10 * 60 * 1000);
}

/**
 * Caché de URLs firmadas por key de objeto.
 *
 * Motivo: `getSignedUrl` incluye `X-Amz-Date` y la firma en la query, así que
 * dos llamadas para la MISMA key producen DOS strings distintos. El browser
 * cachea imágenes por URL completa (query incluida), con lo que cada firma
 * nueva fuerza una nueva descarga. El frontend ya intenta amortiguar esto con
 * `staleTime`/`refetchInterval` de 5 min, pero cada refetch cambia la URL.
 *
 * Al estabilizar el string, los refetch siguen ocurriendo (JSON barato) pero
 * las imágenes se sirven desde la caché del browser: 0 bytes bajados.
 *
 * No guarda bytes, solo la capacidad de lectura ya firmada (válida <= 1 h).
 * La autorización NO se cachea: quien llama sigue pasando por los guards antes
 * de que se le devuelva la URL.
 *
 * Misma nota multi-instancia que `PermissionCache`: es caché de proceso. Con
 * `numInstances > 1` cada instancia firma por su lado, lo cual no cambia el
 * resultado (todas las firmas son equivalentes), solo pierde algo de eficacia.
 */
@Injectable()
export class SignedUrlCache {
  private readonly cache = new TtlLruCache<CachedEntry>({
    maxEntries: 10_000,
    ttlMs: 60 * 1000,
  });

  get(key: string): SignedUrlInfo | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;

    // Doble control: además del TTL del TtlLruCache, exige vida residual.
    // Así un TTL grande nunca entrega una firma a punto de caer.
    if (entry.expiresAtMs - Date.now() <= entry.minRemainingMs) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: SignedUrlInfo, expiresInMs: number): void {
    this.cache.set(
      key,
      {
        value,
        expiresAtMs: value.expiresAt.getTime(),
        minRemainingMs: signedUrlReuseMarginMs(expiresInMs),
      },
      expiresInMs,
    );
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }
}
