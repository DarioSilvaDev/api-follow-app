import { ConflictException, NotFoundException } from '@nestjs/common';
import { RemoveMemberHandler } from './remove-member.handler';
import { RemoveMemberCommand } from './remove-member.command';

/**
 * RemoveMemberHandler (workshops) — Fase C / R1/R3.
 */
describe('RemoveMemberHandler — last active owner + tenant binding', () => {
  let handler: RemoveMemberHandler;
  let prisma: any;
  let permissionCache: any;
  let ownerInvariant: any;

  const ownerRole = { id: 'r-owner', workshopId: 'w1', code: 'owner', isSystem: true };
  const mechanicRole = {
    id: 'r-mech',
    workshopId: 'w1',
    code: 'mechanic',
    isSystem: true,
  };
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
    permissionCache = { invalidateUser: jest.fn() };
    ownerInvariant = {
      lockWorkshop: jest.fn().mockResolvedValue(undefined),
      assertNotRemovingLastActiveOwner: jest.fn().mockResolvedValue(undefined),
    };
    handler = new RemoveMemberHandler(prisma, permissionCache, ownerInvariant);
    prisma.workshopMember.findUnique.mockResolvedValue(member());
    prisma.workshopMember.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ ...member(), ...data }),
    );
  });

  const run = (memberId = 'm-1', workshopId = 'w1') =>
    handler.execute(new RemoveMemberCommand(memberId, workshopId));

  it('marca inactive + leftAt e invalida la caché completa del usuario', async () => {
    await run();

    expect(prisma.workshopMember.update).toHaveBeenCalledWith({
      where: { id: 'm-1' },
      data: { status: 'inactive', leftAt: expect.any(Date) },
    });
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
  });

  it('bloquea el taller y valida el invariante cuando se baja un Owner activo', async () => {
    await run();

    expect(ownerInvariant.lockWorkshop).toHaveBeenCalledWith(
      prisma,
      'w1',
    );
    expect(ownerInvariant.assertNotRemovingLastActiveOwner).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId: 'w1',
        memberId: 'm-1',
        action: 'member.remove',
      }),
    );
  });

  it('último Owner → 409 y NO se escribe', async () => {
    ownerInvariant.assertNotRemovingLastActiveOwner.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(run()).rejects.toThrow(ConflictException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
    expect(permissionCache.invalidateUser).not.toHaveBeenCalled();
  });

  it('miembro inactivo o rol no-owner → bloquea pero no exige invariante', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({ status: 'inactive', role: mechanicRole }),
    );

    await expect(run()).resolves.toBeUndefined();
    expect(ownerInvariant.lockWorkshop).toHaveBeenCalled();
    expect(
      ownerInvariant.assertNotRemovingLastActiveOwner,
    ).not.toHaveBeenCalled();
  });

  it('memberId de otro taller → 404 sin escribir', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({ workshopId: 'w-other' }),
    );

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
  });
});
