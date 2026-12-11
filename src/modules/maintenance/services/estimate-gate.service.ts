import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  EstimateClientDecisionSource,
  EstimateDecision,
  EstimateDecisionGate,
  EstimateStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';

export type EstimateClientDecision = 'accepted' | 'rejected';

export interface EstimateGateActor {
  estimateId: string;
  workshopId: string;
  actorUserId: string;
  actorMemberId: string;
}

export interface EstimateGateState {
  technicalValidatedAt: Date | null;
  commercialAuthorizedAt: Date | null;
  clientDecision: EstimateClientDecision | null;
  clientDecidedAt: Date | null;
}

interface LockedEstimate {
  id: string;
  status: EstimateStatus;
  workshop_id: string;
}

/**
 * EstimateGateService — D-9 completo sobre `EstimateDecision`.
 *
 * `EstimateDecision` es un historial append-only: el estado actual de cada
 * gate se deriva de la decisión MÁS RECIENTE por gate. Reglas:
 * - validación técnica: estimate `draft`, una sola vez;
 * - autorización comercial: requiere validación técnica; al autorizar pasa
 *   `draft → sent` (recién ahí se envía al cliente);
 * - decisión del cliente: requiere `sent` + ambos gates; aceptación pasa a
 *   `accepted`, rechazo a `rejected` (motivo obligatorio);
 * - conversión: exige ambos gates + aceptación del cliente.
 *
 * Toda mutación bloquea la fila del estimate (`FOR UPDATE`) y verifica tenant
 * (`id + workshopId` del contexto) dentro de una transacción.
 */
@Injectable()
export class EstimateGateService {
  constructor(private readonly prisma: PrismaService) {}

