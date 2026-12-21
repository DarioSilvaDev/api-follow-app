import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GrantAccessHandler } from './grant-access.handler';
import { GrantAccessCommand } from './grant-access.command';

/**
 * P0-05 (F-06): `grant-access` solo puede otorgar permisos existentes del
 * catálogo `module = 'vehicle'`.
 */
describe('GrantAccessHandler — P0-05 (F-06) permission catalog validation', () => {
  let handler: GrantAccessHandler;
  let prisma: {
    vehicle: { findUnique: jest.Mock };
    vehicleAccess: { upsert: jest.Mock };
    permission: { findMany: jest.Mock };
    vehicleAccessPermission: { createMany: jest.Mock };
  };

  const vehicleId = 'v-1';
  const userId = 'u-target';
  const grantedByUserId = 'u-owner';

  beforeEach(() => {
    prisma = {
      vehicle: { findUnique: jest.fn().mockResolvedValue({ id: vehicleId }) },
      vehicleAccess: { upsert: jest.fn().mockResolvedValue({ id: 'acc-1' }) },
      permission: { findMany: jest.fn() },
      vehicleAccessPermission: { createMany: jest.fn() },
    };
    handler = new GrantAccessHandler(prisma as never);
  });

  it('sin permissionIds no consulta ni crea permisos', async () => {
    await handler.execute(
      new GrantAccessCommand(vehicleId, { userId }, grantedByUserId),
    );

    expect(prisma.permission.findMany).not.toHaveBeenCalled();
    expect(prisma.vehicleAccessPermission.createMany).not.toHaveBeenCalled();
  });

  it('permissionIds del catálogo vehicle → crea las filas deduplicadas', async () => {
    prisma.permission.findMany.mockResolvedValue([
      { id: 'p-read', module: 'vehicle' },
      { id: 'p-photos', module: 'vehicle' },
    ]);

    await handler.execute(
      new GrantAccessCommand(
        vehicleId,
        { userId, permissionIds: ['p-read', 'p-photos', 'p-read'] },
        grantedByUserId,
      ),
    );

    expect(prisma.permission.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['p-read', 'p-photos'] } },
      select: { id: true, module: true },
    });
    expect(prisma.vehicleAccessPermission.createMany).toHaveBeenCalledWith({
      data: [
        { vehicleAccessId: 'acc-1', permissionId: 'p-read' },
        { vehicleAccessId: 'acc-1', permissionId: 'p-photos' },
      ],
      skipDuplicates: true,
    });
  });

  it('permissionId de otro módulo → 400 y no crea filas', async () => {
    prisma.permission.findMany.mockResolvedValue([
      { id: 'p-workshop', module: 'workshop' },
    ]);

    await expect(
      handler.execute(
        new GrantAccessCommand(
          vehicleId,
          { userId, permissionIds: ['p-workshop'] },
          grantedByUserId,
        ),
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.vehicleAccess.upsert).not.toHaveBeenCalled();
    expect(prisma.vehicleAccessPermission.createMany).not.toHaveBeenCalled();
  });

  it('permissionId inexistente → 404 y no crea filas', async () => {
    prisma.permission.findMany.mockResolvedValue([]);

    await expect(
      handler.execute(
        new GrantAccessCommand(
          vehicleId,
          { userId, permissionIds: ['p-missing'] },
          grantedByUserId,
        ),
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.vehicleAccess.upsert).not.toHaveBeenCalled();
    expect(prisma.vehicleAccessPermission.createMany).not.toHaveBeenCalled();
  });

  it('vehículo inexistente → 404 sin crear acceso', async () => {
    prisma.vehicle.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(
        new GrantAccessCommand(vehicleId, { userId }, grantedByUserId),
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.vehicleAccess.upsert).not.toHaveBeenCalled();
  });
});
