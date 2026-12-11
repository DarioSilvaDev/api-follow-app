import { ConflictException, NotFoundException } from '@nestjs/common';
import { RemoveMemberHandler } from './remove-member.handler';
import { RemoveMemberCommand } from './remove-member.command';

/**
 * Administration RemoveMemberHandler — Fase C / R1/R3.
 * Incluye la corrección de caché: invalidateUser completo (antes solo la
 * clave `<userId>:<workshopId>`, dejando stale la global/scoped).
 */
describe('Administration RemoveMemberHandler — last active owner + tenant + cache', () => {
  let handler: RemoveMemberHandler;
  let prisma: any;
  let permissionCache: any;
  let ownerInvariant: any;

  const ownerRole = { id: 'r-owner', workshopId: 'w1', code: 'owner', isSystem: true };
  const mechanicRole = { id: 'r-mech', workshopId: 'w1', code: 'mechanic', isSystem: true };
  const activeUser = { status: 'active', deletedAt: null };

  const member = (overrides: Record<string, unknown> = {}) => ({
    id: 'm-1',
    userId: 'u-1',
    workshopId: 'w1',
    status: 'active' as const,
    role: ownerRole,
    user: activeUser,
    ...overrides,
  });

  beforeEach(() => {
    prisma = {
      workshopMember: { findUnique: jest.fn(), update: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    permissionCache = { invalidateUser: jest.fn(), invalidate: jest.fn() };
    ownerInvariant = {
      lockWorkshop: jest.fn().mockResolvedValue(undefined),
      assertNotRemovingLastActiveOwner: jest.fn().mockResolvedValue(undefined),
    };
    handler = new RemoveMemberHandler(prisma, permissionCache, ownerInvariant);
    prisma.workshopMember.findUnique.mockResolvedValue(member());
    prisma.workshopMember.update.mockResolvedValue(member({ status: 'inactive' }));
  });

  const run = (memberId = 'm-1', workshopId = 'w1') =>
    handler.execute(new RemoveMemberCommand(memberId, workshopId));

  it('baja suave + invalidación COMPLETA del usuario (no solo la clave scoped)', async () => {
    await run();

    expect(prisma.workshopMember.update).toHaveBeenCalledWith({
      where: { id: 'm-1' },
      data: { status: 'inactive', leftAt: expect.any(Date) },
    });
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(permissionCache.invalidate).not.toHaveBeenCalled();
  });

  it('Owner activo → valida el invariante dentro de la tx', async () => {
    await run();

    expect(ownerInvariant.lockWorkshop).toHaveBeenCalledWith(prisma, 'w1');
    expect(ownerInvariant.assertNotRemovingLastActiveOwner).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId: 'w1',
        memberId: 'm-1',
        action: 'member.remove',
      }),
    );
  });

  it('último Owner → 409 sin escribir ni invalidar', async () => {
    ownerInvariant.assertNotRemovingLastActiveOwner.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(run()).rejects.toThrow(ConflictException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
    expect(permissionCache.invalidateUser).not.toHaveBeenCalled();
  });

  it('membresía ya inactive → 404 (comportamiento previo)', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(member({ status: 'inactive' }));

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
  });

  it('memberId de otro taller → 404', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({ workshopId: 'w-other' }),
    );

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
  });

  it('no-Owner → baja sin exigir invariante', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({ role: mechanicRole }),
    );

    await expect(run()).resolves.toBeUndefined();
    expect(ownerInvariant.lockWorkshop).toHaveBeenCalled();
    expect(ownerInvariant.assertNotRemovingLastActiveOwner).not.toHaveBeenCalled();
  });
});
