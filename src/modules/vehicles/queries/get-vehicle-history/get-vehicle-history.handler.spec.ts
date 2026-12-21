import { GetVehicleHistoryHandler } from './get-vehicle-history.handler';
import { SuperAdminService } from '../../../../common/authorization/super-admin.service';
import { AuthenticatedUser } from '../../../../common/types/auth.types';
import { PrismaService } from '../../../../common/database/prisma.service';

describe('GetVehicleHistoryHandler', () => {
  let handler: GetVehicleHistoryHandler;
  let prismaMock: {
    vehicle: { findUnique: jest.Mock };
    vehicleOwnership: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
    };
    vehicleTransfer: { findMany: jest.Mock; count: jest.Mock };
    vehicleMileage: { findMany: jest.Mock; count: jest.Mock };
    careEpisode: { findMany: jest.Mock; count: jest.Mock };
    systemRole: { findUnique: jest.Mock };
    systemRoleAssignment: { findFirst: jest.Mock };
    $queryRaw: jest.Mock;
  };

  const holderUser: AuthenticatedUser = {
    id: 'holder-1',
    email: 'holder@example.com',
  };
  const ownerUser: AuthenticatedUser = {
    id: 'owner-1',
    email: 'owner@example.com',
  };

  const careRow = (
    id: string,
    overrides: Partial<{
      serviceDate: Date | null;
      checkedInAt: Date | null;
      createdAt: Date;
    }> = {},
  ) => ({
    id,
    serviceDate: null,
    checkedInAt: null,
    createdAt: new Date('2025-01-01T00:00:00.000Z'),
    ...overrides,
  });

  beforeEach(() => {
    prismaMock = {
      vehicle: { findUnique: jest.fn().mockResolvedValue({ id: 'v1' }) },
      vehicleOwnership: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      vehicleTransfer: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      vehicleMileage: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      careEpisode: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      systemRole: { findUnique: jest.fn().mockResolvedValue(null) },
      systemRoleAssignment: { findFirst: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    handler = new GetVehicleHistoryHandler(
      prismaMock as unknown as PrismaService,
      new SuperAdminService(prismaMock as any),
    );
  });

  it('throws NotFound when the vehicle does not exist', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(null);

    await expect(handler.execute('missing')).rejects.toThrow();
  });

  describe('PII in history (Security Review #13)', () => {
    it('omits owner emails for a shared-access holder (no ownership)', async () => {
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null); // not the owner
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'super-role' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue(null); // not super
      prismaMock.vehicleOwnership.findMany.mockResolvedValue([
        {
          startsAt: new Date(),
          user: { id: 'owner-1', firstName: 'X', lastName: 'Y' },
        },
      ]);

      const result = await handler.execute('v1', holderUser);

      // The Prisma select must NOT request email for a non-owner holder, but
      // must include alias (D-078 — alias is public, not PII).
      const findManyArg = prismaMock.vehicleOwnership.findMany.mock.calls[0][0];
      expect(findManyArg.include.user.select).not.toHaveProperty('email');
      expect(findManyArg.include.user.select).toEqual({
        id: true,
        firstName: true,
        lastName: true,
        alias: true,
      });
      expect(result.ownerships.data[0].user).toEqual({
        id: 'owner-1',
        firstName: 'X',
        lastName: 'Y',
      });
    });

    it('includes owner emails for the active owner', async () => {
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        id: 'ownership-1',
      }); // is owner
      prismaMock.vehicleOwnership.findMany.mockResolvedValue([
        {
          startsAt: new Date(),
          user: {
            id: 'owner-1',
            firstName: 'X',
            lastName: 'Y',
            email: 'o@x.com',
          },
        },
      ]);

      const result = await handler.execute('v1', ownerUser);

      const findManyArg = prismaMock.vehicleOwnership.findMany.mock.calls[0][0];
      expect(findManyArg.include.user.select).toEqual({
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        alias: true,
      });
      expect(result.ownerships.data[0].user).toEqual({
        id: 'owner-1',
        firstName: 'X',
        lastName: 'Y',
        email: 'o@x.com',
      });
    });

    it('includes owner emails for a super admin', async () => {
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'super-role' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
        id: 'sa-assign',
      });
      prismaMock.vehicleOwnership.findMany.mockResolvedValue([
        {
          startsAt: new Date(),
          user: {
            id: 'owner-1',
            firstName: 'X',
            lastName: 'Y',
            email: 'o@x.com',
          },
        },
      ]);

      const result = await handler.execute('v1', {
        id: 'sa-1',
        email: 'sa@x.com',
      });

      expect(result.ownerships.data[0].user?.email).toBe('o@x.com');
    });

    it('omits emails when no user context is provided', async () => {
      prismaMock.vehicleOwnership.findMany.mockResolvedValue([
        {
          startsAt: new Date(),
          user: { id: 'owner-1', firstName: 'X', lastName: 'Y' },
        },
      ]);

      await handler.execute('v1');

      const findManyArg = prismaMock.vehicleOwnership.findMany.mock.calls[0][0];
      expect(findManyArg.include.user.select).not.toHaveProperty('email');
    });
  });

  describe('careEpisodes (D-070 ordering + two-phase fetch)', () => {
    it('sorts by D-070 canonical timestamp desc with mixed nulls and tiebreak', async () => {
      // Fixture: three episodes exercising all three branches of the coalesce
      // key and a tiebreak scenario.
      const epA = careRow('ep-a', {
        serviceDate: new Date('2025-03-01T00:00:00.000Z'), // key = serviceDate
        createdAt: new Date('2025-02-28T10:00:00.000Z'),
      });
      const epB = careRow('ep-b', {
        checkedInAt: new Date('2025-06-15T08:00:00.000Z'), // key = checkedInAt
        createdAt: new Date('2025-06-14T12:00:00.000Z'),
      });
      const epC = careRow('ep-c', {
        createdAt: new Date('2025-09-01T00:00:00.000Z'), // key = createdAt
      });
      // epD shares the same canonical key as epB to exercise tiebreak
      const epD = careRow('ep-d', {
        checkedInAt: new Date('2025-06-15T08:00:00.000Z'), // same key as epB
        createdAt: new Date('2025-06-15T09:00:00.000Z'), // later createdAt → before epB
      });

      // SQL returns in canonical order, but the handler re-sorts defensively.
      prismaMock.$queryRaw.mockResolvedValue([epA, epD, epB, epC]);
      prismaMock.careEpisode.count.mockResolvedValue(4);
      // Phase 2 returns details in arbitrary order; the handler re-ranks them.
      prismaMock.careEpisode.findMany.mockResolvedValue([
        { id: 'ep-b' },
        { id: 'ep-a' },
        { id: 'ep-d' },
        { id: 'ep-c' },
      ]);

      const result = await handler.execute('v1');

      // Expected desc order: epC (Sep 1) > epD (Jun 15, tiebreak later) > epB (Jun 15) > epA (Mar 1)
      expect(result.careEpisodes.data.map((e) => e.id)).toEqual([
        'ep-c',
        'ep-d',
        'ep-b',
        'ep-a',
      ]);
      expect(prismaMock.careEpisode.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['ep-c', 'ep-d', 'ep-b', 'ep-a'] } },
        }),
      );
    });

    it('does not fetch details when the page is empty (out of range)', async () => {
      prismaMock.$queryRaw.mockResolvedValue([]);
      prismaMock.careEpisode.count.mockResolvedValue(3);

      const result = await handler.execute('v1', undefined, {
        page: 5,
        limit: 20,
      });

      expect(prismaMock.careEpisode.findMany).not.toHaveBeenCalled();
      expect(result.careEpisodes.data).toEqual([]);
      expect(result.careEpisodes.meta).toEqual({
        total: 3,
        page: 5,
        limit: 20,
        totalPages: 1,
      });
    });

    it('careEpisode select excludes sensitive keys (internalNotes, customerComplaint, etc.)', async () => {
      prismaMock.$queryRaw.mockResolvedValue([careRow('ep-1')]);
      prismaMock.careEpisode.findMany.mockResolvedValue([{ id: 'ep-1' }]);

      await handler.execute('v1');

      const findManyArg = prismaMock.careEpisode.findMany.mock.calls[0][0];
      const selectKeys = Object.keys(findManyArg.select);

      // Must NOT contain any of the excluded keys
      const excluded = [
        'internalNotes',
        'customerComplaint',
        'updatedAt',
        'createdByUserId',
        'createdByMemberId',
        'verifiedByMemberId',
        'verifiedAt',
        'branchId',
        'appointmentId',
        'vehicleId',
      ];
      for (const key of excluded) {
        expect(selectKeys).not.toContain(key);
      }

      // Must contain the expected keys
      const expected = [
        'id',
        'title',
        'serviceDate',
        'status',
        'source',
        'verification',
        'mileageIn',
        'mileageOut',
        'customerNotes',
        'checkedInAt',
        'closedAt',
        'createdAt',
        'workshopName',
        'workshop',
        'serviceTypes',
      ];
      for (const key of expected) {
        expect(selectKeys).toContain(key);
      }
    });

    it('careEpisode workshop shape is { id, name }', async () => {
      prismaMock.$queryRaw.mockResolvedValue([careRow('ep-1')]);
      prismaMock.careEpisode.findMany.mockResolvedValue([
        {
          id: 'ep-1',
          workshop: { id: 'w-1', name: 'Taller X' },
        },
      ]);

      const result = await handler.execute('v1');

      expect(result.careEpisodes.data[0].workshop).toEqual({
        id: 'w-1',
        name: 'Taller X',
      });
    });

    it('includes careEpisodes with status cancelled in the result', async () => {
      prismaMock.$queryRaw.mockResolvedValue([
        careRow('ep-open', { serviceDate: new Date('2025-06-01') }),
        careRow('ep-cancelled', { serviceDate: new Date('2025-05-01') }),
        careRow('ep-delivered', { serviceDate: new Date('2025-07-01') }),
      ]);
      prismaMock.careEpisode.count.mockResolvedValue(3);
      prismaMock.careEpisode.findMany.mockResolvedValue([
        { id: 'ep-open' },
        { id: 'ep-cancelled' },
        { id: 'ep-delivered' },
      ]);

      const result = await handler.execute('v1');

      // All three statuses are present — no filtering by status.
      expect(result.careEpisodes.data).toHaveLength(3);
      expect(result.careEpisodes.data.map((e) => e.id)).toContain(
        'ep-cancelled',
      );
      expect(result.careEpisodes.data.map((e) => e.id)).toContain('ep-open');
      expect(result.careEpisodes.data.map((e) => e.id)).toContain(
        'ep-delivered',
      );
    });
  });

  it('B3/D-107: ownerships y transfers incluyen la dealership (sin PII)', async () => {
    await handler.execute('v1');

    const ownershipArg = prismaMock.vehicleOwnership.findMany.mock.calls[0][0];
    expect(ownershipArg.include.dealership).toEqual({
      select: { id: true, name: true, logoUrl: true },
    });

    const transferArg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
    expect(transferArg.include.fromDealership).toEqual({
      select: { id: true, name: true, logoUrl: true },
    });
    expect(transferArg.include.toDealership).toEqual({
      select: { id: true, name: true, logoUrl: true },
    });
  });

  describe('pagination (M-8)', () => {
    it('applies page/limit defaults to every collection', async () => {
      const result = await handler.execute('v1');

      for (const model of [
        prismaMock.vehicleTransfer,
        prismaMock.vehicleMileage,
        prismaMock.vehicleOwnership,
      ]) {
        const arg = model.findMany.mock.calls[0][0];
        expect(arg.skip).toBe(0);
        expect(arg.take).toBe(20);
      }
      expect(result.transfers.meta).toEqual({
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      });
      expect(result.mileages.meta.page).toBe(1);
      expect(result.ownerships.meta.limit).toBe(20);
      expect(result.careEpisodes.meta.page).toBe(1);
    });

    it('applies the same page/limit to each collection independently', async () => {
      await handler.execute('v1', undefined, { page: 2, limit: 5 });

      for (const model of [
        prismaMock.vehicleTransfer,
        prismaMock.vehicleMileage,
        prismaMock.vehicleOwnership,
      ]) {
        const arg = model.findMany.mock.calls[0][0];
        expect(arg.skip).toBe(5);
        expect(arg.take).toBe(5);
      }
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prismaMock.careEpisode.count).toHaveBeenCalledWith({
        where: { vehicleId: 'v1' },
      });
    });

    it('clamps page to >= 1 and limit to 1..MAX_PAGE_SIZE', async () => {
      const result = await handler.execute('v1', undefined, {
        page: 0,
        limit: 1000,
      });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(0);
      expect(arg.take).toBe(100);
      expect(result.transfers.meta.page).toBe(1);
      expect(result.transfers.meta.limit).toBe(100);
    });

    it('falls back to defaults for non-numeric query strings (?page=abc)', async () => {
      const result = await handler.execute('v1', undefined, {
        page: 'abc',
        limit: 'xyz',
      });

      const arg = prismaMock.vehicleTransfer.findMany.mock.calls[0][0];
      expect(arg.skip).toBe(0);
      expect(arg.take).toBe(20);
      expect(result.transfers.meta.page).toBe(1);
      expect(result.transfers.meta.limit).toBe(20);
    });

    it('uses each collection own count with the same where for its meta', async () => {
      prismaMock.vehicleTransfer.count.mockResolvedValue(3);
      prismaMock.vehicleMileage.count.mockResolvedValue(2);
      prismaMock.vehicleOwnership.count.mockResolvedValue(1);
      prismaMock.careEpisode.count.mockResolvedValue(4);

      const result = await handler.execute('v1');

      expect(result.transfers.meta.total).toBe(3);
      expect(result.mileages.meta.total).toBe(2);
      expect(result.ownerships.meta.total).toBe(1);
      expect(result.careEpisodes.meta.total).toBe(4);

      expect(prismaMock.vehicleTransfer.count).toHaveBeenCalledWith({
        where: { vehicleId: 'v1' },
      });
      expect(prismaMock.vehicleMileage.count).toHaveBeenCalledWith({
        where: { vehicleId: 'v1' },
      });
      expect(prismaMock.vehicleOwnership.count).toHaveBeenCalledWith({
        where: { vehicleId: 'v1' },
      });
    });

    it('returns empty data for every collection when the page is out of range', async () => {
      prismaMock.vehicleTransfer.count.mockResolvedValue(3);
      prismaMock.vehicleMileage.count.mockResolvedValue(2);
      prismaMock.vehicleOwnership.count.mockResolvedValue(1);
      prismaMock.careEpisode.count.mockResolvedValue(4);

      const result = await handler.execute('v1', undefined, {
        page: 9,
        limit: 20,
      });

      expect(result.transfers.data).toEqual([]);
      expect(result.mileages.data).toEqual([]);
      expect(result.ownerships.data).toEqual([]);
      expect(result.careEpisodes.data).toEqual([]);
      expect(result.transfers.meta.page).toBe(9);
      expect(result.careEpisodes.meta.totalPages).toBe(1);
    });
  });
});
