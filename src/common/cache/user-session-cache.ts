import { Injectable } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { TtlLruCache } from './ttl-lru-cache';

/** Subconjunto del `User` que la estrategia JWT necesita para validar sesión. */
export interface SessionUser {
  id: string;
  email: string;
  status: UserStatus;
}

/**
 * Caché del usuario de sesión que valida `JwtStrategy`.
 *
 * Antes cada request autenticado hacía un `user.findUnique` para verificar que
 * la cuenta sigue `active`. Con la API y la base en regiones distintas eso es
 * un round trip de ~120 ms por request; con una sola instancia y un `Map` local
 * el mismo dato se sirve en microsegundos.
 *
 * Contrato de invalidación (importante):
 * - SÓLO se cachean usuarios `active`. Un usuario `pending` se rechaza sin
 *   cachear, así que activarlo (verify-email) surte efecto de inmediato.
 * - Desactivar/eliminar una cuenta SÍ debe invalidar explícitamente:
 *   `UpdateUserStatusHandler` y `DeleteUserHandler` ya lo hacen. El TTL de 60 s
 *   es la red de seguridad si aparece un camino nuevo que olvide invalidar.
 * - `email` se cachea porque viaja en `request.user`; un cambio de email puede
 *   tardar hasta el TTL en reflejarse en ese campo (no en la base).
 *
 * Misma advertencia multi-instancia que `PermissionCache`: es caché de proceso.
 */
@Injectable()
export class UserSessionCache {
  private readonly cache = new TtlLruCache<SessionUser>({
    maxEntries: 10_000,
    // Corto a propósito: el dato es de seguridad (status), no de presentación.
    ttlMs: 60 * 1000,
  });

  get(userId: string): SessionUser | undefined {
    return this.cache.get(userId);
  }

  set(user: SessionUser): void {
    this.cache.set(user.id, user);
  }

  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  clear(): void {
    this.cache.clear();
  }
}
