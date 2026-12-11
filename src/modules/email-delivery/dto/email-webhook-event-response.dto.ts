import type { EmailMessage, EmailWebhookEvent } from '@prisma/client';
import { EmailMessageResponseDto } from './email-message-response.dto';

/**
 * Proyección de un EmailWebhookEvent para el detalle admin.
 * No incluye payload, direcciones ni mensajes de diagnóstico del proveedor.
 */
export class EmailWebhookEventResponseDto {
  id!: string;
  svixId!: string;
  type!: string;
  emailId!: string | null;
  outcome!: string;
  bounceType!: string | null;
  bounceSubType!: string | null;
  suppressedReason!: string | null;
  providerCreatedAt!: Date;
  createdAt!: Date;

  static from(event: EmailWebhookEvent): EmailWebhookEventResponseDto {
    return {
      id: event.id,
      svixId: event.svixId,
      type: event.type,
      emailId: event.emailId ?? null,
      outcome: event.outcome,
      bounceType: event.bounceType ?? null,
      bounceSubType: event.bounceSubType ?? null,
      suppressedReason: event.suppressedReason ?? null,
      providerCreatedAt: event.providerCreatedAt,
      createdAt: event.createdAt,
    };
  }
}

type EmailMessageWithEvents = EmailMessage & {
  webhookEvents: EmailWebhookEvent[];
};

export class EmailMessageDetailResponseDto extends EmailMessageResponseDto {
  webhookEvents!: EmailWebhookEventResponseDto[];

  static fromDetail(
    message: EmailMessageWithEvents,
  ): EmailMessageDetailResponseDto {
    return {
      ...EmailMessageResponseDto.from(message),
      webhookEvents: message.webhookEvents.map((event) =>
        EmailWebhookEventResponseDto.from(event),
      ),
    };
  }
}
