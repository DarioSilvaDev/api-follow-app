import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Resend } from 'resend';
import { envs } from '../../../config/envs';

/** Cabeceras Svix del webhook (tal como las manda Resend). */
export interface ResendWebhookHeaders {
  id?: string;
  timestamp?: string;
  signature?: string;
}

/**
 * Payload mínimo que consume el procesador. La verificación de firma garantiza
 * el origen, no la forma: los campos se validan en el handler.
 */
export interface ResendWebhookPayload {
  type?: unknown;
  created_at?: unknown;
  data?: unknown;
  [key: string]: unknown;
}

export interface VerifiedResendWebhook {
  svixId: string;
  payload: ResendWebhookPayload;
}

/**
 * Verificación de firma del webhook de Resend (TL-2).
 *
 * Usa `resend.webhooks.verify()` del SDK instalado (no se agrega `svix`): el
 * SDK mapea internamente los headers Svix a Standard Webhooks. La clave
 * `webhookSecret` es lo único que interviene en `verify`, por eso la instancia
 * de Resend se construye con un placeholder si no hay API key configurada
 * (entornos/test con `MAIL_PROVIDER=mock`): nunca se hace una llamada HTTP.
 */
@Injectable()
export class ResendWebhookVerifier {
  private readonly resend = new Resend(
    envs.RESEND_API_KEY || 're_webhook_verification_only',
  );

  verify(
    rawBody: Buffer | undefined,
    headers: ResendWebhookHeaders,
  ): VerifiedResendWebhook {
    // Configuración faltante: 503 (Resend reintenta y empieza a funcionar
    // cuando se configura). No se distingue de un request inválido.
    if (!envs.RESEND_WEBHOOK_SECRET) {
      throw new ServiceUnavailableException(
        'Webhook verification is not configured',
      );
    }

    const { id, timestamp, signature } = headers;
    if (!rawBody || !id || !timestamp || !signature) {
      throw new BadRequestException('Invalid webhook');
    }

    try {
      const payload = this.resend.webhooks.verify({
        // Se usa el cuerpo CRUDO: re-serializar el JSON rompe la firma.
        payload: rawBody.toString('utf8'),
        headers: { id, timestamp, signature },
        webhookSecret: envs.RESEND_WEBHOOK_SECRET,
      });
      return {
        svixId: id,
        payload: payload as unknown as ResendWebhookPayload,
      };
    } catch {
      // Firma inválida, timestamp fuera de tolerancia o JSON inválido.
      // Nunca se expone el detalle ni el secreto.
      throw new BadRequestException('Invalid webhook');
    }
  }
}
