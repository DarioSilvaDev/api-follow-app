import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CreateRoleHandler } from './create-role.handler';
import { CreateRoleCommand } from './create-role.command';

describe('CreateRoleHandler (workshop)', () => {
  let prismaMock: any;
  let permissionCacheMock: any;
  let handler: CreateRoleHandler;

  const dto = {
    code: 'supervisor',
    name: 'Supervisor',
    permissionCodes: ['workshop.roles.create'],
  };

  beforeEach(() => {
    prismaMock = {
      workshop: {
        findUnique: jest.fn().mockResolvedValue({ id: 'w1' }),
      },
      workshopRole: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'r1' }),
      },
      permission: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'p1', code: 'workshop.roles.create', module: 'workshop' },
          ]),
      },
    };
    permissionCacheMock = { clear: jest.fn() };
    handler = new CreateRoleHandler(prismaMock, permissionCacheMock);
  });

  it('crea el rol, valida permisos e invalida la caché', async () => {
    await handler.execute(new CreateRoleCommand('w1', dto));

    expect(prismaMock.workshopRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workshopId: 'w1',
          code: 'supervisor',
          isSystem: false,
        }),
      }),
    );
    expect(permissionCacheMock.clear).toHaveBeenCalled();
  });

  it('rechaza permisos de plataforma en un rol de taller', async () => {
    prismaMock.permission.findMany.mockResolvedValue([
      { id: 'p1', code: 'admin.users.manage', module: 'admin' },
    ]);

    await expect(
      handler.execute(new CreateRoleCommand('w1', dto)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.workshopRole.create).not.toHaveBeenCalled();
    expect(permissionCacheMock.clear).not.toHaveBeenCalled();
  });

  it('rechaza códigos de permiso inexistentes', async () => {
    prismaMock.permission.findMany.mockResolvedValue([]);

    await expect(
      handler.execute(new CreateRoleCommand('w1', dto)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.workshopRole.create).not.toHaveBeenCalled();
  });

  it('lanza NotFound si el taller no existe', async () => {
    prismaMock.workshop.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new CreateRoleCommand('missing', dto)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
