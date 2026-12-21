import { ForbiddenException } from '@nestjs/common';
import { WorkshopStatsHandler } from './workshop-stats.handler';

/**
 * P1-03 (F-13) — el dashboard de taller se decide por permisos de gestión,
 * no por `role.code`.
 */
describe('WorkshopStatsHandler — gate por permisos', () => {
  let handler: WorkshopStatsHandler;
  let prisma: {
    workshopMember: { findUnique: jest.Mock };
    workshop: { findUnique: jest.Mock };
    workOrder: { count: jest.Mock; groupBy: jest.Mock };
    estimate: { count: jest.Mock };
    appointment: { findMany: jest.Mock };
    vehicleTransferEvent: { findMany: jest.Mock };
  };

  const workshopId = 'w1';
  const userId = 'u1';

  const member = (
    status: string,
    permissionCodes: string[],
  ): unknown => ({
    status,
    role: {
      permissions: permissionCodes.map((code) => ({
        permission: { code },
      })),
    },
  });

  beforeEach(() => {
    prisma = {
      workshopMember: { findUnique: jest.fn() },
      workshop: { findUnique: jest.fn().mockResolvedValue({ id: workshopId }) },
      workOrder: {
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      estimate: { count: jest.fn().mockResolvedValue(0) },
      appointment: { findMany: jest.fn().mockResolvedValue([]) },
      vehicleTransferEvent: { findMany: jest.fn().mockResolvedValue([]) },
    };
    handler = new WorkshopStatsHandler(prisma as never);
  });

  it('miembro inexistente o inactivo → 403', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member('inactive', ['workshop.update']),
    );

    await expect(handler.execute(workshopId, userId)).rejects.toThrow(
      new ForbiddenException('Not an active member of this workshop'),
    );
  });

  it('rol sin permisos de gestión (mecánico) → 403', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member('active', [
        'workorder.create',
        'workorder.list',
        'history.view',
      ]),
    );

    await expect(handler.execute(workshopId, userId)).rejects.toThrow(
      new ForbiddenException(
        'Insufficient permissions for workshop dashboard',
      ),
    );
  });

  it('rol con un permiso de gestión (owner o custom admin) → resuelve', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      member('active', ['workshop.update']),
    );

    await expect(handler.execute(workshopId, userId)).resolves.toBeDefined();
  });

  it('no depende de role.code: un rol custom con member.role.update pasa', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue({
      status: 'active',
      role: {
        code: 'recepcionista',
        permissions: [{ permission: { code: 'member.role.update' } }],
      },
    });

    await expect(handler.execute(workshopId, userId)).resolves.toBeDefined();
  });
});
