import { Injectable } from '@nestjs/common';
import { MailService } from './common/mail/mail.service';
import { PrismaService } from './common/database/prisma.service';

/**
 * Tope de espera del chequeo de base de datos del readiness.
 *
 * Un healthcheck debe responder rápido: si la DB no contesta en este plazo se
 * reporta `down` y se corta la espera. El query pendiente no se cancela (Prisma
 * no expone cancelación por request en este punto), pero `Promise.race` absorbe
 * su rechazo tardío: no hay unhandledRejection.
 */
export const DATABASE_HEALTH_TIMEOUT_MS = 2_000;

export type HealthStatus = 'ok' | 'degraded';
export type DependencyStatus = 'up' | 'down';

/** Contrato público del readiness (`GET /api/health`). */
export interface ReadinessReport {
  status: HealthStatus;
  database: { status: DependencyStatus };
  smtp: { configured: boolean };
}

/** Contrato público del liveness (`GET /api/health/live`). */
export interface LivenessReport {
  status: 'ok';
}

@Injectable()
export class AppService {
  constructor(
    private readonly mailService: MailService,
    private readonly prisma: PrismaService,
  ) {}

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Liveness: el proceso está vivo y puede atender HTTP.
   *
   * No consulta dependencias a propósito: una base caída no se
   * arregla reiniciando el proceso, y un liveness que falla por la DB convierte
   * una caída de DB en un reinicio en loop. Es el endpoint que debe usar la
   * plataforma para decidir reinicios.
   */
  liveness(): LivenessReport {
    return { status: 'ok' };
  }

  /**
   * Readiness: ¿puede este proceso atender tráfico útil?
   *
   * - DB: dependencia dura de casi todo el API. Se ejecuta `SELECT 1` con un
   *   timeout corto; si no responde, el controller devuelve 503.
   * - Mail: CAPACIDAD, no dependencia del request. Su ausencia deja
   *   `status: degraded` pero NO 503: los emails ya son asíncronos y no impiden
   *   servir el resto (mismo criterio que D-118).
   *
   * Mínimo privilegio deliberado: expone SOLO si cada dependencia está
   * arriba/abajo y si el mail está configurado. No devuelve host, puerto,
   * proveedor, último error, latencia ni contadores, porque este endpoint es
   * público y un oráculo de infraestructura en manos de un atacante es un
   * activo, no una ayuda.
   *
   * Límite honesto de la señal de mail: la ALCANZABILIDAD real del relay no se
   * puede determinar desde acá sin enviar un correo de prueba, y un endpoint
   * público que dispara correos es un vector de spam. Llega por los logs
   * estructurados (`Mail accepted` / `Mail failed after retries`), que en Fase
   * 2 se complementan con el estado de entrega consultable por el admin.
   */
  async health(): Promise<ReadinessReport> {
    const smtpConfigured = this.mailService.isConfigured();
    const databaseUp = await this.isDatabaseReachable();

    return {
      // "degraded" es un estado de DEGRADACIÓN, no de caída: el proceso sigue
      // sirviendo requests; lo que falta es una capacidad o una dependencia.
      status: databaseUp && smtpConfigured ? 'ok' : 'degraded',
      database: { status: databaseUp ? 'up' : 'down' },
      smtp: { configured: smtpConfigured },
    };
  }

  /**
   * `SELECT 1` con timeout. Devuelve `false` ante error o demora: el 503 lo
   * decide el controller a partir de este resultado.
   */
  private async isDatabaseReachable(
    timeoutMs: number = DATABASE_HEALTH_TIMEOUT_MS,
  ): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('database health check timed out')),
        timeoutMs,
      );
    });

    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return true;
    } catch {
      // El error se descarta a propósito: el contrato público sólo expone
      // up/down. Ni el mensaje ni el host de la DB salen al cliente (D-118).
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
