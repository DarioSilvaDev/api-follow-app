import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { envs } from '../../config/envs';
import { isOriginAllowed, resolveCorsOrigins } from '../utils/cors-origins';

/**
 * Mitigación CSRF por validación de Origin (opción d del análisis).
 *
 * Las cookies de sesión viajan con `credentials: true`, así que un sitio
 * tercero puede disparar requests mutantes con la cookie del usuario. La
 * defensa es exigir que, en métodos mutantes, el `Origin` (o el origen
 * derivado del `Referer`) pertenezca a la allowlist de CORS.
 *
 * Reglas (en orden):
 * - Sólo POST/PUT/PATCH/DELETE. GET/HEAD/OPTIONS y el resto pasan.
 * - Origen = `Origin`; si falta, `new URL(Referer).origin`; si el Referer es
 *   inválido se trata como ausente.
 * - Con origen: se normaliza (minúsculas, sin `/` final) y se compara EXACTO
 *   contra `resolveCorsOrigins(CORS_ORIGIN, NODE_ENV)`. `Origin: null` nunca
 *   se acepta.
 * - Sin origen y con cookie de sesión: se rechaza (no se puede distinguir de
 *   un request cross-site). Excepción: login sin origen (cliente nativo), que
 *   no puede sufrir login CSRF porque no hay sesión que reutilizar.
 * - Sin origen y sin cookie: se permite (webhooks, endpoints públicos,
 *   clientes mobile/native con Bearer).
 *
 * Rollout con `CSRF_ORIGIN_ENFORCE`: `false` = log-only (loguea lo que
 * rechazaría y permite); `true` = 403. Los logs NUNCA incluyen cookies ni
 * tokens; el origen se sanea (control chars fuera, máximo 200 chars).
 */
@Injectable()
export class CsrfOriginGuard implements CanActivate {
  private readonly logger = new Logger(CsrfOriginGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const method = (request?.method ?? '').toUpperCase();

    if (!MUTATING_METHODS.has(method)) {
      return true;
    }

    const headers = request.headers ?? {};
    const rawOrigin = firstHeader(headers.origin)?.trim();
    const rawReferer = firstHeader(headers.referer)?.trim();
    const refererOrigin = rawReferer ? originFromUrl(rawReferer) : undefined;
    const origin =
      rawOrigin && rawOrigin.length > 0
        ? normalizeOrigin(rawOrigin)
        : refererOrigin;

    const hasCookie = hasSessionCookie(request);
    const hasBearer = hasBearerToken(request);

    if (!origin) {
      // Login sin Origin: cliente nativo/server-to-server. Con Origin presente
      // se valida igual que cualquier mutación (login CSRF).
      if (isLoginRequest(request)) {
        return true;
      }
      if (!hasCookie) {
        return true;
      }
      return this.rejectOrLog(request, {
        method,
        origin,
        refererOrigin,
        hasCookie,
        hasBearer,
      });
    }

    const allowlist = resolveCorsOrigins(
      envs.CORS_ORIGIN,
      envs.NODE_ENV,
      envs.CORS_ORIGIN_PATTERNS,
    );
    // Mismo matcher que CORS: exactos + patterns auto-anclados; `null` nunca.
    const allowed = isOriginAllowed(origin, allowlist);

    if (allowed) {
      return true;
    }

    return this.rejectOrLog(request, {
      method,
      origin,
      refererOrigin,
      hasCookie,
      hasBearer,
    });
  }

  private rejectOrLog(
    request: Request,
    details: {
      method: string;
      origin?: string;
      refererOrigin?: string;
      hasCookie: boolean;
      hasBearer: boolean;
    },
  ): boolean {
    const entry = {
      origin: details.origin ? sanitizeForLog(details.origin) : undefined,
      refererOrigin: details.refererOrigin
        ? sanitizeForLog(details.refererOrigin)
        : undefined,
      method: details.method,
      path: sanitizeForLog(requestPath(request)),
      hasCookie: details.hasCookie,
      hasBearer: details.hasBearer,
      requestId: requestId(request),
    };

    if (!envs.CSRF_ORIGIN_ENFORCE) {
      this.logger.warn(
        'CSRF origin check failed (log-only, request allowed)',
        entry,
      );
      return true;
    }

    this.logger.warn('CSRF origin check rejected request', entry);
    // Mensaje genérico: no se filtra qué origen vino ni por qué falló.
    throw new ForbiddenException('Request rejected');
  }
}

/** Métodos que pueden cambiar estado (y por lo tanto requieren Origin). */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cookies que representan una sesión. La impersonación reutiliza
 * `access_token` (D-016 A2), así que queda cubierta por esta lista.
 */
const SESSION_COOKIE_NAMES = ['access_token', 'refresh_token'];

const MAX_LOGGED_ORIGIN_LENGTH = 200;

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

/** Minúsculas y sin barras finales: mismo formato que la allowlist de CORS. */
function normalizeOrigin(origin: string): string {
  return origin.trim().toLowerCase().replace(/\/+$/, '');
}

/** Origen del Referer; `undefined` si no es una URL parseable. */
function originFromUrl(url: string): string | undefined {
  try {
    return normalizeOrigin(new URL(url).origin);
  } catch {
    return undefined;
  }
}

function getCookies(request: Request): Record<string, unknown> {
  const cookies = (request as Request & { cookies?: unknown }).cookies;
  return cookies && typeof cookies === 'object'
    ? (cookies as Record<string, unknown>)
    : {};
}

/** Cookie de sesión presente y con valor no vacío (las de logout son ''). */
function hasSessionCookie(request: Request): boolean {
  const cookies = getCookies(request);
  return SESSION_COOKIE_NAMES.some((name) => {
    const value = cookies[name];
    return typeof value === 'string' && value.length > 0;
  });
}

function hasBearerToken(request: Request): boolean {
  const authorization = firstHeader(request.headers?.authorization);
  return (
    typeof authorization === 'string' && /^Bearer\s+\S+/i.test(authorization)
  );
}

function isLoginRequest(request: Request): boolean {
  return requestPath(request)
    .toLowerCase()
    .replace(/\/+$/, '')
    .endsWith('/auth/login');
}

function requestPath(request: Request): string {
  const path = request.path ?? request.originalUrl ?? request.url ?? '';
  return path.split('?')[0];
}

/** ID de correlación: el de pino-http (`req.id`) o el header entrante. */
function requestId(request: Request): string | undefined {
  const id = (request as Request & { id?: unknown }).id;
  if (typeof id === 'string' && id.length > 0) {
    return sanitizeForLog(id);
  }
  const header = firstHeader(request.headers?.['x-request-id']);
  return typeof header === 'string' && header.length > 0
    ? sanitizeForLog(header)
    : undefined;
}

/** Anti log-injection: sin control chars y acotado en longitud. */
function sanitizeForLog(value: string): string {
  return value
    .replace(/\p{Cc}|\p{Cf}|\u2028|\u2029/gu, '')
    .slice(0, MAX_LOGGED_ORIGIN_LENGTH);
}