  async validate(params: EstimateGateActor): Promise<EstimateDecision> {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lockEstimate(tx, params);
      if (estimate.status !== EstimateStatus.draft) {
        throw new ConflictException('Only draft estimates can be validated');
      }
      const state = await this.getState(tx, params.estimateId);
      if (state.technicalValidatedAt) {
        throw new ConflictException('Estimate already technically validated');
      }
      return this.record(tx, params, EstimateDecisionGate.technical_validation);
    });
  }

  async authorize(params: EstimateGateActor): Promise<EstimateDecision> {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lockEstimate(tx, params);
      if (estimate.status !== EstimateStatus.draft) {
        throw new ConflictException('Only draft estimates can be authorized');
      }
      const state = await this.getState(tx, params.estimateId);
      if (!state.technicalValidatedAt) {
        throw new ConflictException(
          'Technical validation is required before commercial authorization',
        );
      }
      if (state.commercialAuthorizedAt) {
        throw new ConflictException(
          'Estimate already commercially authorized',
        );
      }

      const decision = await this.record(
        tx,
        params,
        EstimateDecisionGate.commercial_authorization,
      );
      await tx.estimate.update({
        where: { id: params.estimateId },
        data: { status: EstimateStatus.sent },
      });
      return decision;
    });
  }

  async recordClientDecision(
    params: EstimateGateActor & {
      decision: EstimateClientDecision;
      source?: EstimateClientDecisionSource;
      reason?: string;
      notes?: string;
    },
  ): Promise<EstimateDecision> {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await this.lockEstimate(tx, params);
      if (estimate.status !== EstimateStatus.sent) {
        throw new ConflictException(
          'Client decision can only be recorded for sent estimates',
        );
      }
      const state = await this.getState(tx, params.estimateId);
      if (!state.technicalValidatedAt || !state.commercialAuthorizedAt) {
        throw new ConflictException(
          'Estimate must be technically validated and commercially authorized first',
        );
      }
      if (state.clientDecision) {
        throw new ConflictException('Client decision already recorded');
      }
      if (params.decision === 'rejected' && !params.reason) {
        throw new BadRequestException(
          'A reason is required when the client rejects the estimate',
        );
      }

      const gate =
        params.decision === 'accepted'
          ? EstimateDecisionGate.client_acceptance
          : EstimateDecisionGate.client_rejection;
      const decision = await this.record(tx, params, gate, {
        source: params.source,
        reason: params.reason,
        notes: params.notes,
      });

      await tx.estimate.update({
        where: { id: params.estimateId },
        data:
          params.decision === 'accepted'
            ? { status: EstimateStatus.accepted, acceptedAt: new Date() }
            : { status: EstimateStatus.rejected, rejectedAt: new Date() },
      });
      return decision;
    });
  }

  /** Estado derivado: última decisión por gate. */
  async getState(
    db: Prisma.TransactionClient,
    estimateId: string,
  ): Promise<EstimateGateState> {
    const rows = await db.estimateDecision.findMany({
      where: { estimateId },
      orderBy: [{ decidedAt: 'desc' }, { id: 'desc' }],
    });

    // No confiar solo en el ORDER BY de la DB: comparar también en memoria.
    const latest = new Map<EstimateDecisionGate, EstimateDecision>();
    for (const row of rows) {
      const current = latest.get(row.gate);
      if (!current || row.decidedAt > current.decidedAt) {
        latest.set(row.gate, row);
      }
    }

    const acceptance = latest.get(EstimateDecisionGate.client_acceptance);
    const rejection = latest.get(EstimateDecisionGate.client_rejection);
    const client =
      (acceptance && rejection)
        ? acceptance.decidedAt >= rejection.decidedAt
          ? acceptance
          : rejection
        : acceptance ?? rejection ?? null;

    return {
      technicalValidatedAt:
        latest.get(EstimateDecisionGate.technical_validation)?.decidedAt ??
        null,
      commercialAuthorizedAt:
        latest.get(EstimateDecisionGate.commercial_authorization)?.decidedAt ??
        null,
      clientDecision: client
        ? client.gate === EstimateDecisionGate.client_acceptance
          ? 'accepted'
          : 'rejected'
        : null,
      clientDecidedAt: client?.decidedAt ?? null,
    };
  }

  /** Puerta de la conversión estimate → work order (dentro de su tx). */
  async assertReadyForConversion(
    tx: Prisma.TransactionClient,
    estimateId: string,
  ): Promise<void> {
    const state = await this.getState(tx, estimateId);
    const missing: string[] = [];
    if (!state.technicalValidatedAt) missing.push('technical_validation');
    if (!state.commercialAuthorizedAt) missing.push('commercial_authorization');
    if (state.clientDecision !== 'accepted') missing.push('client_acceptance');

    if (missing.length > 0) {
      throw new ConflictException(
        `Estimate is missing required gates: ${missing.join(', ')}`,
      );
    }
  }

  private async lockEstimate(
    tx: Prisma.TransactionClient,
    params: { estimateId: string; workshopId: string },
  ): Promise<LockedEstimate> {
    const rows = await tx.$queryRaw<LockedEstimate[]>`
      SELECT id, status, workshop_id
      FROM estimates
      WHERE id = ${params.estimateId}::uuid
      FOR UPDATE
    `;
    if (rows.length === 0 || rows[0].workshop_id !== params.workshopId) {
      throw new NotFoundException('Estimate', params.estimateId);
    }
    return rows[0];
  }

  private record(
    tx: Prisma.TransactionClient,
    params: EstimateGateActor,
    gate: EstimateDecisionGate,
    extra?: {
      source?: EstimateClientDecisionSource;
      reason?: string;
      notes?: string;
    },
  ): Promise<EstimateDecision> {
    return tx.estimateDecision.create({
      data: {
        estimateId: params.estimateId,
        gate,
        actorUserId: params.actorUserId,
        actorMemberId: params.actorMemberId,
        ...(extra?.source ? { source: extra.source } : {}),
        ...(extra?.reason ? { reason: extra.reason } : {}),
        ...(extra?.notes ? { notes: extra.notes } : {}),
      },
    });
  }
}
