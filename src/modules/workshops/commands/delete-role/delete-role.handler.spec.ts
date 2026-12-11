import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DeleteRoleHandler } from './delete-role.handler';
import { DeleteRoleCommand } from './delete-role.command';

/**
 * DeleteRoleHandler (workshop) — Fase D: auditoría en la misma transacción,
 * rol de sistema protegido y sin miembros/invitaciones asociadas.
 */
describe('DeleteRoleHandler (workshop) — audit + protections', () => {
  let handler: DeleteRoleHandler;
  let prisma: any;
  let roleCacheInvalidator: { invalidateWorkshopRole: jest.Mock };
  let audit: { record: jest.Mock };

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
      workshopRole: { findFirst: jest.fn(), delete: jest.fn() },
      workshopMember: { count: jest.fn().mockResolvedValue(0) },
      workshopInvitation: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    roleCacheInvalidator = {
      invalidateWorkshopRole: jest.fn().mockResolvedValue(undefined),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    handler = new DeleteRoleHandler(
      prisma,
      roleCacheInvalidator as any,
      audit as any,
    );
    prisma.workshopRole.findFirst.mockResolvedValue(customRole);
  });

  it('borra, audita el estado previo e invalida miembros del rol', async () => {
    await handler.execute(new DeleteRoleCommand('w1', 'r-custom', 'actor-1'));

    expect(prisma.workshopRole.delete).toHaveBeenCalledWith({
      where: { id: 'r-custom' },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId: 'w1',
        actorUserId: 'actor-1',
        event: 'workshop.role.deleted',
        entityId: 'r-custom',
        before: expect.objectContaining({
          code: 'supervisor',
          permissionCodes: ['workshop.roles.list'],
        }),
      }),
    );
    expect(audit.record.mock.calls[0][0]).not.toHaveProperty('after');
    expect(roleCacheInvalidator.invalidateWorkshopRole).toHaveBeenCalledWith(
      'r-custom',
      'w1',
    );
  });

  it('rol de sistema → 403 sin borrar ni auditar', async () => {
    prisma.workshopRole.findFirst.mockResolvedValue({
      ...customRole,
      isSystem: true,
      code: 'owner',
    });

    await expect(
      handler.execute(new DeleteRoleCommand('w1', 'r-owner')),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.workshopRole.delete).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rol con miembros → 400 sin borrar', async () => {
    prisma.workshopMember.count.mockResolvedValue(1);

    await expect(
      handler.execute(new DeleteRoleCommand('w1', 'r-custom')),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.workshopRole.delete).not.toHaveBeenCalled();
  });
});
