import { AppService, DATABASE_HEALTH_TIMEOUT_MS } from './app.service';
import type { MailService } from './common/mail/mail.service';
import type { PrismaService } from './common/database/prisma.service';

/**
 * P0-07: el readiness debe reflejar el estado REAL de la base, no sólo la
 * configuración del mail. Se mockea Prisma para cubrir los tres desenlaces del
 * `SELECT 1`: ok, error y timeout.
 */
describe('AppService health (readiness)', () => {
  let prisma: { $queryRaw: jest.Mock };
  let mail: { isConfigured: jest.Mock };
  let service: AppService;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    mail = { isConfigured: jest.fn().mockReturnValue(true) };
    service = new AppService(
      mail as unknown as MailService,
      prisma as unknown as PrismaService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ok cuando la base responde y el mail está configurado', async () => {
    const report = await service.health();

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(report).toEqual({
      status: 'ok',
      database: { status: 'up' },
      smtp: { configured: true },
    });
  });

  it('degraded (base up) cuando el mail no está configurado', async () => {
    mail.isConfigured.mockReturnValue(false);

    const report = await service.health();

    expect(report).toEqual({
      status: 'degraded',
      database: { status: 'up' },
      smtp: { configured: false },
    });
  });

  it('database down cuando la consulta falla', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const report = await service.health();

    expect(report.status).toBe('degraded');
    expect(report.database).toEqual({ status: 'down' });
  });

  it('database down cuando la consulta excede el timeout', async () => {
    jest.useFakeTimers();
    // Nunca resuelve: simula una DB colgada (no un error inmediato).
    prisma.$queryRaw.mockReturnValue(new Promise(() => undefined));

    const pending = service.health();
    await jest.advanceTimersByTimeAsync(DATABASE_HEALTH_TIMEOUT_MS);
    const report = await pending;

    expect(report.status).toBe('degraded');
    expect(report.database).toEqual({ status: 'down' });
  });

  it('liveness no consulta dependencias', () => {
    expect(service.liveness()).toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(mail.isConfigured).not.toHaveBeenCalled();
  });
});
