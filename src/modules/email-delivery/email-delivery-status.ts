import { EmailMessageStatus } from '@prisma/client';

/**
 * Mapeo tipo de evento del proveedor → estado local (TL-4/TL-7).
 *
 * Solo los 6 eventos suscriptos en Fase 1. Cualquier otro tipo se persiste como
 * `ignored_type` y responde 204: agregar una suscripción en Resend no puede
 * romper el endpoint.
 */
export const EMAIL_EVENT_STATUS: Readonly<Record<string, EmailMessageStatus>> =
  {
    'email.sent': EmailMessageStatus.accepted,
    'email.delivered': EmailMessageStatus.delivered,
    'email.bounced': EmailMessageStatus.bounced,
    'email.complained': EmailMessageStatus.complained,
    'email.failed': EmailMessageStatus.provider_failed,
    'email.suppressed': EmailMessageStatus.suppressed,
  };

/**
 * Rank monotónico: un evento nunca baja el estado de un mensaje.
 * `send_failed` es local (sin `providerMessageId`) y queda en el fondo.
 * El grupo terminal comparte rank 40; entre ellos decide `lastEventAt`.
 */
export const STATUS_RANK: Readonly<Record<EmailMessageStatus, number>> = {
  [EmailMessageStatus.send_failed]: 0,
  [EmailMessageStatus.accepted]: 10,
  [EmailMessageStatus.delayed]: 20,
  [EmailMessageStatus.delivered]: 30,
  [EmailMessageStatus.bounced]: 40,
  [EmailMessageStatus.complained]: 40,
  [EmailMessageStatus.suppressed]: 40,
  [EmailMessageStatus.provider_failed]: 40,
};

const ALL_STATUSES = Object.values(EmailMessageStatus);

/** Estados estrictamente por debajo del rank de `status`. */
export function statusesBelow(
  status: EmailMessageStatus,
): EmailMessageStatus[] {
  const rank = STATUS_RANK[status];
  return ALL_STATUSES.filter((candidate) => STATUS_RANK[candidate] < rank);
}

/** Estados que comparten el rank de `status` (el grupo terminal). */
export function statusesAtRank(
  status: EmailMessageStatus,
): EmailMessageStatus[] {
  const rank = STATUS_RANK[status];
  return ALL_STATUSES.filter((candidate) => STATUS_RANK[candidate] === rank);
}
