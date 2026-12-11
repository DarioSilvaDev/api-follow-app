import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { GetDealershipVehiclesHandler } from './get-dealership-vehicles.handler';

describe('GetDealershipVehiclesHandler — inventario paginado (page-based)', () => {
  let handler: GetDealershipVehiclesHandler;
  let prismaMock: {
    dealership: { findUnique: jest.Mock };
    vehicle: { findMany: jest.Mock; count: jest.Mock };
  };

  const rawVehicle = (overrides: Record<string, unknown> = {}) => ({
    id: 'v1',
    licensePlate: 'ABC123',
    vin: null,
    engineNumber: null,
    versionId: null,
    brandName: null,
    modelName: null,
    manufactureYear: 2020,
    modelYear: 2021,
    color: 'Negro',
    notes: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    version: null,
    photos: [],
    ownerships: [],
    ...overrides,
  });

  beforeEach(() => {
    prismaMock = {
      dealership: { findUnique: jest.fn().mockResolvedValue({ id: 'd1' }) },
      vehicle: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    handler = new GetDealershipVehiclesHandler(
      prismaMock as unknown as PrismaService,
    );
  });

  it('lanza NotFound si la concesionaria no existe y no consulta vehículos', async () => {
    prismaMock.dealership.findUnique.mockResolvedValue(null);

    await expect(handler.execute('nope')).rejects.toThrow(NotFoundException);
    expect(prismaMock.vehicle.findMany).not.toHaveBeenCalled();
    expect(prismaMock.vehicle.count).not.toHaveBeenCalled();
  });

  it('usa defaults (page 1, limit 20) y comparte el where entre findMany y count', async () => {
    const result = await handler.execute('d1');

    const where = {
      ownerships: { some: { dealershipId: 'd1', endsAt: null } },
    };
    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 0, take: 20 }),
    );
    expect(prismaMock.vehicle.count).toHaveBeenCalledWith({ where });
    expect(result.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('calcula skip/take y meta para una página intermedia', async () => {
    prismaMock.vehicle.count.mockResolvedValue(45);

    const result = await handler.execute('d1', { page: 3, limit: 10 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
    expect(result.meta).toEqual({
      total: 45,
      page: 3,
      limit: 10,
      totalPages: 5,
    });
  });

  it('clampea limit a MAX_PAGE_SIZE (100)', async () => {
    await handler.execute('d1', { limit: 500 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
  });

  it('clampea limit a 1 y page a 1 con valores no positivos', async () => {
    await handler.execute('d1', { page: -3, limit: 0 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 1 }),
    );
  });

  it('?page=abc (NaN) no rompe: cae a page 1 / limit default', async () => {
    const result = await handler.execute('d1', { page: NaN, limit: NaN });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(result.meta.page).toBe(1);
    expect(result.meta.limit).toBe(20);
  });

  it('página fuera de rango → data vacía con meta coherente (sin 404)', async () => {
    prismaMock.vehicle.count.mockResolvedValue(5);

    const result = await handler.execute('d1', { page: 3, limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({
      total: 5,
      page: 3,
      limit: 20,
      totalPages: 1,
    });
  });

  it('mapea los vehículos con DealershipVehicleResponseDto', async () => {
    prismaMock.vehicle.findMany.mockResolvedValue([rawVehicle()]);
    prismaMock.vehicle.count.mockResolvedValue(1);

    const result = await handler.execute('d1', { page: 1, limit: 20 });

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: 'v1',
        licensePlate: 'ABC123',
        brand: null,
        model: null,
        version: null,
      }),
    );
  });
});
