import { PinoLogger } from 'nestjs-pino';
import { CareEpisodeAuditService } from './care-episode-audit.service';

describe('CareEpisodeAuditService — P1-11 (tenant/actor, sin PII)', () => {
  let loggerMock: { info: jest.Mock };
  let service: CareEpisodeAuditService;

  const actor = {
    workshopId: 'w-1',
    memberId: 'member-1',
    userId: 'user-1',
  };

  function lastPayload(): Record<string, unknown> {
    const calls = loggerMock.info.mock.calls as unknown[][];
    return calls[calls.length - 1]?.[0] as Record<string, unknown>;
  }

  beforeEach(() => {
    loggerMock = { info: jest.fn() };
    service = new CareEpisodeAuditService(loggerMock as unknown as PinoLogger);
  });

  it('vehicleLookup registra tenant + actor y el resultado, sin patente ni teléfono', () => {
    service.vehicleLookup(actor, 'found', 'v-1');

    expect(lastPayload()).toEqual({
      audit: 'care-episode.vehicle-lookup',
      outcome: 'found',
      workshopId: 'w-1',
      memberId: 'member-1',
      userId: 'user-1',
      vehicleId: 'v-1',
    });
    const serialized = JSON.stringify(lastPayload());
    expect(serialized).not.toMatch(/ABC123|plate|phone|4687486/i);
  });

  it('vehicleLookup not_found deja vehicleId null y conserva tenant + actor', () => {
    service.vehicleLookup(actor, 'not_found');

    expect(lastPayload()).toMatchObject({
      outcome: 'not_found',
      workshopId: 'w-1',
      memberId: 'member-1',
      userId: 'user-1',
      vehicleId: null,
    });
  });

  it('workshopEpisodeCreated registra tenant + actor + episodio, sin PII', () => {
    service.workshopEpisodeCreated(actor, {
      careEpisodeId: 'ce-1',
      vehicleId: 'v-1',
      flow: 'check-in',
      vehicleCreated: true,
    });

    expect(lastPayload()).toEqual({
      audit: 'care-episode.workshop-created',
      flow: 'check-in',
      workshopId: 'w-1',
      memberId: 'member-1',
      userId: 'user-1',
      careEpisodeId: 'ce-1',
      vehicleId: 'v-1',
      vehicleCreated: true,
    });
    const serialized = JSON.stringify(lastPayload());
    expect(serialized).not.toMatch(/ABC123|plate|phone|vin|owner/i);
  });

  it('nunca agrega claves de PII al payload (allowlist de la traza)', () => {
    service.vehicleLookup(
      { workshopId: 'w-1', memberId: null, userId: null },
      'not_found',
    );

    const piiKey = /plate|phone|email|name|document|vin|owner/i;
    expect(
      Object.keys(lastPayload()).filter((key) => piiKey.test(key)),
    ).toEqual([]);
  });
});
