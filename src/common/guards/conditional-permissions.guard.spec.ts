import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConditionalPermissionsGuard } from './conditional-permissions.guard';

/**
 * ConditionalPermissionsGuard — Fase B1 (rutas compartidas).
 *
 * El permiso de taller SOLO se exige en WORKSHOP. PERSONAL/DEALERSHIP/PLATFORM
 * no se rechazan por permisos de taller: la autorización del handler sigue
 * siendo obligatoria.
 */
describe('ConditionalPermissionsGuard', () => {
  let guard: ConditionalPermissionsGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let resolver: { resolve: jest.Mock };

  const user = { id: 'u-1', email: 'u@test.com' };
  const workshopCtx = {
    type: 'WORKSHOP',
    userId: user.id,
    workshopId: 'w-1',
    memberId: 'm-1',
    roleId: 'r-1',
  };
  const personalCtx = { type: 'PERSONAL', userId: user.id };
  const dealershipCtx = {
    type: 'DEALERSHIP',
    userId: user.id,
    dealershipId: 'd-1',
    memberId: 'dm-1',
    roleId: 'dr-1',
  };
  const platformCtx = { type: 'PLATFORM', userId: user.id };

  function makeContext(
    ctx: unknown,
    metadata?: { contextType: string; permissions: string[] },
    authenticatedUser: unknown = user,
  ): ExecutionContext {
    reflector.getAllAndOverride.mockReturnValue(metadata);
    const request: Record<string, unknown> = { context: ctx };
    if (authenticatedUser !== undefined) request.user = authenticatedUser;
    return {
      getHandler: () => () => undefined,
      getClass: () => class TestController {},
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    resolver = { resolve: jest.fn() };
    guard = new ConditionalPermissionsGuard(
      reflector as any,
      resolver as any,
    );
  });

  it('sin metadata → permite sin resolver permisos', async () => {
    await expect(guard.canActivate(makeContext(workshopCtx))).resolves.toBe(
      true,
    );
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it.each([personalCtx, dealershipCtx, platformCtx, undefined])(
    'contexto %p distinto de WORKSHOP → permite sin permiso de taller',
    async (ctx) => {
      await expect(
        guard.canActivate(
          makeContext(ctx, {
            contextType: 'WORKSHOP',
            permissions: ['appointment.list'],
          }),
        ),
      ).resolves.toBe(true);
      expect(resolver.resolve).not.toHaveBeenCalled();
    },
  );

  it('WORKSHOP con el permiso → permite y usa el workshopId del contexto', async () => {
    resolver.resolve.mockResolvedValue({
      systemRoles: [],
      permissions: new Set(['appointment.list', 'appointment.read']),
    });

    await expect(
      guard.canActivate(
        makeContext(workshopCtx, {
          contextType: 'WORKSHOP',
          permissions: ['appointment.list'],
        }),
      ),
    ).resolves.toBe(true);
    expect(resolver.resolve).toHaveBeenCalledWith('u-1', {
      workshopId: 'w-1',
    });
  });

  it('WORKSHOP sin el permiso → 403', async () => {
    resolver.resolve.mockResolvedValue({
      systemRoles: [],
      permissions: new Set(['appointment.read']),
    });

    await expect(
      guard.canActivate(
        makeContext(workshopCtx, {
          contextType: 'WORKSHOP',
          permissions: ['appointment.list'],
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('WORKSHOP: todos los permisos requeridos (every) → 403 si falta uno', async () => {
    resolver.resolve.mockResolvedValue({
      systemRoles: [],
      permissions: new Set(['appointment.list']),
    });

    await expect(
      guard.canActivate(
        makeContext(workshopCtx, {
          contextType: 'WORKSHOP',
          permissions: ['appointment.list', 'appointment.read'],
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('WORKSHOP super_admin con membresía activa → permite sin permiso explícito', async () => {
    resolver.resolve.mockResolvedValue({
      systemRoles: ['super_admin'],
      permissions: new Set<string>(),
    });

    await expect(
      guard.canActivate(
        makeContext(workshopCtx, {
          contextType: 'WORKSHOP',
          permissions: ['appointment.list'],
        }),
      ),
    ).resolves.toBe(true);
  });

  it('DEALERSHIP con metadata DEALERSHIP → usa dealershipId del contexto', async () => {
    resolver.resolve.mockResolvedValue({
      systemRoles: [],
      permissions: new Set(['dealership.vehicle.sell']),
    });

    await expect(
      guard.canActivate(
        makeContext(dealershipCtx, {
          contextType: 'DEALERSHIP',
          permissions: ['dealership.vehicle.sell'],
        }),
      ),
    ).resolves.toBe(true);
    expect(resolver.resolve).toHaveBeenCalledWith('u-1', {
      dealershipId: 'd-1',
    });
  });

  it('sin usuario autenticado → 403', async () => {
    await expect(
      guard.canActivate(
        makeContext(
          workshopCtx,
          { contextType: 'WORKSHOP', permissions: ['appointment.list'] },
          null,
        ),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(resolver.resolve).not.toHaveBeenCalled();
  });
});
