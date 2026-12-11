import { EventEmitter2 } from '@nestjs/event-emitter';
import { UpdateRolePermissionsHandler } from './update-role-permissions.handler';
import { UpdateRolePermissionsCommand } from './update-role-permissions.command';

/**
 * UpdateRolePermissionsHandler (system roles) — Fase C / R7.
 * Antes: clear() global. Ahora: invalidación dirigida por usuario asignado.
 */
describe('UpdateRolePermissionsHandler — targeted cache invalidation (R7)', () => {
  let handler: UpdateRolePermissionsHandler;
  let prisma: any;
  let eventEmitter: { emit: jest.Mock };
  let permissionCache: { invalidateUser: jest.Mock; clear: jest.Mock };

  beforeEach(() => {
    prisma = {
      systemRole: {
        findUnique: jest.fn().mockResolvedValue({ id: 'sr-1', type: 'admin' }),
      },
      permission: { findMany: jest.fn().mockResolvedValue([{ id: 'p-1', code: 'admin.workshops.list' }]) },
      systemRolePermission: { deleteMany: jest.fn(), createMany: jest.fn() },
      systemRoleAssignment: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ userId: 'u-1' }, { userId: 'u-2' }]),
      },
      $transaction: jest.fn().mockResolvedValue(undefined),
    };
    eventEmitter = { emit: jest.fn() };
    permissionCache = { invalidateUser: jest.fn(), clear: jest.fn() };
    handler = new UpdateRolePermissionsHandler(
      prisma,
      eventEmitter as unknown as EventEmitter2,
      permissionCache as any,
    );
  });

  it('invalida a CADA usuario asignado al rol y NO hace clear() global', async () => {
    await handler.execute(new UpdateRolePermissionsCommand('sr-1', ['p-1']));

    expect(prisma.systemRoleAssignment.findMany).toHaveBeenCalledWith({
      where: { roleId: 'sr-1' },
      select: { userId: true },
    });
    expect(permissionCache.invalidateUser).toHaveBeenCalledTimes(2);
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-2');
    expect(permissionCache.clear).not.toHaveBeenCalled();
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'admin.role.permissions_updated',
      expect.anything(),
    );
  });
});
