import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { UpdateMemberRoleHandler } from './update-member-role.handler';
import { UpdateMemberRoleCommand } from './update-member-role.command';

/**
 * Administration UpdateMemberRoleHandler — Fase C / R1/R3 + caché completa.
 */
describe('Administration UpdateMemberRoleHandler — last owner + tenant + cache', () => {
  let handler: UpdateMemberRoleHandler;
  let prisma: any;
  let permissionCache: any;
  let ownerInvariant: any;

  const ownerRole = { id: 'r-owner', code: 'owner', isSystem: true };
  const employeeRole = { id: 'r-emp', code: 'employee', isSystem: true };
  const activeUser = { status: 'active', deletedAt: null };

  const member = (overrides: Record<string, unknown> = {}) => ({
    id: 'm-1',
    userId: 'u-1',
    workshopId: 'w1',
    status: 'active' as const,
    role: { id: 'r-owner', code: 'owner', isSystem: true },
    user: activeUser,
    ...overrides,
  });

  beforeEach(() => {
    prisma = {
      workshopMember: { findUnique: jest.fn(), update: jest.fn() },
      workshopRole: { findFirst: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    permissionCache = { invalidateUser: jest.fn(), invalidate: jest.fn() };
    ownerInvariant = {
      lockWorkshop: jest.fn().mockResolvedValue(undefined),
      assertNotRemovingLastActiveOwner: jest.fn().mockResolvedValue(undefined),
    };
    handler = new UpdateMemberRoleHandler(prisma, permissionCache, ownerInvariant);
    prisma.workshopMember.findUnique.mockResolvedValue(member());
    prisma.workshopRole.findFirst.mockResolvedValue(employeeRole);
    prisma.workshopMember.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ ...member(), roleId: data.roleId }),
    );
  });

  const run = (roleId = 'r-emp', workshopId = 'w1') =>
    handler.execute(new UpdateMemberRoleCommand('m-1', roleId, workshopId));

  it('actualiza el rol e invalida la caché COMPLETA del usuario', async () => {
    const updated = await run();

    expect(updated.roleId).toBe('r-emp');
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(permissionCache.invalidate).not.toHaveBeenCalled();
  });

  it('resuelve el rol por (id, workshopId) — R3', async () => {
    await run();

    expect(prisma.workshopRole.findFirst).toHaveBeenCalledWith({
      where: { id: 'r-emp', workshopId: 'w1' },
      select: { id: true, code: true, isSystem: true },
    });
  });

  it('rol de otro taller → 400 sin escribir', async () => {
    prisma.workshopRole.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
  });

  it('democión del último Owner → 409 sin escribir', async () => {
    ownerInvariant.assertNotRemovingLastActiveOwner.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(run()).rejects.toThrow(ConflictException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
    expect(permissionCache.invalidateUser).not.toHaveBeenCalled();
  });

  it('asignar owner a un no-owner no exige el invariante (solo lock)', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({
        role: { id: 'r-emp', code: 'employee', isSystem: true },
      }),
    );
    prisma.workshopRole.findFirst.mockResolvedValue(ownerRole);

    await run('r-owner');

    expect(ownerInvariant.lockWorkshop).toHaveBeenCalled();
    expect(ownerInvariant.assertNotRemovingLastActiveOwner).not.toHaveBeenCalled();
  });

  it('memberId de otro taller o inactive → 404', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member({ workshopId: 'w-other' }),
    );
    await expect(run()).rejects.toThrow(NotFoundException);

    prisma.workshopMember.findUnique.mockResolvedValue(member({ status: 'inactive' }));
    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workshopMember.update).not.toHaveBeenCalled();
  });
});
