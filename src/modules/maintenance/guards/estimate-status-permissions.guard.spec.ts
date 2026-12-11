import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';
import { EstimateStatusPermissionsGuard } from './estimate-status-permissions.guard';

/**
 * EstimateStatusPermissionsGuard — PR E.
 * Permiso dinámico por transición; tenant por id + workshopId del contexto.
 */
describe('EstimateStatusPermissionsGuard', () => {
  let guard: EstimateStatusPermissionsGuard;
  let prisma: { estimate: { findFirst: jest.Mock } };
  let resolver: { resolve: jest.Mock };

  const user = { id: 'u-1', email: 'u@test.com' };
  const workshopCtx = {
    type: 'WORKSHOP',
    userId: user.id,
    workshopId: 'w-1',
    memberId: 'm-1',
    roleId: 'r-1',
  };

  function makeContext(opts: {
    ctx?: unknown;
    status?: unknown;
    authenticatedUser?: unknown;
    id?: string;
  }): ExecutionContext {
    const request = {
      user:
        opts.authenticatedUser === undefined
          ? user
          : opts.authenticatedUser,
      context: opts.ctx ?? workshopCtx,
      params: { id: opts.id ?? 'est-1' },
      body: opts.status === undefined ? {} : { status: opts.status },
    };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  const grant = (...codes: string[]) =>
    resolver.resolve.mockResolvedValue({
      systemRoles: [],
      permissions: new Set(codes),
    });

  beforeEach(() => {
    prisma = {
      estimate: {
        findFirst: jest.fn().mockResolvedValue({ status: 'draft' }),
      },
    };
    resolver = { resolve: jest.fn() };
    guard = new EstimateStatusPermissionsGuard(
      prisma as any,
      resolver as any,
    );
    grant();
  });

  it('sin usuario → 403 sin consultar', async () => {
    await expect(
      guard.canActivate(
        makeContext({ status: 'sent', authenticatedUser: null }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.estimate.findFirst).not.toHaveBeenCalled();
  });

  it('contexto no WORKSHOP → 403 sin consultar', async () => {
    await expect(
      guard.canActivate(
        makeContext({
          status: 'sent',
          ctx: { type: 'PERSONAL', userId: user.id },
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.estimate.findFirst).not.toHaveBeenCalled();
  });

  it.each([undefined, 'nope', 'CONVERTED'])(
    'status destino inválido (%p) → 400 sin consultar',
    async (status) => {
      await expect(
        guard.canActivate(makeContext({ status })),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.estimate.findFirst).not.toHaveBeenCalled();
    },
  );

  it('estimate inexistente o de otro taller → 404 (filtra por workshopId del contexto)', async () => {
    prisma.estimate.findFirst.mockResolvedValue(null);

    await expect(
      guard.canActivate(makeContext({ status: 'sent' })),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.estimate.findFirst).toHaveBeenCalledWith({
      where: { id: 'est-1', workshopId: 'w-1' },
      select: { status: true },
    });
  });

  it('draft → sent se rechaza en el PATCH: lo maneja POST /authorize', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'draft' });

    await expect(
      guard.canActivate(makeContext({ status: 'sent' })),
    ).rejects.toThrow(BadRequestException);
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it('sent → accepted/rejected se rechaza en el PATCH: lo maneja POST /client-decision', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'sent' });

    for (const status of ['accepted', 'rejected']) {
      await expect(
        guard.canActivate(makeContext({ status })),
      ).rejects.toThrow(BadRequestException);
    }
  });

  it('sent → expired exige estimate.validate', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'sent' });
    grant('estimate.validate');

    await expect(
      guard.canActivate(makeContext({ status: 'expired' })),
    ).resolves.toBe(true);
    expect(resolver.resolve).toHaveBeenCalledWith('u-1', { workshopId: 'w-1' });
  });

  it('sent → expired sin estimate.validate → 403', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'sent' });
    grant('estimate.authorize');

    await expect(
      guard.canActivate(makeContext({ status: 'expired' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('accepted → converted se rechaza: la conversión solo va por POST /convert', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'accepted' });

    await expect(
      guard.canActivate(makeContext({ status: 'converted' })),
    ).rejects.toThrow(BadRequestException);
  });

  it('super_admin conserva bypass de permiso (contexto y membresía ya validados)', async () => {
    prisma.estimate.findFirst.mockResolvedValue({ status: 'sent' });
    resolver.resolve.mockResolvedValue({
      systemRoles: ['super_admin'],
      permissions: new Set<string>(),
    });

    await expect(
      guard.canActivate(makeContext({ status: 'expired' })),
    ).resolves.toBe(true);
  });
});
