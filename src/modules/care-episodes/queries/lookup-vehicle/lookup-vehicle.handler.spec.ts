import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CareEpisodeAuditService } from '../../audit/care-episode-audit.service';
import { LookupVehicleHandler } from './lookup-vehicle.handler';

describe('LookupVehicleHandler — plate lookup for workshop check-in (F-020)', () => {
  let handler: LookupVehicleHandler;
  let auditMock: { vehicleLookup: jest.Mock };
  let prismaMock: {
    vehicle: { findUnique: jest.Mock };
    vehicleOwnerContact: { findFirst: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
  };
  const actor = { workshopId: 'w1', memberId: 'm1', userId: 'u1' };

  const vehicleRecord = {
    id: 'v-1',
    licensePlate: 'ABC123',
    manufactureYear: 2019,
    modelYear: 2020,
    version: {
      name: 'Limited 2.0 Sport',
      model: {
        name: 'Corolla',
        brand: { name: 'Toyota' },
      },
    },
  };

  const emptyOwnerPhone = {
    primary: null,
    alternative: null,
    staleForCurrentOwner: false,
    currentOwnerSince: null,
  };

  beforeEach(() => {
    prismaMock = {
      vehicle: { findUnique: jest.fn() },
      vehicleOwnerContact: { findFirst: jest.fn().mockResolvedValue(null) },
      vehicleOwnership: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    auditMock = { vehicleLookup: jest.fn() };
    handler = new LookupVehicleHandler(
      prismaMock as unknown as PrismaService,
      auditMock as unknown as CareEpisodeAuditService,
    );
  });

  it('normalizes the plate (trim + uppercase) before querying (D-037/D-042)', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);

    const result = await handler.execute('  abc123  ', actor);

    expect(prismaMock.vehicle.findUnique).toHaveBeenCalledWith({
      where: { licensePlate: 'ABC123' },
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- expect.any() está tipado como any por Jest
      select: expect.any(Object),
    });
    expect(result.licensePlate).toBe('ABC123');
  });

  it('returns the minimal check-in fields (no VIN, no engineNumber, no owner PII beyond phone)', async () => {
    const fullRecord = {
      ...vehicleRecord,
      vin: 'VIN-SENSITIVE',
      engineNumber: 'ENG-SENSITIVE',
      owner: { firstName: 'John', lastName: 'Doe' },
    };
    prismaMock.vehicle.findUnique.mockResolvedValue(fullRecord);

    const result = await handler.execute('ABC123', actor);

    expect(result).toEqual({
      id: 'v-1',
      licensePlate: 'ABC123',
      brand: 'Toyota',
      model: 'Corolla',
      version: 'Limited 2.0 Sport',
      manufactureYear: 2019,
      modelYear: 2020,
      ownerPhone: emptyOwnerPhone,
    });
    expect(result).not.toHaveProperty('vin');
    expect(result).not.toHaveProperty('engineNumber');
    expect(result).not.toHaveProperty('owner');
  });

  it('returns null brand/model/version when the vehicle has no catalog version', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue({
      ...vehicleRecord,
      version: null,
    });

    const result = await handler.execute('ABC123', actor);

    expect(result).toEqual({
      id: 'v-1',
      licensePlate: 'ABC123',
      brand: null,
      model: null,
      version: null,
      manufactureYear: 2019,
      modelYear: 2020,
      ownerPhone: emptyOwnerPhone,
    });
  });

  it('rejects with 404 when the plate is not registered', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(null);

    await expect(handler.execute('ZZZ999', actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(prismaMock.vehicleOwnerContact.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.vehicleOwnership.findFirst).not.toHaveBeenCalled();
    expect(auditMock.vehicleLookup).toHaveBeenCalledWith(actor, 'not_found');
  });

  it('audits tenant + actor on a hit and never the plate or phone (P1-11)', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);

    await handler.execute('ABC123', actor);

    expect(auditMock.vehicleLookup).toHaveBeenCalledWith(actor, 'found', 'v-1');
    const serializedAudit = JSON.stringify(auditMock.vehicleLookup.mock.calls);
    expect(serializedAudit).not.toContain('ABC123');
    expect(serializedAudit).not.toMatch(/phone|4687486|22681000/i);
  });

  describe('ownerPhone prefill', () => {
    const recordedAt = new Date('2026-10-15T12:00:00.000Z');
    const ownershipStart = new Date('2026-11-16T00:00:00.000Z');

    beforeEach(() => {
      prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    });

    it('reads the active owner contact first (D-161/D-173) with its source and date', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '336',
        phoneNationalNumber: '4687486',
        updatedAt: recordedAt,
        createdAt: recordedAt,
      });

      const result = await handler.execute('ABC123', actor);

      expect(prismaMock.vehicleOwnerContact.findFirst).toHaveBeenCalledWith({
        where: { vehicleId: 'v-1', isActive: true },
        select: {
          phoneAreaCode: true,
          phoneNationalNumber: true,
          updatedAt: true,
          createdAt: true,
        },
      });
      expect(result.ownerPhone).toEqual({
        primary: {
          areaCode: '336',
          nationalNumber: '4687486',
          source: 'owner_contact',
          recordedAt: recordedAt.toISOString(),
        },
        alternative: null,
        staleForCurrentOwner: false,
        currentOwnerSince: null,
      });
    });

    it('falls back to the active ownership user when there is no contact phone', async () => {
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        startsAt: ownershipStart,
        user: {
          phoneAreaCode: '11',
          phoneNationalNumber: '22681000',
          updatedAt: recordedAt,
        },
      });

      const result = await handler.execute('ABC123', actor);

      expect(prismaMock.vehicleOwnership.findFirst).toHaveBeenCalledWith({
        where: { vehicleId: 'v-1', endsAt: null },
        orderBy: { startsAt: 'desc' },
        select: {
          startsAt: true,
          user: {
            select: {
              phoneAreaCode: true,
              phoneNationalNumber: true,
              updatedAt: true,
            },
          },
        },
      });
      expect(result.ownerPhone.primary).toEqual({
        areaCode: '11',
        nationalNumber: '22681000',
        source: 'ownership_user',
        recordedAt: recordedAt.toISOString(),
      });
      expect(result.ownerPhone.alternative).toBeNull();
    });

    it('offers the other source as an alternative when both numbers are complete', async () => {
      const confirmedAt = new Date('2026-11-20T12:00:00.000Z');
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '336',
        phoneNationalNumber: '4687486',
        updatedAt: confirmedAt,
        createdAt: recordedAt,
      });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        startsAt: ownershipStart,
        user: {
          phoneAreaCode: '11',
          phoneNationalNumber: '22681000',
          updatedAt: recordedAt,
        },
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.primary?.source).toBe('owner_contact');
      expect(result.ownerPhone.alternative?.source).toBe('ownership_user');
      expect(result.ownerPhone.alternative?.nationalNumber).toBe('22681000');
    });

    it('flags a contact recorded before the current ownership and prefers the titular number', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '336',
        phoneNationalNumber: '4687486',
        updatedAt: recordedAt,
        createdAt: recordedAt,
      });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        startsAt: ownershipStart,
        user: {
          phoneAreaCode: '11',
          phoneNationalNumber: '22681000',
          updatedAt: ownershipStart,
        },
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.staleForCurrentOwner).toBe(true);
      expect(result.ownerPhone.currentOwnerSince).toBe(
        ownershipStart.toISOString(),
      );
      expect(result.ownerPhone.primary?.source).toBe('ownership_user');
      expect(result.ownerPhone.alternative?.source).toBe('owner_contact');
    });

    it('does not flag staleness when the contact is newer than the ownership', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '336',
        phoneNationalNumber: '4687486',
        updatedAt: new Date('2026-11-20T12:00:00.000Z'),
        createdAt: new Date('2026-11-20T12:00:00.000Z'),
      });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        startsAt: ownershipStart,
        user: {
          phoneAreaCode: '11',
          phoneNationalNumber: '22681000',
          updatedAt: recordedAt,
        },
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.staleForCurrentOwner).toBe(false);
      expect(result.ownerPhone.primary?.source).toBe('owner_contact');
    });

    it('does not offer an alternative when both sources have the same number', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '11',
        phoneNationalNumber: '22681000',
        updatedAt: recordedAt,
        createdAt: recordedAt,
      });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        startsAt: ownershipStart,
        user: {
          phoneAreaCode: '011',
          phoneNationalNumber: '2268-1000',
          updatedAt: recordedAt,
        },
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.alternative).toBeNull();
    });

    it('keeps a partial pair when there is nothing better', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '336',
        phoneNationalNumber: null,
        updatedAt: recordedAt,
        createdAt: recordedAt,
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.primary).toEqual({
        areaCode: '336',
        nationalNumber: null,
        source: 'owner_contact',
        recordedAt: recordedAt.toISOString(),
      });
      expect(result.ownerPhone.alternative).toBeNull();
    });

    it('returns a null prefill when neither source has phone data', async () => {
      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone).toEqual(emptyOwnerPhone);
    });

    it('sanitizes non-digit characters from the stored pair', async () => {
      prismaMock.vehicleOwnerContact.findFirst.mockResolvedValue({
        phoneAreaCode: '3 3 6',
        phoneNationalNumber: '468-7486',
        updatedAt: recordedAt,
        createdAt: recordedAt,
      });

      const result = await handler.execute('ABC123', actor);

      expect(result.ownerPhone.primary).toMatchObject({
        areaCode: '336',
        nationalNumber: '4687486',
      });
    });
  });
});
