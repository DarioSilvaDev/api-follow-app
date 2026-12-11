import { BadRequestException, Injectable } from '@nestjs/common';
import { EmailMessageStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../common/database/prisma.service';
import {
  EMAIL_EVENT_STATUS,
  statusesAtRank,
  statusesBelow,
} from '../../email-delivery-status';
import { ProcessResendWebhookCommand } from './process-resend-webhook.command';

export type ProcessResendWebhookOutcome =
  | 'applied'
  | 'orphan'
  | 'ignored_type'
  | 'ignored_stale'
  // Solo para logging: el evento repetido no se persiste (P2002).
  | 'duplicate';

export interface ProcessResendWebhookResult {
  svixId: string;
  type: string;
  emailId: string | null;
  outcome: ProcessResendWebhookOutcome;
}

/** Largo máximo de un valor normalizado del proveedor que se persiste. */
const MAX_NORMALIZED_LENGTH = 100;

/**
 * Procesa un webhook de Resend ya verificado (TL-1/TL-3/TL-4/TL-5).
 *
 * En una única transacción:
 * 1. valida la forma mínima del payload;
 * 2. inserta el `EmailWebhookEvent` (idempotente por `svixId`);
 * 3. si el tipo es conocido, correlaciona por `data.email_id` ==
 *    `EmailMessage.providerMessageId` y aplica la transición monotónica.
 *
 * Respuestas del controller: 204 para éxito/duplicado/huérfano/tipo
 * desconocido; 400 si el payload no tiene forma utilizable; 500 solo si la DB
 * falla de forma transitoria (el reintento del proveedor es idempotente).
 */
@Injectable()
export class ProcessResendWebhookHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(
    command: ProcessResendWebhookCommand,
  ): Promise<ProcessResendWebhookResult> {
    const { svixId, payload } = command;

    const type = typeof payload.type === 'string' ? payload.type.trim() : '';
    const createdAtRaw =
      typeof payload.created_at === 'string' ? payload.created_at : '';
    const providerCreatedAt = new Date(createdAtRaw);
    if (!type || !createdAtRaw || Number.isNaN(providerCreatedAt.getTime())) {
      throw new BadRequestException('Invalid webhook payload');
    }

    const data = asRecord(payload.data);
    const emailId =
      typeof data.email_id === 'string' && data.email_id.trim().length > 0
        ? data.email_id.trim()
        : null;

    // Solo se persisten campos normalizados: nunca el payload, from/to,
    // subject, body, IP/UA ni mensajes de diagnóstico (TL-6).
    const normalized = {
      bounceType:
        type === 'email.bounced'
          ? normalizeProviderField(asRecord(data.bounce).type)
          : null,
      bounceSubType:
        type === 'email.bounced'
          ? normalizeProviderField(asRecord(data.bounce).subType)
          : null,
      suppressedReason:
        type === 'email.suppressed'
          ? normalizeProviderField(asRecord(data.suppressed).type)
          : null,
    };

    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const eventBase = {
          svixId,
          type,
          emailId,
          providerCreatedAt,
          ...normalized,
        };

        const nextStatus = EMAIL_EVENT_STATUS[type];
        if (!nextStatus) {
          await tx.emailWebhookEvent.create({
            data: {
              ...eventBase,
              emailMessageId: null,
              outcome: 'ignored_type',
            },
          });
          return 'ignored_type' as const;
        }

        // Única correlación válida (TL-5). Sin email_id o sin mensaje local el
        // evento es huérfano: se guarda y se responde 2xx para no provocar
        // reintentos infinitos.
        const message = emailId
          ? await tx.emailMessage.findUnique({
              where: { providerMessageId: emailId },
              select: { id: true },
            })
          : null;

        if (!message) {
          await tx.emailWebhookEvent.create({
            data: { ...eventBase, emailMessageId: null, outcome: 'orphan' },
          });
          return 'orphan' as const;
        }

        // Update condicional: la decisión de monotonía se evalúa en la DB
        // contra la fila bloqueada, así dos eventos concurrentes no se pisan.
        const updated = await tx.emailMessage.updateMany({
          where: buildTransitionWhere(
            message.id,
            nextStatus,
            providerCreatedAt,
          ),
          data: { status: nextStatus },
        });

        const applied = updated.count > 0;
        if (applied) {
          // lastEventAt = max(lastEventAt, eventCreatedAt), también atómico:
          // un evento de mayor rank pero más viejo no puede retrocederlo.
          await tx.emailMessage.updateMany({
            where: {
              id: message.id,
              OR: [
                { lastEventAt: null },
                { lastEventAt: { lt: providerCreatedAt } },
              ],
            },
            data: { lastEventAt: providerCreatedAt },
          });
        }
        await tx.emailWebhookEvent.create({
          data: {
            ...eventBase,
            emailMessageId: message.id,
            outcome: applied ? 'applied' : 'ignored_stale',
          },
        });
        return applied ? ('applied' as const) : ('ignored_stale' as const);
      });

      return { svixId, type, emailId, outcome };
    } catch (error) {
      // Reintento del proveedor: el svix-id ya existe. Idempotente, 204.
      if (isUniqueConstraintError(error)) {
        return { svixId, type, emailId, outcome: 'duplicate' };
      }
      throw error;
    }
  }
}

/**
 * Condición de transición monotónica (TL-4):
 * - rank nuevo > rank actual → aplica;
 * - rank igual → aplica solo si el evento es más nuevo que `lastEventAt`.
 * Nunca se baja de rango: un `delivered` tardío no pisa un `bounced`.
 */
function buildTransitionWhere(
  id: string,
  next: EmailMessageStatus,
  providerCreatedAt: Date,
): Prisma.EmailMessageWhereInput {
  const below = statusesBelow(next);
  const sameRank = statusesAtRank(next);

  const or: Prisma.EmailMessageWhereInput[] = [];
  if (below.length > 0) {
    or.push({ status: { in: below } });
  }
  if (sameRank.length > 0) {
    or.push({
      status: { in: sameRank },
      OR: [{ lastEventAt: null }, { lastEventAt: { lt: providerCreatedAt } }],
    });
  }

  return { id, OR: or };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

/** Texto normalizado: sin control chars, colapsado y acotado. */
function normalizeProviderField(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const cleaned = value
    .replace(/\p{Cc}|\p{Cf}|\u2028|\u2029/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, MAX_NORMALIZED_LENGTH) : null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
