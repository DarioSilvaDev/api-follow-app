import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CreateRoleHandler } from './create-role.handler';
import { CreateRoleCommand } from './create-role.command';
import { RoleCacheInvalidator } from '../../../../common/authorization/role-cache-invalidator.service';

describe('CreateRoleHandler (workshop)', () => {
  let prismaMock: any;
  let permissionCacheMock: { clear: jest.Mock; invalidateUser: jest.Mock };
  let roleCacheInvalidatorMock: { invalidateWorkshopRole: jest.Mock };
  let auditMock: any;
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
      workshopMember: {
        // Solo el miembro activo del taller del rol: el invalidator filtra por
        // workshopId, así que un miembro de otro taller nunca aparece.
        findMany: jest.fn().mockResolvedValue([{ userId: 'u-member-w1' }]),
      },
      workshopRole: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'r1',
          code: 'supervisor',
          name: 'Supervisor',
          description: null,
          priority: 0,
          isSystem: false,
          permissions: [
            { permission: { code: 'workshop.roles.create' } },
          ],
        }),
      },
      permission: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'p1', code: 'workshop.roles.create', module: 'workshop' },
          ]),
      },
    };
    prismaMock.$transaction = jest.fn((cb: (tx: any) => unknown) =>
      cb(prismaMock),
    );
    permissionCacheMock = { clear: jest.fn(), invalidateUser: jest.fn() };
    roleCacheInvalidatorMock = {
      invalidateWorkshopRole: jest.fn().mockResolvedValue(undefined),
    };
    auditMock = { record: jest.fn().mockResolvedValue(undefined) };
    handler = new CreateRoleHandler(
      prismaMock,
      roleCacheInvalidatorMock as any,
      auditMock,
    );
  });

  it('crea el rol, valida permisos, audita e invalida el rol acotado', async () => {
    await handler.execute(new CreateRoleCommand('w1', dto, 'actor-1'));

    expect(prismaMock.workshopRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workshopId: 'w1',
          code: 'supervisor',
          isSystem: false,
        }),
      }),
    );
    expect(
      roleCacheInvalidatorMock.invalidateWorkshopRole,
    ).toHaveBeenCalledWith('r1', 'w1');
    expect(auditMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId: 'w1',
        actorUserId: 'actor-1',
        event: 'workshop.role.created',
        entityType: 'workshop-role',
        entityId: 'r1',
        after: expect.objectContaining({
          code: 'supervisor',
          permissionCodes: ['workshop.roles.create'],
        }),
      }),
    );
  });

  it('no limpia la caché global y solo invalida miembros del taller del rol', async () => {
    const realInvalidator = new RoleCacheInvalidator(
      prismaMock,
      permissionCacheMock as any,
    );
    const realHandler = new CreateRoleHandler(
      prismaMock,
      realInvalidator,
      auditMock,
    );

    await realHandler.execute(new CreateRoleCommand('w1', dto, 'actor-1'));

    expect(permissionCacheMock.clear).not.toHaveBeenCalled();
    expect(prismaMock.workshopMember.findMany).toHaveBeenCalledWith({
      where: { roleId: 'r1', workshopId: 'w1', status: 'active' },
      select: { userId: true },
    });
    expect(permissionCacheMock.invalidateUser).toHaveBeenCalledWith(
      'u-member-w1',
    );
    // Un miembro de otro taller no está en el resultado del invalidator.
    expect(permissionCacheMock.invalidateUser).not.toHaveBeenCalledWith(
      'u-member-w2',
    );
    expect(permissionCacheMock.invalidateUser).toHaveBeenCalledTimes(1);
  });

  it('rechaza permisos de plataforma en un rol de taller', async () => {
    prismaMock.permission.findMany.mockResolvedValue([
      { id: 'p1', code: 'admin.users.manage', module: 'admin' },
    ]);

    await expect(
      handler.execute(new CreateRoleCommand('w1', dto)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.workshopRole.create).not.toHaveBeenCalled();
    expect(
      roleCacheInvalidatorMock.invalidateWorkshopRole,
    ).not.toHaveBeenCalled();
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
