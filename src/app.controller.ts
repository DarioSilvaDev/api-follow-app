import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { Response } from 'express';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Liveness probe: 200 mientras el proceso pueda atender HTTP. Es el
   * endpoint que debe usar la plataforma para decidir reinicios; una base
   * caída no se arregla reiniciando el proceso.
   */
  @Get('health/live')
  liveness() {
    return this.appService.liveness();
  }

  /**
   * Readiness probe (P0-07): incluye una consulta real a la base (`SELECT 1`).
   * Público y de solo lectura; no expone credenciales, host ni detalles de
   * error. Ver las advertencias sobre alcance en AppService.health().
   *
   * 503 SOLO si la DB no responde. El mail no configurado se reporta como
   * `degraded` con 200: es una capacidad faltante, no una dependencia del
   * request.
   */
  @Get('health')
  async health(@Res({ passthrough: true }) res: Response) {
    const report = await this.appService.health();

    if (report.database.status === 'down') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return report;
  }
}
