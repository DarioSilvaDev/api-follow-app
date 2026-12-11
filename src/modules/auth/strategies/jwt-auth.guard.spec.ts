import { ExecutionContext } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  AccessTokenExpiredException,
  AuthRequiredException,
  CodedHttpException,
  ImpersonationExpiredException,
  SessionExpiredException,
} from '../../../common/exceptions/coded.exception';
import { ERROR_CODES } from '../../../common/exceptions/error-codes';

/**
 * Contrato 401 de JwtAuthGuard: el frontend sólo puede decidir si vale la pena
 * POST /auth/refresh si el backend le dice si había una sesión candidata.
 * El access token es HttpOnly: el cliente no puede inspeccionarlo.
 */
describe('JwtAuthGuard.handleRequest', () => {
  let guard: JwtAuthGuard;

  const contextFor = (request: unknown): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  const captureThrown = (fn: () => unknown): unknown => {
    try {
      fn();
    } catch (error) {
      return error;
    }
    throw new Error('expected the function to throw');
  };

  const responseBody = (error: unknown): Record<string, unknown> =>
    (error as CodedHttpException).getResponse() as Record<string, unknown>;

  beforeEach(() => {
    guard = new JwtAuthGuard();
  });

  it('sin access token ni refresh cookie → 401 AUTH_REQUIRED (no refrescar)', () => {
    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        null,
        false,
        new Error('No auth token'),
        contextFor({ headers: {}, cookies: {} }),
      ),
    );

    expect(thrown).toBeInstanceOf(AuthRequiredException);
    expect(responseBody(thrown)).toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.AUTH_REQUIRED,
      message: 'Se requiere autenticación',
    });
  });

  it('cookie access_token vacía (logout) → AUTH_REQUIRED', () => {
    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        null,
        false,
        new Error('No auth token'),
        contextFor({ headers: {}, cookies: { access_token: '' } }),
      ),
    );

    expect(thrown).toBeInstanceOf(AuthRequiredException);
  });

  it('bearer token inválido → 401 ACCESS_TOKEN_EXPIRED (refrescar)', () => {
    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        null,
        false,
        new Error('invalid signature'),
        contextFor({
          headers: { authorization: 'Bearer not-a-valid-jwt' },
          cookies: {},
        }),
      ),
    );

    expect(thrown).toBeInstanceOf(AccessTokenExpiredException);
    expect(responseBody(thrown)).toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.ACCESS_TOKEN_EXPIRED,
      message: 'El token de acceso expiró o es inválido',
    });
  });

  it('cookie access_token expirada (SessionExpiredException de la strategy) → ACCESS_TOKEN_EXPIRED', () => {
    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        new SessionExpiredException(),
        false,
        null,
        contextFor({ headers: {}, cookies: { access_token: 'expired.jwt' } }),
      ),
    );

    expect(thrown).toBeInstanceOf(AccessTokenExpiredException);
  });

  it('sin access token pero con refresh cookie → ACCESS_TOKEN_EXPIRED (el refresh puede recuperar la sesión)', () => {
    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        null,
        false,
        new Error('No auth token'),
        contextFor({ headers: {}, cookies: { refresh_token: 'refresh-1' } }),
      ),
    );

    expect(thrown).toBeInstanceOf(AccessTokenExpiredException);
  });

  it('preserva IMPERSONATION_EXPIRED (flujo dedicado del frontend)', () => {
    const impersonationExpired = new ImpersonationExpiredException();

    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        impersonationExpired,
        false,
        null,
        contextFor({ headers: {}, cookies: { access_token: 'x' } }),
      ),
    );

    expect(thrown).toBe(impersonationExpired);
    expect(responseBody(thrown)).toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.IMPERSONATION_EXPIRED,
    });
  });

  it('devuelve el usuario cuando passport lo resolvió', () => {
    const user = { id: 'user-1', email: 'user@example.com' };

    expect(
      guard.handleRequest<typeof user>(
        null,
        user,
        null,
        contextFor({ headers: {}, cookies: {} }),
      ),
    ).toBe(user);
  });

  it('no enmascara errores inesperados (ej. DB caída) como 401', () => {
    const boom = new Error('db down');

    const thrown = captureThrown(() =>
      guard.handleRequest<unknown>(
        boom,
        false,
        null,
        contextFor({ headers: {}, cookies: {} }),
      ),
    );

    expect(thrown).toBe(boom);
  });
});
