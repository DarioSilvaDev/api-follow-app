import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Eventos auditables de administración de roles del taller (R4). */
export const WORKSHOP_AUDIT_EVENTS = {
  ROLE_CREATED: 'workshop.role.created',
  ROLE_UPDATED: 'workshop.role.updated',
  ROLE_DELETED: 'workshop.role.deleted',
} as const;

export type WorkshopAuditEvent =
  (typeof WORKSHOP_AUDIT_EVENTS)[keyof typeof WORKSHOP_AUDIT_EVENTS];

export interface WorkshopAuditEntry {
  /** Cliente de la MISMA transacción del cambio auditado (atómico). */
  tx: Prisma.TransactionClient;
  workshopId: string;
  actorUserId: string | null;
  event: WorkshopAuditEvent;
  entityType: string;
  entityId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/**
 * WorkshopAuditService — persistencia durable de cambios administrativos.
 *
 * `EventEmitter2` es in-process y sin outbox: no sustituye una auditoría.
 * Se escribe en la misma transacción que el cambio para que no exista un
 * cambio sin registro (ni un registro sin cambio).
 *
 * Eventos de rol/permiso: decisión del tech lead (PR D) de NO emitir
 * `workshop.role.updated` / `workshop.permission.assigned|revoked` todavía.
 * Sin consumidor real son contrato especulativo; el audit log es el registro
 * autoritativo y el frontend consume por refetch. Se agregarán cuando exista
 * un consumidor, SIEMPRE después del commit y desde el handler (nunca dentro
 * de la transacción ni desde el repositorio), con payload mínimo
 * `{ auditLogId, workshopId, roleId, actorUserId, addedPermissionCodes,
 * removedPermissionCodes, occurredAt }`.
 *
 * @see DOCS-DESIGN-AUTORIZACION-V1.md R4
 * @see DOCS-IMPLEMENTATION-PLAN-AUTORIZACION-V1.md §9
 */
@Injectable()
export class WorkshopAuditService {
  async record(entry: WorkshopAuditEntry): Promise<void> {
    await entry.tx.workshopAuditLog.create({
      data: {
        workshopId: entry.workshopId,
        actorUserId: entry.actorUserId,
        contextType: 'WORKSHOP',
        event: entry.event,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        ...(entry.before !== undefined ? { before: entry.before } : {}),
        ...(entry.after !== undefined ? { after: entry.after } : {}),
      },
    });
  }
}
