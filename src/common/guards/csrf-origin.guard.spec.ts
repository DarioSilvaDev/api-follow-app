import { ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';

jest.mock('../../config/envs', () => ({
  envs: {
    CORS_ORIGIN: 'https://app.example.com',
    NODE_ENV: 'test',
    COOKIE_SAMESITE: 'none',
    CSRF_ORIGIN_ENFORCE: true,
  },
}));

import { envs } from '../../config/envs';
import { CsrfOriginGuard } from './csrf-origin.guard';

const ALLOWED_ORIGIN = 'https://app.example.com';
const EVIL_ORIGIN = 'https://evil.example.net';

describe('CsrfOriginGuard', () => {
  let guard: CsrfOriginGuard;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    envs.CSRF_ORIGIN_ENFORCE = true;
    guard = new CsrfOriginGuard();
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  function makeContext(
    overrides: {
      method?: string;
      headers?: Record<string, string | string[] | undefined>;
      cookies?: Record<string, string>;
      path?: string;
      id?: string;
    } = {},
  ): ExecutionContext {
    const request = {
      method: overrides.method ?? 'POST',
      path: overrides.path ?? '/api/orders',
      headers: overrides.headers ?? {},
      cookies: overrides.cookies ?? {},
      ...(overrides.id ? { id: overrides.id } : {}),
    };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  it('permite un Origin de la allowlist', () => {
    const ctx = makeContext({ headers: { origin: ALLOWED_ORIGIN } });

    expect(guard.canActivate(ctx)).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('normaliza mayúsculas y barra final antes de comparar', () => {
    const ctx = makeContext({
      headers: { origin: 'https://APP.example.com/' },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rechaza un Origin desconocido en enforce', () => {
    const ctx = makeContext({ headers: { origin: EVIL_ORIGIN } });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rechaza Origin: null', () => {
    const ctx = makeContext({ headers: { origin: 'null' } });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rechaza sin Origin y con cookie de sesión en enforce', () => {
    const ctx = makeContext({ cookies: { access_token: 'session-token' } });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rechaza sin Origin con cookie aunque venga Bearer', () => {
    const ctx = makeContext({
      headers: { authorization: 'Bearer mobile-token' },
      cookies: { refresh_token: 'session-token' },
    });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('permite sin Origin + Bearer y sin cookies (cliente nativo)', () => {
    const ctx = makeContext({
      headers: { authorization: 'Bearer mobile-token' },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('permite sin Origin y sin cookies (webhook / endpoint público)', () => {
    const ctx = makeContext();

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('usa el origen del Referer cuando falta Origin', () => {
    const ctx = makeContext({
      headers: { referer: `${ALLOWED_ORIGIN}/dashboard/orders?tab=1` },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('trata un Referer inválido como origen ausente', () => {
    const withCookie = makeContext({
      headers: { referer: 'not-a-url' },
      cookies: { access_token: 'session-token' },
    });
    const withoutCookie = makeContext({ headers: { referer: 'not-a-url' } });

    expect(() => guard.canActivate(withCookie)).toThrow(ForbiddenException);
    expect(guard.canActivate(withoutCookie)).toBe(true);
  });

  it('en log-only permite y loguea sin exponer cookies/tokens', () => {
    envs.CSRF_ORIGIN_ENFORCE = false;
    const ctx = makeContext({
      headers: {
        origin: EVIL_ORIGIN,
        authorization: 'Bearer secret-token',
        'x-request-id': 'req-123',
      },
      cookies: { access_token: 'secret-cookie' },
      id: 'req-123',
    });

    expect(guard.canActivate(ctx)).toBe(true);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    const [, entry] = warnSpy.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(entry).toMatchObject({
      origin: EVIL_ORIGIN,
      method: 'POST',
      path: '/api/orders',
      hasCookie: true,
      hasBearer: true,
      requestId: 'req-123',
    });
    const serialized = JSON.stringify(warnSpy.mock.calls);
    expect(serialized).not.toContain('secret-cookie');
    expect(serialized).not.toContain('secret-token');
  });

  it('sanea el origen logueado (sin control chars, acotado)', () => {
    envs.CSRF_ORIGIN_ENFORCE = false;
    const ctx = makeContext({
      headers: { origin: `https://evil.example.net/\n${'x'.repeat(500)}` },
    });

    guard.canActivate(ctx);

    const [, entry] = warnSpy.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    const loggedOrigin = entry.origin as string;
    expect(loggedOrigin).not.toMatch(/[\n\r]/);
    expect(loggedOrigin.length).toBeLessThanOrEqual(200);
  });

  it('rechaza login con Origin inválido (login CSRF)', () => {
    const ctx = makeContext({
      path: '/api/auth/login',
      headers: { origin: EVIL_ORIGIN },
    });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('permite login sin Origin aunque haya cookies viejas (cliente nativo)', () => {
    const ctx = makeContext({
      path: '/api/auth/login',
      cookies: { refresh_token: 'stale-token' },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('no valida métodos no mutantes', () => {
    const ctx = makeContext({
      method: 'GET',
      headers: { origin: EVIL_ORIGIN },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('no cuenta una cookie vacía (logout) como sesión', () => {
    const ctx = makeContext({ cookies: { access_token: '' } });

    expect(guard.canActivate(ctx)).toBe(true);
  });
});
