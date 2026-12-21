import { PrismaService } from '../../../common/database/prisma.service';
import { resolveVehicleCustomerId } from './vehicle-customer';

/**
 * P0-06 / F-07: contrato de `customerId` = titular activo del vehículo, con
 * fallback explícito al usuario del contexto y desempate determinístico.
 */
describe('resolveVehicleCustomerId — P0-06/F-07', () => {
  const vehicleId = 'vehicle-1';
  const fallbackUserId = 'staff-1';

  let prisma: { vehicleOwnership: { findFirst: jest.Mock } };

  const run = () =>
    resolveVehicleCustomerId(
      prisma as unknown as PrismaService,
      vehicleId,
      fallbackUserId,
    );

  beforeEach(() => {
    prisma = { vehicleOwnership: { findFirst: jest.fn() } };
  });

  it('usa el titular activo del vehículo cuando existe', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue({ userId: 'owner-1' });

    await expect(run()).resolves.toBe('owner-1');
  });

  it('consulta sólo ownership activo con userId y desempata por startsAt desc, id asc', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue({ userId: 'owner-1' });

    await run();

    expect(prisma.vehicleOwnership.findFirst).toHaveBeenCalledWith({
      where: { vehicleId, endsAt: null, userId: { not: null } },
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
      select: { userId: true },
    });
  });

  it('cae al usuario del contexto cuando el vehículo no tiene titular usuario', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue(null);

    await expect(run()).resolves.toBe(fallbackUserId);
  });
});
