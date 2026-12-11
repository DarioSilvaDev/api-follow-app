import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export type OwnerReducingAction =
  | 'member.remove'
  | 'member.role.update'
  | 'member.deactivate'
  | 'user.deactivate';

/**
 * WorkshopOwnerInvariant — R1 / Fase C.
 *
 * Todo taller debe conservar al menos un `WorkshopMember` con:
 * - `status = 'active'`;
 * - usuario `status = 'active'` y `deletedAt = null`;
 * - rol `isSystem = true` y `code = 'owner'` del MISMO workshopId.
 *
 * Las verificaciones se ejecutan DENTRO de una transacción interactiva:
 * se bloquea la fila del taller (`SELECT ... FOR UPDATE`) para serializar
 * todas las mutaciones de membresía de ese tenant y se re-cuenta después
 * del lock. Dos Owners que salen/son degradados en concurrencia no pueden
 * dejar el taller sin Owner.
 *
 * La operación que deja al último Owner se rechaza con 409 CONFLICT
 * (no 403/404) y exige transferencia de propiedad previa. No se crea un
 * endpoint de transferencia: no existe y requiere decisión separada.
 *
 * @see DOCS-DESIGN-AUTORIZACION-V1.md R1/R2/R3
 * @see DOCS-IMPLEMENTATION-PLAN-AUTORIZACION-V1.md §8 — Fase C
 */
@Injectable()
export class WorkshopOwnerInvariant {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bloquea el workshop y verifica que `memberId` no sea el último Owner
   * activo que quedaría tras la operación. Llamar SIEMPRE dentro de
   * `prisma.$transaction(...)` y solo cuando la operación reduce Owners.
   */
  async assertNotRemovingLastActiveOwner(params: {
    tx: Prisma.TransactionClient;
    workshopId: string;
    memberId: string;
    action: OwnerReducingAction;
  }): Promise<void> {
    await this.lockWorkshop(params.tx, params.workshopId);

    const owners = await this.activeOwners(params.tx, params.workshopId);
    if (owners.length === 1 && owners[0].id === params.memberId) {
      throw new ConflictException(
        `Cannot ${params.action}: the workshop must keep at least one active owner. Transfer ownership first.`,
      );
    }
  }

  /**
   * Para baja/desactivación de usuario: revisa TODOS los talleres donde el
   * usuario es Owner activo. Bloquea en orden determinista (workshopId)
   * para evitar deadlocks entre transacciones que tocan varios talleres.
   */
  async assertUserDeactivationAllowed(params: {
    tx: Prisma.TransactionClient;
    userId: string;
  }): Promise<void> {
    const memberships = await params.tx.workshopMember.findMany({
      where: {
        userId: params.userId,
        status: 'active',
        role: { isSystem: true, code: 'owner' },
        user: { status: 'active', deletedAt: null },
      },
      select: { id: true, workshopId: true },
      orderBy: { workshopId: 'asc' },
    });

    for (const membership of memberships) {
      await this.lockWorkshop(params.tx, membership.workshopId);
      const owners = await this.activeOwners(params.tx, membership.workshopId);
      if (owners.length === 1 && owners[0].id === membership.id) {
        throw new ConflictException(
          'Cannot deactivate/delete user: the workshop must keep at least one active owner. Transfer ownership first.',
        );
      }
    }
  }

  /** SELECT ... FOR UPDATE sobre el taller: punto único de serialización. */
  async lockWorkshop(
    tx: Prisma.TransactionClient,
    workshopId: string,
  ): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "workshops" WHERE id = ${workshopId}::uuid FOR UPDATE
    `;
    if (rows.length === 0) {
      throw new NotFoundException('Workshop', workshopId);
    }
  }

  private activeOwners(
    tx: Prisma.TransactionClient,
    workshopId: string,
  ): Promise<Array<{ id: string }>> {
    return tx.workshopMember.findMany({
      where: {
        workshopId,
        status: 'active',
        role: { workshopId, isSystem: true, code: 'owner' },
        user: { status: 'active', deletedAt: null },
      },
      select: { id: true },
    });
  }
}
