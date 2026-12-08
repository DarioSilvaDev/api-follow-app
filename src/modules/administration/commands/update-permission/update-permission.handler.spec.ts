import { ConflictException, NotFoundException } from '@nestjs/common';
import { UpdatePermissionHandler } from './update-permission.handler';
import { UpdatePermissionCommand } from './update-permission.command';

describe('UpdatePermissionHandler (full field update)', () => {
  let prismaMock: any;
  let handler: UpdatePermissionHandler;

  const permission = {
    id: 'p1',
    module: 'workshop',
    resource: 'inventory',
    action: 'read',
    code: 'workshop.inventory.read',
    description: 'Read inventory',
  };

  beforeEach(() => {
    prismaMock = {
      permission: {
        findUnique: jest.fn().mockResolvedValue(permission),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockImplementation(({ where, data }) => ({
          id: where.id,
          ...permission,
          ...data,
        })),
      },
    };
    handler = new UpdatePermissionHandler(prismaMock);
  });

  it('actualiza solo la descripción cuando no se envían componentes', async () => {
    await handler.execute(
      new UpdatePermissionCommand('p1', { description: 'Nueva desc' }),
    );

    expect(prismaMock.permission.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { description: 'Nueva desc' },
    });
    expect(prismaMock.permission.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ code: expect.any(String) }) }),
    );
  });

  it('recalcula el code cuando se cambian module/resource/action', async () => {
    await handler.execute(
      new UpdatePermissionCommand('p1', {
        module: 'vehicle',
        resource: 'catalog',
        action: 'write',
      }),
    );

    expect(prismaMock.permission.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: expect.objectContaining({
        module: 'vehicle',
        resource: 'catalog',
        action: 'write',
        code: 'vehicle.catalog.write',
      }),
    });
  });

  it('mezcla componentes nuevos con valores existentes', async () => {
    await handler.execute(
      new UpdatePermissionCommand('p1', { action: 'delete' }),
    );

    expect(prismaMock.permission.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: {
        action: 'delete',
        code: 'workshop.inventory.delete',
      },
    });
  });

  it('lanza 409 si el nuevo code ya existe en otro permiso', async () => {
    prismaMock.permission.findUnique.mockResolvedValue(permission);
    prismaMock.permission.findFirst.mockResolvedValue({ id: 'other' });

    await expect(
      handler.execute(
        new UpdatePermissionCommand('p1', {
          module: 'admin',
          resource: 'users',
          action: 'manage',
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.permission.update).not.toHaveBeenCalled();
  });

  it('lanza NotFound si el permiso no existe', async () => {
    prismaMock.permission.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(
        new UpdatePermissionCommand('missing', { description: 'x' }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
