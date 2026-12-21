import { ForbiddenException } from '@nestjs/common';
import { WorkshopGuard } from './workshop.guard';
import { InvalidContextException } from '../exceptions/coded.exception';

/**
 * WorkshopGuard — P0-03 (F-03): además de la membresía activa, el taller debe
 * estar operable (`deletedAt` null, `isActive` true, `status` no
 * `pending_claim`). Cubre las rutas que no montan ContextGuard.
 */
describe('WorkshopGuard (lifecycle P0-03)', () => {
  let guard: WorkshopGuard;
  let prismaMock: { workshopMember: { findUnique: jest.Mock } };

  const user = { id: 'u-1', email: 'user@test.com' };

  function mockContext(params: Record<string, string>, ctx?: unknown) {
    const request: Record<string, unknown> = { user, params };
    if (ctx !== undefined) request.context = ctx;
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as Parameters<WorkshopGuard['canActivate']>[0];
  }

  function member(workshop: unknown, status = 'active') {
    return { id: 'm-1', status, workshop };
  }

  const activeWorkshop = {
    isActive: true,
    deletedAt: null,
    status: 'active',
  };

  beforeEach(() => {
    prismaMock = { workshopMember: { findUnique: jest.fn() } };
    guard = new WorkshopGuard(prismaMock as any);
  });

  it('permite un miembro activo de un taller operable', async () => {
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      member(activeWorkshop),
    );

    await expect(
      guard.canActivate(mockContext({ id: 'w-1' })),
    ).resolves.toBe(true);
    expect(prismaMock.workshopMember.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workshopId_userId: { workshopId: 'w-1', userId: 'u-1' } },
      }),
    );
  });

  it('permite cuando el contexto WORKSHOP resuelve el taller (sin ContextGuard)', async () => {
    const ctx = {
      type: 'WORKSHOP',
      userId: 'u-1',
      workshopId: 'w-ctx',
      memberId: 'm-1',
      roleId: 'r-1',
    };
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      member(activeWorkshop),
    );

    await expect(
      guard.canActivate(mockContext({ id: 'w-otro' }, ctx)),
    ).resolves.toBe(true);
    expect(prismaMock.workshopMember.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workshopId_userId: { workshopId: 'w-ctx', userId: 'u-1' } },
      }),
    );
  });

  it.each([
    ['inactivo', { isActive: false, deletedAt: null, status: 'active' }],
    ['soft-deleted', { isActive: false, deletedAt: new Date(), status: 'active' }],
    [
      'pending_claim',
      { isActive: true, deletedAt: null, status: 'pending_claim' },
    ],
  ])('rechaza un taller %s', async (_label, workshop) => {
    prismaMock.workshopMember.findUnique.mockResolvedValue(member(workshop));

    await expect(
      guard.canActivate(mockContext({ id: 'w-1' })),
    ).rejects.toBeInstanceOf(InvalidContextException);
  });

  it('rechaza una membresía inactiva', async () => {
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      member(activeWorkshop, 'inactive'),
    );

    await expect(guard.canActivate(mockContext({ id: 'w-1' }))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rechaza sin taller en params ni contexto', async () => {
    await expect(guard.canActivate(mockContext({}))).rejects.toThrow(
      ForbiddenException,
    );
    expect(prismaMock.workshopMember.findUnique).not.toHaveBeenCalled();
  });
});
