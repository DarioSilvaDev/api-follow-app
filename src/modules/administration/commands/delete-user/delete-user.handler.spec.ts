import { ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DeleteUserHandler } from './delete-user.handler';
import { DeleteUserCommand } from './delete-user.command';
import { SuperAdminService } from '../../../../common/authorization/super-admin.service';

/**
 * Administration DeleteUserHandler — Fase C / R1 (soft-delete dentro de tx).
 */
describe('Administration DeleteUserHandler — last owner guard', () => {
  let handler: DeleteUserHandler;
  let prisma: any;
  let eventEmitter: { emit: jest.Mock };
  let permissionCache: { invalidateUser: jest.Mock };
  let userSessionCache: { invalidate: jest.Mock };
  let ownerInvariant: { assertUserDeactivationAllowed: jest.Mock };

  const currentUser = { id: 'admin-1', email: 'admin@test.com' };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn() },
      systemRole: { findUnique: jest.fn().mockResolvedValue(null) },
      systemRoleAssignment: { findUnique: jest.fn(), count: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    prisma.user.findUnique.mockResolvedValue({ id: 'u-1' });
    prisma.user.update.mockResolvedValue({ id: 'u-1' });
    eventEmitter = { emit: jest.fn() };
    permissionCache = { invalidateUser: jest.fn() };
    userSessionCache = { invalidate: jest.fn() };
    ownerInvariant = {
      assertUserDeactivationAllowed: jest.fn().mockResolvedValue(undefined),
    };
    handler = new DeleteUserHandler(
      prisma,
      eventEmitter as unknown as EventEmitter2,
      permissionCache as any,
      userSessionCache as any,
      ownerInvariant as any,
      new SuperAdminService(prisma),
    );
  });

  it('soft-delete → verifica invariante antes de escribir y luego invalida', async () => {
    await handler.execute(new DeleteUserCommand('u-1'), currentUser);

    expect(ownerInvariant.assertUserDeactivationAllowed).toHaveBeenCalledWith({
      tx: prisma,
      userId: 'u-1',
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { deletedAt: expect.any(Date) },
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'admin.user.deleted',
      expect.anything(),
    );
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(userSessionCache.invalidate).toHaveBeenCalledWith('u-1');
  });

  it('único Owner activo en algún taller → 409 sin escribir', async () => {
    ownerInvariant.assertUserDeactivationAllowed.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(
      handler.execute(new DeleteUserCommand('u-1'), currentUser),
    ).rejects.toThrow(ConflictException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });
});
