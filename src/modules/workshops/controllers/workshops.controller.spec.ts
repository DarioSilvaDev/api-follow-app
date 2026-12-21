// uuid@14 es ESM-only; se mockea antes de importar (el controller transita
// handlers que usan StorageR2Service) — patrón del resto de specs del repo.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';

import { WorkshopsController } from './workshops.controller';
import { SetBusinessHoursHandler } from '../commands/set-business-hours/set-business-hours.handler';
import { PERMISSIONS_KEY } from '../../../common/decorators/permissions.decorator';
import { ContextGuard } from '../../../common/context/guards/context.guard';
import { WorkshopGuard } from '../../../common/guards/workshop.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';

/**
 * WorkshopsController — Fase B2 (lecturas WORKSHOP protegidas) + Fase C
 * (listado de invitaciones sin token).
 */
describe('WorkshopsController — protected workshop reads', () => {
  function metadataFor(method: string, key: string) {
    return Reflect.getMetadata(
      key,
      (WorkshopsController.prototype as Record<string, unknown>)[method] as object,
    );
  }

  const protectedReads: Array<[string, string]> = [
    ['getMembers', 'member.list'],
    ['getInvitations', 'member.invitation.list'],
    ['listSpecialties', 'workshop.specialties.list'],
    ['listRoles', 'workshop.roles.list'],
  ];

  it.each(protectedReads)(
    '%s exige ContextGuard → WorkshopGuard → PermissionsGuard con @Permissions(%s)',
    (method, permission) => {
      const guards = (metadataFor(method, GUARDS_METADATA) ?? []) as Function[];
      expect(guards).toContain(ContextGuard);
      expect(guards).toContain(WorkshopGuard);
      expect(guards).toContain(PermissionsGuard);
      expect(guards.indexOf(ContextGuard)).toBeLessThan(
        guards.indexOf(WorkshopGuard),
      );
      expect(guards.indexOf(WorkshopGuard)).toBeLessThan(
        guards.indexOf(PermissionsGuard),
      );
      expect(metadataFor(method, PERMISSIONS_KEY)).toEqual([permission]);
    },
  );

  it('PATCH :id/branches/:branchId exige WorkshopGuard → PermissionsGuard con workshop.branch.update', () => {
    const guards = (metadataFor(
      'updateBranch',
      GUARDS_METADATA,
    ) ?? []) as Function[];
    expect(guards).toContain(WorkshopGuard);
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
    expect(metadataFor('updateBranch', PERMISSIONS_KEY)).toEqual([
      'workshop.branch.update',
    ]);
  });

  it('GET :id/invitations NO expone token ni PII de invitedBy (Fase C)', async () => {
    const handler = {
      execute: jest.fn().mockResolvedValue([
        {
          id: 'inv-1',
          workshopId: 'w-1',
          roleId: 'r-1',
          invitedById: 'u-9',
          email: 'invitee@test.com',
          token: 'secret-token',
          expiresAt: new Date(),
          status: 'pending',
          acceptedAt: null,
          createdAt: new Date(),
          role: { id: 'r-1', code: 'employee', name: 'Employee' },
        },
      ]),
    };
    const personalCtx = { type: 'PERSONAL', userId: 'u-1' } as const;
    const controller = Object.create(WorkshopsController.prototype);
    controller.getInvitationsHandler = handler;

    const result = await controller.getInvitations('w-1', personalCtx);

    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('token');
    expect(result[0]).not.toHaveProperty('invitedBy');
    expect(result[0]).toMatchObject({
      id: 'inv-1',
      workshopId: 'w-1',
      invitedById: 'u-9',
      status: 'pending',
    });
  });

  it('WORKSHOP con params.id distinto del contexto → 403 sin ejecutar el handler', async () => {
    const handler = { execute: jest.fn() };
    const workshopCtx = {
      type: 'WORKSHOP',
      userId: 'u-1',
      workshopId: 'w-1',
      memberId: 'm-1',
      roleId: 'r-1',
    } as const;

    const controller = Object.create(WorkshopsController.prototype);
    controller.getMembersHandler = handler;

    await expect(controller.getMembers('w-2', workshopCtx)).rejects.toThrow(
      ForbiddenException,
    );
    expect(handler.execute).not.toHaveBeenCalled();
  });

  describe('setBusinessHours', () => {
    const dto = {
      hours: [{ weekday: 1, opensAt: '09:00', closesAt: '18:00' }],
    };
    const workshopCtx = {
      type: 'WORKSHOP',
      userId: 'u-1',
      workshopId: 'w-a',
      memberId: 'm-1',
      roleId: 'r-1',
    } as const;

    function buildController() {
      const branches = [
        { id: 'b-a', workshopId: 'w-a' },
        { id: 'b-b', workshopId: 'w-b' },
      ];
      const prisma = {
        workshopBranch: {
          findFirst: jest.fn(
            ({ where }: { where: { id: string; workshopId: string } }) =>
              Promise.resolve(
                branches.find(
                  (b) =>
                    b.id === where.id && b.workshopId === where.workshopId,
                ) ?? null,
              ),
          ),
        },
        businessHour: {
          deleteMany: jest.fn(),
          createMany: jest.fn(),
          findMany: jest.fn().mockResolvedValue([]),
        },
      };
      const controller = Object.create(WorkshopsController.prototype);
      controller.setBusinessHoursHandler = new SetBusinessHoursHandler(
        prisma as never,
      );
      return { controller, prisma };
    }

    it('WORKSHOP A + sucursal de B → 404 sin borrar horarios', async () => {
      const { controller, prisma } = buildController();

      await expect(
        controller.setBusinessHours('w-a', 'b-b', dto, workshopCtx),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.businessHour.deleteMany).not.toHaveBeenCalled();
    });

    it('WORKSHOP A con params.id B → 403 sin ejecutar el handler', async () => {
      const handler = { execute: jest.fn() };
      const controller = Object.create(WorkshopsController.prototype);
      controller.setBusinessHoursHandler = handler;

      await expect(
        controller.setBusinessHours('w-b', 'b-a', dto, workshopCtx),
      ).rejects.toThrow(ForbiddenException);
      expect(handler.execute).not.toHaveBeenCalled();
    });

    it('WORKSHOP A + sucursal de A → reemplaza horarios', async () => {
      const { controller, prisma } = buildController();

      await controller.setBusinessHours('w-a', 'b-a', dto, workshopCtx);

      expect(prisma.workshopBranch.findFirst).toHaveBeenCalledWith({
        where: { id: 'b-a', workshopId: 'w-a' },
      });
      expect(prisma.businessHour.deleteMany).toHaveBeenCalledWith({
        where: { branchId: 'b-a' },
      });
    });
  });
});
