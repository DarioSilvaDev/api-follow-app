import { Injectable, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { EstimateStatus } from '@prisma/client';
import { WorkOrderCreatedEvent } from '../../events/work-order-created.event';
import { EstimateGateService } from '../../services/estimate-gate.service';
import { ConvertEstimateCommand } from './convert-estimate.command';

interface LockedEstimateRow {
  id: string;
  status: EstimateStatus;
  workshop_id: string;
}

/**
 * ConvertEstimateHandler — convierte un presupuesto aceptado en WorkOrder.
 *
 * Concurrencia y tenant (PR E):
 * - El `estimate` se re-lee DENTRO de la transacción con `SELECT ... FOR UPDATE`;
 *   dos conversiones simultáneas no pueden crear dos work orders.
 * - `workshopId` del contexto se compara con el del estimate (fail-closed,
 *   404 sin revelar existencia).
 * - El estado, las relaciones y los items se revalidan después del lock; el
 *   `updateMany` condicional (accepted + workOrderId null) es el último gate.
 * - workshopId/branchId/customerId/vehicleId del WorkOrder salen del estimate
 *   verificado, nunca del body.
 */
@Injectable()
export class ConvertEstimateHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly estimateGate: EstimateGateService,
  ) {}

  async execute(command: ConvertEstimateCommand) {
    const workOrder = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedEstimateRow[]>`
        SELECT id, status, workshop_id
        FROM estimates
        WHERE id = ${command.id}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Estimate', command.id);
      }

      const row = locked[0];
      if (row.workshop_id !== command.workshopId) {
        throw new NotFoundException('Estimate', command.id);
      }
      if (row.status !== EstimateStatus.accepted) {
        throw new BadRequestException(
          'Only accepted estimates can be converted to work orders',
        );
      }

      const estimate = await tx.estimate.findUnique({
        where: { id: command.id },
        include: { items: true },
      });
      if (!estimate || estimate.workshopId !== command.workshopId) {
        throw new NotFoundException('Estimate', command.id);
      }
      if (
        estimate.status !== EstimateStatus.accepted ||
        estimate.workOrderId !== null
      ) {
        throw new BadRequestException(
          'Only accepted estimates can be converted to work orders',
        );
      }
      if (estimate.validUntil && estimate.validUntil < startOfTodayUtc()) {
        throw new BadRequestException('Estimate is no longer valid');
      }

      // D-9: la conversión exige validación técnica, autorización comercial
      // y aceptación del cliente registradas en EstimateDecision.
      await this.estimateGate.assertReadyForConversion(tx, estimate.id);

      const branch = await tx.workshopBranch.findFirst({
        where: { id: estimate.branchId, workshopId: estimate.workshopId },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException(
          'Estimate branch does not belong to the workshop',
        );
      }

      if (estimate.careEpisodeId) {
        const episode = await tx.careEpisode.findFirst({
          where: {
            id: estimate.careEpisodeId,
            workshopId: estimate.workshopId,
            vehicleId: estimate.vehicleId,
          },
          select: { id: true },
        });
        if (!episode) {
          throw new BadRequestException(
            'Estimate care episode is inconsistent with the estimate',
          );
        }
      }

      const created = await tx.workOrder.create({
        data: {
          number: `WO-${Date.now()}`,
          vehicleId: estimate.vehicleId,
          workshopId: estimate.workshopId,
          branchId: estimate.branchId,
          customerId: estimate.customerId,
          status: 'open',
        },
      });

      if (estimate.items.length > 0) {
        await tx.workOrderItem.createMany({
          data: estimate.items.map((item) => ({
            workOrderId: created.id,
            type: item.type,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: item.total,
            isTaxable: item.isTaxable,
            sortOrder: item.sortOrder,
          })),
        });
      }

      // Último gate atómico: solo una conversión puede pasar accepted → converted.
      const gate = await tx.estimate.updateMany({
        where: {
          id: command.id,
          status: EstimateStatus.accepted,
          workOrderId: null,
        },
        data: {
          status: EstimateStatus.converted,
          workOrderId: created.id,
        },
      });
      if (gate.count !== 1) {
        throw new BadRequestException('Estimate was already converted');
      }

      return tx.workOrder.findUnique({
        where: { id: created.id },
        include: { items: true },
      });
    });

    if (!workOrder) {
      // Imposible salvo borrado concurrente del work order; no inventar 200.
      throw new NotFoundException('WorkOrder', command.id);
    }

    // Evento existente, SOLO después del commit (mismo patrón que
    // CreateWorkOrderHandler). No se agregan eventos nuevos.
    this.eventEmitter.emit(
      'work-order.created',
      new WorkOrderCreatedEvent(
        workOrder.id,
        workOrder.number,
        workOrder.vehicleId,
      ),
    );

    return workOrder;
  }
}

/** `validUntil` es @db.Date (medianoche UTC): comparar contra el día UTC. */
function startOfTodayUtc(): Date {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
}
