import { HttpStatus } from '@nestjs/common';
import { AppController } from './app.controller';
import type { AppService } from './app.service';

/**
 * P0-07: el 503 del readiness se decide en el controller a partir del reporte.
 * Se verifica el código HTTP, no el cuerpo (contrato cubierto en
 * app.service.spec.ts).
 */
describe('AppController health', () => {
  const response = () => ({ status: jest.fn() }) as any;

  it('devuelve 503 cuando la base no responde', async () => {
    const appService = {
      health: jest.fn().mockResolvedValue({
        status: 'degraded',
        database: { status: 'down' },
        smtp: { configured: true },
      }),
    };
    const controller = new AppController(appService as unknown as AppService);
    const res = response();

    const report = await controller.health(res);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(report.database.status).toBe('down');
  });

  it('no fuerza 503 cuando la base responde aunque el mail no esté configurado', async () => {
    const appService = {
      health: jest.fn().mockResolvedValue({
        status: 'degraded',
        database: { status: 'up' },
        smtp: { configured: false },
      }),
    };
    const controller = new AppController(appService as unknown as AppService);
    const res = response();

    const report = await controller.health(res);

    expect(res.status).not.toHaveBeenCalled();
    expect(report.database.status).toBe('up');
  });

  it('liveness responde ok sin tocar la base', () => {
    const appService = {
      liveness: jest.fn().mockReturnValue({ status: 'ok' }),
    };
    const controller = new AppController(appService as unknown as AppService);

    expect(controller.liveness()).toEqual({ status: 'ok' });
  });
});
