import type { EmailMessageStatus, EmailProvider } from '@prisma/client';

/** Token de inyección del registro de envíos (TL-9). */
export const EMAIL_MESSAGE_REPOSITORY = Symbol('EMAIL_MESSAGE_REPOSITORY');

/**
 * Fila a persistir por cada envío lógico de email (TL-9).
 *
 * Solo campos seguros (TL-6): destinatario enmascarado, ids de contexto,
 * plantilla, estado y diagnóstico. Nunca el email completo, `subject`, body,
 * `from`/`to`, payload del proveedor ni tokens.
 */
export interface EmailMessageRecord {
  provider: EmailProvider;
  /** Id que devolvió el proveedor (`data.id` en Resend). Null si no hubo. */
  providerMessageId: string | null;
  template: string;
  recipientMasked: string;
  status: EmailMessageStatus;
  attempts: number;
  errorCode: string | null;
  permanent: boolean;
  userId: string | null;
  workshopId: string | null;
  dealershipId: string | null;
  invitationId: string | null;
  vehicleId: string | null;
  /** `MailContext.inviteId`: correlación de los mails de reclamo. */
  claimInviteId: string | null;
  careEpisodeId: string | null;
}

/**
 * Registro de envíos (TL-9). Vive en `src/common/mail/` y lo exporta
 * `MailModule`: `EmailDeliveryModule` puede importarlo, nunca al revés.
 *
 * `persist` propaga los errores de DB: quien lo llama (MailService) es el que
 * decide que un fallo de persistencia nunca afecta al envío (D-109).
 */
export interface EmailMessageRepository {
  persist(record: EmailMessageRecord): Promise<void>;
}
