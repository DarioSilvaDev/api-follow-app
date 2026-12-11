import { ConflictException, NotFoundException } from '@nestjs/common';
import { DeletePermissionHandler } from './delete-permission.handler';
import { DeletePermissionCommand } from './delete-permission.command';

const emptyCounts = {
  systemRolePermissions: 0,
  workshopRolePermissions: 0,
  dealershipRolePermissions: 0,
  planPermissions: 0,
  vehicleAccessPermissions: 0,
  vehicleSharePermissions: 0,
};

describe('DeletePermissionHandler', () => {
  let prismaMock: any;
  let handler: DeletePermissionHandler;

  beforeEach(() => {
    prismaMock = {
      permission: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p1',
          code: 'workshop.inventory.read',
          _count: emptyCounts,
        }),
        delete: jest.fn().mockResolvedValue(undefined),
      },
    };
    handler = new DeletePermissionHandler(prismaMock);
  });

  it('borra un permiso sin asignaciones', async () => {
    await handler.execute(new DeletePermissionCommand('p1'));

    expect(prismaMock.permission.delete).toHaveBeenCalledWith({
      where: { id: 'p1' },
    });
  });

  it('bloquea el borrado si el permiso está asignado a un system role', async () => {
    prismaMock.permission.findUnique.mockResolvedValue({
      id: 'p1',
      code: 'admin.users.manage',
      _count: { ...emptyCounts, systemRolePermissions: 1 },
    });

    await expect(
      handler.execute(new DeletePermissionCommand('p1')),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.permission.delete).not.toHaveBeenCalled();
  });

  it('bloquea el borrado si el permiso está asignado a un rol de tenant', async () => {
    prismaMock.permission.findUnique.mockResolvedValue({
      id: 'p1',
      code: 'workshop.roles.create',
      _count: { ...emptyCounts, workshopRolePermissions: 2 },
    });

    await expect(
      handler.execute(new DeletePermissionCommand('p1')),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.permission.delete).not.toHaveBeenCalled();
  });

  it('lanza NotFound si el permiso no existe', async () => {
    prismaMock.permission.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new DeletePermissionCommand('missing')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
