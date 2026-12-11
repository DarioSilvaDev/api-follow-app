import type { EmailMessage } from '@prisma/client';

/**
 * Proyección de un EmailMessage para el panel admin.
 *
 * Solo campos ya persistidos y seguros (TL-6): el destinatario va enmascarado
 * desde la escritura (`recipientMasked`) y no hay subject/body/from/to/payload.
 */
export class EmailMessageResponseDto {
  id!: string;
  provider!: string;
  providerMessageId!: string | null;
  template!: string;
  recipientMasked!: string;
  status!: string;
  attempts!: number;
  errorCode!: string | null;
  permanent!: boolean;
  lastEventAt!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
  userId!: string | null;
  workshopId!: string | null;
  dealershipId!: string | null;
  invitationId!: string | null;
  vehicleId!: string | null;
  claimInviteId!: string | null;
  careEpisodeId!: string | null;

  static from(message: EmailMessage): EmailMessageResponseDto {
    return {
      id: message.id,
      provider: message.provider,
      providerMessageId: message.providerMessageId ?? null,
      template: message.template,
      recipientMasked: message.recipientMasked,
      status: message.status,
      attempts: message.attempts,
      errorCode: message.errorCode ?? null,
      permanent: message.permanent,
      lastEventAt: message.lastEventAt ?? null,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      userId: message.userId ?? null,
      workshopId: message.workshopId ?? null,
      dealershipId: message.dealershipId ?? null,
      invitationId: message.invitationId ?? null,
      vehicleId: message.vehicleId ?? null,
      claimInviteId: message.claimInviteId ?? null,
      careEpisodeId: message.careEpisodeId ?? null,
    };
  }
}
