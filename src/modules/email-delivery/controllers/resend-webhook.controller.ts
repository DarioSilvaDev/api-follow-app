import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ProcessResendWebhookCommand } from '../commands/process-resend-webhook/process-resend-webhook.command';
import { ProcessResendWebhookHandler } from '../commands/process-resend-webhook/process-resend-webhook.handler';
import { ResendWebhookVerifier } from '../services/resend-webhook-verifier.service';

/** Express request con el buffer crudo capturado por el `verify` de main.ts. */
type RawBodyRequest = Request & { rawBody?: Buffer };

/**
 * Webhook público de Resend (TL-1). Sin `JwtAuthGuard` ni guards de contexto:
 * la autenticación es la firma Svix. `CsrfOriginGuard` lo deja pasar porque no
 * trae Origin ni cookie de sesión.
 *
 * Contrato de respuesta:
 * - 204: procesado, duplicado, huérfano o tipo desconocido.
 * - 400: firma faltante/inválida o payload sin forma utilizable.
 * - 500: error transitorio de DB (el reintento es idempotente).
 * - 503: falta `RESEND_WEBHOOK_SECRET` en runtime.
 */
@Controller('webhooks')
export class ResendWebhookController {
  private readonly logger = new Logger(ResendWebhookController.name);

  constructor(
    private readonly verifier: ResendWebhookVerifier,
    private readonly processWebhookHandler: ProcessResendWebhookHandler,
  ) {}

  @Post('resend')
  @HttpCode(HttpStatus.NO_CONTENT)
  async handle(
    @Req() req: RawBodyRequest,
    @Headers('svix-id') svixId?: string,
    @Headers('svix-timestamp') svixTimestamp?: string,
    @Headers('svix-signature') svixSignature?: string,
  ): Promise<void> {
    const verified = this.verifier.verify(req.rawBody, {
      id: svixId,
      timestamp: svixTimestamp,
      signature: svixSignature,
    });

    const result = await this.processWebhookHandler.execute(
      new ProcessResendWebhookCommand(verified.svixId, verified.payload),
    );

    // Log estructurado y sin PII: ids opacos, tipo y resultado (TL-6).
    this.logger.log('Resend webhook processed', {
      svixId: result.svixId,
      emailId: result.emailId,
      type: result.type,
      outcome: result.outcome,
    });
  }
}
