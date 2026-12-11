import { GetOutgoingTransfersHandler } from './get-outgoing-transfers.handler';
import { PrismaService } from '../../../../common/database/prisma.service';

describe('GetOutgoingTransfersHandler — D-078 symmetric contract (no PII)', () => {
  let handler: GetOutgoingTransfersHandler;
  let prismaMock: {
    vehicleTransfer: { findMany: jest.Mock; count: jest.Mock };
  };

  const vehicle = {
    id: 'v1',
    licensePlate: 'ABC123',
    manufactureYear: 2018,
    modelYear: 2019,
    color: 'Rojo',
  };

  const baseTransfer = {
    id: 't1',
    status: 'pending',
    requestedAt: new Date('2026-01-01T00:00:00.000Z'),
    expiresAt: new Date('2026-01-08T00:00:00.000Z'),
    notes: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    vehicle,
  };

  beforeEach(() => {
    prismaMock = {
      vehicleTransfer: {
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    handler = new GetOutgoingTransfersHandler(
      prismaMock as unknown as PrismaService,
    );
  });

  it('passes through fromUser/toUser with symmetric { id, firstName, lastName, alias }', async () => {
    prismaMock.vehicleTransfer.findMany.mockResolvedValue([
      {
        ...baseTransfer,
        fromUser: {
          id: 'u-yo',
          firstName: 'Yo',
          lastName: 'Mismo',
          alias: null,
        },
        toUser: {
          id: 'u-pedro',
          firstName: 'Pedro',
          lastName: 'Gómez',
          alias: 'pedro_g',
        },
      },
    ]);
    prismaMock.vehicleTransfer.count.mockResolvedValue(1);

    const result = await handler.execute('u-yo');

    expect(result.data).toHaveLength(1);
    expect(result.data[0].fromUser).toEqual({
      id: 'u-yo',
      firstName: 'Yo',
      lastName: 'Mismo',
      alias: null,
    });
    expect(result.data[0].toUser).toEqual({
      id: 'u-pedro',
      firstName: 'Pedro',
      lastName: 'Gómez',
      alias: 'pedro_g',
    });
    // Vehicle shape is preserved unchanged.
    expect(result.data[0].vehicle).toEqual(vehicle);
  });

  it('requests alias in the Prisma select and never requests email ({ id, firstName, lastName, alias })', async () => {
    prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

    await handler.execute('u-yo');

    const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
    expect(arg.include.fromUser.select).toEqual({
      id: true,
      firstName: true,
      lastName: true,
      alias: true,
    });
    expect(arg.include.toUser.select).toEqual({
      id: true,
      firstName: true,
      lastName: true,
      alias: true,
    });
    expect(arg.include.fromUser.select).not.toHaveProperty('email');
    expect(arg.include.toUser.select).not.toHaveProperty('email');
    // Vehicle select stays unchanged.
    expect(arg.include.vehicle.select).toEqual({
      id: true,
      licensePlate: true,
      manufactureYear: true,
      modelYear: true,
      color: true,
    });
  });

  it('does not expose email of any user in the result', async () => {
    prismaMock.vehicleTransfer.findMany.mockResolvedValue([
      {
        ...baseTransfer,
        fromUser: {
          id: 'u-yo',
          firstName: 'Yo',
          lastName: 'Mismo',
          alias: null,
        },
        toUser: {
          id: 'u-pedro',
          firstName: 'Pedro',
          lastName: 'Gómez',
          alias: null,
        },
      },
    ]);

    const result = await handler.execute('u-yo');

    expect(JSON.stringify(result)).not.toMatch(/email/i);
  });

  it('returns empty data and zeroed meta when there are no transfers', async () => {
    prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

    const result = await handler.execute('u-yo');

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('filters by fromUserId, orders by createdAt desc and counts with the same where', async () => {
    prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

    await handler.execute('u-yo');

    const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ fromUserId: 'u-yo' });
    expect(arg.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(prismaMock.vehicleTransfer.count).toHaveBeenCalledWith({
      where: { fromUserId: 'u-yo' },
    });
  });

  describe('pagination (M-8)', () => {
    it('applies defaults: page 1, limit 20, skip 0, take 20', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

      const result = await handler.execute('u-yo');

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(0);
      expect(arg.take).toBe(20);
      expect(result.meta).toEqual({
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      });
    });

    it('computes skip/take and meta for a custom page/limit', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);
      prismaMock.vehicleTransfer.count.mockResolvedValue(11);

      const result = await handler.execute('u-yo', { page: 3, limit: 5 });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(10);
      expect(arg.take).toBe(5);
      expect(result.meta).toEqual({
        total: 11,
        page: 3,
        limit: 5,
        totalPages: 3,
      });
    });

    it('clamps page to >= 1 and limit to 1..MAX_PAGE_SIZE', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

      const result = await handler.execute('u-yo', {
        page: 0,
        limit: 1000,
      });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(0);
      expect(arg.take).toBe(100);
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(100);

      await handler.execute('u-yo', { page: -5, limit: 0 });

      const arg2 = prismaMock.vehicleTransfer.findMany.mock.calls[1][0];
      expect(arg2.skip).toBe(0);
      expect(arg2.take).toBe(1);
    });

    it('falls back to defaults for non-numeric query strings (?page=abc)', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

      const result = await handler.execute('u-yo', {
        page: 'abc',
        limit: 'xyz',
      });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(0);
      expect(arg.take).toBe(20);
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(20);
    });

    it('truncates numeric strings and fractions', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);

      const result = await handler.execute('u-yo', {
        page: '2.9',
        limit: '7.8',
      });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(7);
      expect(arg.take).toBe(7);
      expect(result.meta.page).toBe(2);
      expect(result.meta.limit).toBe(7);
    });

    it('returns 200 with empty data for a page out of range', async () => {
      prismaMock.vehicleTransfer.findMany.mockResolvedValue([]);
      prismaMock.vehicleTransfer.count.mockResolvedValue(5);

      const result = await handler.execute('u-yo', { page: 3, limit: 20 });

      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({
        total: 5,
        page: 3,
        limit: 20,
        totalPages: 1,
      });
    });
  });
});
