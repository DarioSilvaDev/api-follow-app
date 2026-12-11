import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import { ListVehiclesHandler } from './list-vehicles.handler';

describe('ListVehiclesHandler (administration) — paginación page-based', () => {
  let handler: ListVehiclesHandler;
  let prismaMock: {
    vehicle: { findMany: jest.Mock; count: jest.Mock };
  };

  beforeEach(() => {
    prismaMock = {
      vehicle: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    handler = new ListVehiclesHandler(prismaMock as unknown as PrismaService);
  });

  it('usa defaults (page 1, limit 20) cuando no se envían query params', async () => {
    const result = await handler.execute();

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(prismaMock.vehicle.count).toHaveBeenCalledTimes(1);
    expect(result.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('calcula skip/take y meta para una página intermedia', async () => {
    prismaMock.vehicle.count.mockResolvedValue(45);

    const result = await handler.execute({ page: 3, limit: 10 });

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
    await handler.execute({ limit: 500 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
  });

  it('clampea limit a 1 y page a 1 con valores no positivos', async () => {
    await handler.execute({ page: 0, limit: -5 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 1 }),
    );
  });

  it('?page=abc (NaN) no rompe: cae a page 1 / limit default', async () => {
    const result = await handler.execute({ page: NaN, limit: NaN });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(result.meta.page).toBe(1);
    expect(result.meta.limit).toBe(20);
  });

  it('trunca decimales a enteros', async () => {
    await handler.execute({ page: 2.9, limit: 15.7 });

    expect(prismaMock.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 15, take: 15 }),
    );
  });

  it('página fuera de rango → data vacía con meta coherente (sin 404)', async () => {
    prismaMock.vehicle.count.mockResolvedValue(5);

    const result = await handler.execute({ page: 3, limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({
      total: 5,
      page: 3,
      limit: 20,
      totalPages: 1,
    });
  });

  it('conserva los includes y el orden del listado admin', async () => {
    await handler.execute();

    const calls = prismaMock.vehicle.findMany.mock.calls as [
      Prisma.VehicleFindManyArgs,
    ][];
    const arg = calls[0][0];
    expect(arg.include).toHaveProperty('version');
    expect(arg.include).toHaveProperty('ownerships');
    expect(arg.include).toEqual(
      expect.objectContaining({
        _count: { select: { photos: true, documents: true, mileages: true } },
      }),
    );
    expect(arg.orderBy).toEqual({ createdAt: 'desc' });
  });
});
