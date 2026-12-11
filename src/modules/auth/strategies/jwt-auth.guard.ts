import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import {
  AccessTokenExpiredException,
  AuthRequiredException,
  ImpersonationExpiredException,
  SessionExpiredException,
} from '../../../common/exceptions/coded.exception';
import { extractAccessToken, hasRefreshToken } from './access-token.extractor';

/**
 * JwtAuthGuard
 *
 * El access token viaja en una cookie HttpOnly, así que el cliente no puede
 * saber si un 401 ocurrió porque no había token (visitante anónimo) o porque
 * el token enviado estaba vencido/inválido. Este guard traduce ese estado a un
 * `code` estable del envelope (D-025) para que el frontend decida si vale la
 * pena intentar `POST /auth/refresh`:
 *
 * - `AUTH_REQUIRED`: no hay access token ni refresh cookie → no refrescar.
 * - `ACCESS_TOKEN_EXPIRED`: hay access token o refresh cookie → refrescar.
 * - `IMPERSONATION_EXPIRED`: se preserva (flujo dedicado /impersonation-expired).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = unknown>(
    err: Error | null,
    user: unknown,
    _info: unknown,
    context: ExecutionContext,
  ): TUser {
    // D-016: la impersonación vencida tiene su propia UX en el frontend.
    if (err instanceof ImpersonationExpiredException) {
      throw err;
    }

    if (user) {
      return user as TUser;
    }

    // Errores no-auth (ej. DB caída dentro de la strategy): no enmascarar 500
    // como 401. `SessionExpiredException` sí es un fallo de autenticación.
    if (err && !(err instanceof SessionExpiredException)) {
      throw err;
    }

    const request = context.switchToHttp().getRequest<Request>();

    if (extractAccessToken(request) || hasRefreshToken(request)) {
      throw new AccessTokenExpiredException();
    }

    throw new AuthRequiredException('Se requiere autenticación');
  }
}
