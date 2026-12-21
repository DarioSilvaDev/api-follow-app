import { ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UserStatus } from '@prisma/client';
import { UpdateUserStatusHandler } from './update-user-status.handler';
import { UpdateUserStatusCommand } from './update-user-status.command';
import { SuperAdminService } from '../../../../common/authorization/super-admin.service';

/**
 * Administration UpdateUserStatusHandler — Fase C / R1.
 * Bajar del estado `active` valida el invariante en tx; reactivar no.
 */
describe('Administration UpdateUserStatusHandler — last owner guard', () => {
  let handler: UpdateUserStatusHandler;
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
      systemRoleAssignment: { findUnique: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    prisma.user.findUnique.mockResolvedValue({ id: 'u-1', status: 'active' });
    prisma.user.update.mockResolvedValue({ id: 'u-1' });
    eventEmitter = { emit: jest.fn() };
    permissionCache = { invalidateUser: jest.fn() };
    userSessionCache = { invalidate: jest.fn() };
    ownerInvariant = {
      assertUserDeactivationAllowed: jest.fn().mockResolvedValue(undefined),
    };
    handler = new UpdateUserStatusHandler(
      prisma,
      eventEmitter as unknown as EventEmitter2,
      permissionCache as any,
      userSessionCache as any,
      ownerInvariant as any,
      new SuperAdminService(prisma),
    );
  });

  it('suspender → verifica invariante en tx ANTES de escribir', async () => {
    await handler.execute(
      new UpdateUserStatusCommand('u-1', UserStatus.suspended),
      currentUser,
    );

    const invariantOrder =
      ownerInvariant.assertUserDeactivationAllowed.mock.invocationCallOrder[0];
    const updateOrder = prisma.user.update.mock.invocationCallOrder[0];
    expect(ownerInvariant.assertUserDeactivationAllowed).toHaveBeenCalledWith({
      tx: prisma,
      userId: 'u-1',
    });
    expect(invariantOrder).toBeLessThan(updateOrder);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { status: UserStatus.suspended },
    });
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(userSessionCache.invalidate).toHaveBeenCalledWith('u-1');
  });

  it('último Owner → 409 propagado sin escribir ni emitir evento', async () => {
    ownerInvariant.assertUserDeactivationAllowed.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(
      handler.execute(
        new UpdateUserStatusCommand('u-1', UserStatus.suspended),
        currentUser,
      ),
    ).rejects.toThrow(ConflictException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('reactivar (active) → NO evalúa el invariante', async () => {
    await handler.execute(
      new UpdateUserStatusCommand('u-1', UserStatus.active),
      currentUser,
    );

    expect(ownerInvariant.assertUserDeactivationAllowed).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalled();
  });
});
