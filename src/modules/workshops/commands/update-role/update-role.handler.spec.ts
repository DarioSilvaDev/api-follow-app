import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UpdateRoleHandler } from './update-role.handler';
import { UpdateRoleCommand } from './update-role.command';

/**
 * UpdateRoleHandler (workshop) — Fase D / D-8.
 * Roles del sistema: solo `permissionCodes`; identidad protegida.
 * Auditoría before/after y fanout de caché por rol.
 */
describe('UpdateRoleHandler (workshop) — system roles configurable by permission', () => {
  let handler: UpdateRoleHandler;
  let prisma: any;
  let roleCacheInvalidator: { invalidateWorkshopRole: jest.Mock };
  let audit: { record: jest.Mock };

  const ownerRole = {
    id: 'r-owner',
    workshopId: 'w1',
    code: 'owner',
    name: 'Owner',
    description: null,
    priority: 100,
    isSystem: true,
    permissions: [
      { permission: { code: 'member.role.update' } },
      { permission: { code: 'workshop.roles.update' } },
    ],
  };
  const OWNER_RECOVERY = [
    'member.role.update',
    'member.remove',
    'member.invite',
    'member.list',
    'workshop.roles.update',
    'workshop.roles.list',
  ];
  const asPermissions = (codes: string[]) =>
    codes.map((code, index) => ({ id: `p-${index}`, code, module: 'x' }));
  const customRole = {
    id: 'r-custom',
    workshopId: 'w1',
    code: 'supervisor',
    name: 'Supervisor',
    description: null,
    priority: 50,
    isSystem: false,
    permissions: [{ permission: { code: 'workshop.roles.list' } }],
  };

  beforeEach(() => {
    prisma = {
      workshopRole: { findFirst: jest.fn(), update: jest.fn() },
      workshopRolePermission: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      permission: { findMany: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    roleCacheInvalidator = {
      invalidateWorkshopRole: jest.fn().mockResolvedValue(undefined),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    handler = new UpdateRoleHandler(
      prisma,
      roleCacheInvalidator as any,
      audit as any,
    );
  });

  function arrange(opts: {
    role: any;
    updated?: any;
    permissions?: Array<{ id: string; code: string; module: string }>;
  }) {
    prisma.workshopRole.findFirst.mockResolvedValue(opts.role);
    prisma.permission.findMany.mockResolvedValue(opts.permissions ?? []);
    prisma.workshopRole.update.mockImplementation(({ data }: any) =>
      Promise.resolve(
        opts.updated ?? {
          ...opts.role,
          ...data,
          permissions: (opts.permissions ?? []).map((p) => ({
            permission: { code: p.code },
          })),
        },
      ),
    );
  }

  it('rol del sistema: permite cambiar SOLO permisos y audita before/after', async () => {
    arrange({
      role: ownerRole,
      permissions: asPermissions(OWNER_RECOVERY),
    });

    await handler.execute(
      new UpdateRoleCommand(
        'w1',
        'r-owner',
        { permissionCodes: OWNER_RECOVERY },
        'actor-1',
      ),
    );

    expect(prisma.workshopRolePermission.deleteMany).toHaveBeenCalledWith({
      where: { roleId: 'r-owner' },
    });
    expect(prisma.workshopRole.update).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId: 'w1',
        actorUserId: 'actor-1',
        event: 'workshop.role.updated',
        entityId: 'r-owner',
        before: expect.objectContaining({
          isSystem: true,
          permissionCodes: ['member.role.update', 'workshop.roles.update'],
        }),
        after: expect.objectContaining({
          permissionCodes: [...OWNER_RECOVERY].sort(),
        }),
      }),
    );
    expect(roleCacheInvalidator.invalidateWorkshopRole).toHaveBeenCalledWith(
      'r-owner',
      'w1',
    );
  });

  it('owner: no puede quitar un permiso de recuperación → 409 sin escribir ni auditar', async () => {
    const reduced = OWNER_RECOVERY.slice(1);
    arrange({ role: ownerRole, permissions: asPermissions(reduced) });

    await expect(
      handler.execute(
        new UpdateRoleCommand(
          'w1',
          'r-owner',
          { permissionCodes: reduced },
          'actor-1',
        ),
      ),
    ).rejects.toThrow(ConflictException);
    expect(prisma.workshopRole.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(
      roleCacheInvalidator.invalidateWorkshopRole,
    ).not.toHaveBeenCalled();
  });

  it('rol de sistema no-owner (mechanic) no exige el set de recuperación', async () => {
    arrange({
      role: { ...ownerRole, id: 'r-mech', code: 'mechanic' },
      permissions: [],
    });

    await expect(
      handler.execute(
        new UpdateRoleCommand('w1', 'r-mech', { permissionCodes: [] }),
      ),
    ).resolves.toBeDefined();
    expect(prisma.workshopRole.update).toHaveBeenCalled();
  });

  it.each(['name', 'description', 'priority'] as const)(
    'rol del sistema: rechaza modificar %s',
    async (field) => {
      arrange({ role: ownerRole });

      await expect(
        handler.execute(
          new UpdateRoleCommand('w1', 'r-owner', { [field]: 'x' } as any),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.workshopRole.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('rol del sistema sin permissionCodes → 400 (nada que actualizar)', async () => {
    arrange({ role: ownerRole });

    await expect(
      handler.execute(new UpdateRoleCommand('w1', 'r-owner', {})),
    ).rejects.toThrow(BadRequestException);
  });

  it('rol custom: sigue permitiendo identidad + permisos', async () => {
    arrange({
      role: customRole,
      permissions: [{ id: 'p-2', code: 'workshop.roles.create', module: 'workshop' }],
    });

    await handler.execute(
      new UpdateRoleCommand('w1', 'r-custom', {
        name: 'Supervisor 2',
        priority: 80,
        permissionCodes: ['workshop.roles.create'],
      }),
    );

    expect(prisma.workshopRole.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { name: 'Supervisor 2', priority: 80 },
      }),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it('rol de otro taller → 404 sin escribir ni auditar', async () => {
    prisma.workshopRole.findFirst.mockResolvedValue(null);

    await expect(
      handler.execute(new UpdateRoleCommand('w1', 'r-x', { permissionCodes: [] })),
    ).rejects.toThrow(NotFoundException);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('permiso de plataforma → 400 sin escribir', async () => {
    arrange({
      role: ownerRole,
      permissions: [{ id: 'p-9', code: 'admin.users.manage', module: 'admin' }],
    });

    await expect(
      handler.execute(
        new UpdateRoleCommand('w1', 'r-owner', {
          permissionCodes: ['admin.users.manage'],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.workshopRole.update).not.toHaveBeenCalled();
  });

  it('código de permiso inexistente → 400', async () => {
    arrange({ role: ownerRole, permissions: [] });

    await expect(
      handler.execute(
        new UpdateRoleCommand('w1', 'r-owner', { permissionCodes: ['nope'] }),
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
