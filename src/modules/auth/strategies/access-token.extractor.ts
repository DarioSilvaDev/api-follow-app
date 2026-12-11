import { Request } from 'express';
import { ExtractJwt } from 'passport-jwt';

const fromBearerHeader = ExtractJwt.fromAuthHeaderAsBearerToken();

/**
 * Única fuente de verdad de dónde viaja el access token:
 * - header `Authorization: Bearer <token>` (clientes mobile/externos);
 * - cookie HttpOnly `access_token` (web).
 *
 * La comparten `JwtStrategy` (para autenticar) y `JwtAuthGuard` (para
 * distinguir "no hay sesión" de "token enviado pero inválido/expirado": el
 * cliente no puede leer la cookie HttpOnly y necesita que el backend se lo
 * diga en el `code` del envelope D-025).
 */
export function extractAccessToken(req: Request): string | null {
  const fromCookie = req?.cookies?.access_token as string | undefined;
  return fromBearerHeader(req) ?? fromCookie ?? null;
}

/**
 * Si el request trae refresh cookie: con el access token vencido (o su cookie
 * ya expirada por maxAge) un `POST /auth/refresh` todavía puede reconstruir la
 * sesión. Sin esto, un usuario con refresh válido de 7 días quedaría como
 * anónimo en cuanto expira el access token (~25 min) y tendría que reloguear.
 */
export function hasRefreshToken(req: Request): boolean {
  const refreshToken = req?.cookies?.refresh_token as string | undefined;
  return Boolean(refreshToken);
}
