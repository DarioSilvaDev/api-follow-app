import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';
import { EstimateGateService } from './estimate-gate.service';

/**
 * EstimateGateService — D-9 completo sobre EstimateDecision.
 * Estado derivado de la última decisión por gate, tenant por lock y
 * reglas de secuencia validate → authorize → client-decision → convert.
 */
describe('EstimateGateService', () => {
  let service: EstimateGateService;
  let prisma: any;

  const actor = {
    estimateId: 'est-1',
    workshopId: 'w-1',
    actorUserId: 'u-1',
    actorMemberId: 'm-1',
  };

  const lockedRow = { id: 'est-1', status: 'draft', workshop_id: 'w-1' };

  const decision = (
    gate: string,
    decidedAt: Date = new Date('2026-12-09T10:00:00.000Z'),
  ) => ({ id: `d-${gate}`, gate, decidedAt });

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([lockedRow]),
      estimate: { update: jest.fn().mockResolvedValue({}) },
      estimateDecision: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(({ data }: any) =>
          Promise.resolve({ id: 'd-1', ...data }),
        ),
      },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    service = new EstimateGateService(prisma as any);
  });

  const rows = (...items: ReturnType<typeof decision>[]) =>
    prisma.estimateDecision.findMany.mockResolvedValue(items);

  // ── validate ──────────────────────────────────────────────
  it('validate registra technical_validation con el actor', async () => {
    const result = await service.validate(actor);

    expect(result).toMatchObject({ gate: 'technical_validation' });
    expect(prisma.estimateDecision.create).toHaveBeenCalledWith({
      data: {
        estimateId: 'est-1',
        gate: 'technical_validation',
        actorUserId: 'u-1',
        actorMemberId: 'm-1',
      },
    });
  });

  it('validate: estimate de otro taller → 404 sin decidir', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { ...lockedRow, workshop_id: 'w-other' },
    ]);

    await expect(service.validate(actor)).rejects.toThrow(NotFoundException);
    expect(prisma.estimateDecision.create).not.toHaveBeenCalled();
  });

  it('validate: solo desde draft y una sola vez', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    await expect(service.validate(actor)).rejects.toThrow(ConflictException);

    prisma.$queryRaw.mockResolvedValue([lockedRow]);
    rows(decision('technical_validation'));
    await expect(service.validate(actor)).rejects.toThrow(ConflictException);
    expect(prisma.estimateDecision.create).not.toHaveBeenCalled();
  });

  // ── authorize ────────────────────────────────────────────
  it('authorize exige validación técnica previa', async () => {
    await expect(service.authorize(actor)).rejects.toThrow(ConflictException);
    expect(prisma.estimateDecision.create).not.toHaveBeenCalled();
    expect(prisma.estimate.update).not.toHaveBeenCalled();
  });

  it('authorize registra commercial_authorization y pasa draft → sent', async () => {
    rows(decision('technical_validation'));

    await service.authorize(actor);

    expect(prisma.estimateDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ gate: 'commercial_authorization' }),
    });
    expect(prisma.estimate.update).toHaveBeenCalledWith({
      where: { id: 'est-1' },
      data: { status: 'sent' },
    });
  });

  it('authorize: no duplica si ya está autorizado', async () => {
    rows(
      decision('technical_validation'),
      decision('commercial_authorization'),
    );

    await expect(service.authorize(actor)).rejects.toThrow(ConflictException);
  });

  // ── client decision ──────────────────────────────────────
  const bothGates = () =>
    rows(
      decision('technical_validation'),
      decision('commercial_authorization'),
    );

  it('client-decision exige estado sent', async () => {
    await expect(
      service.recordClientDecision({ ...actor, decision: 'accepted' }),
    ).rejects.toThrow(ConflictException);
  });

  it('client-decision exige ambos gates', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    rows(decision('technical_validation'));

    await expect(
      service.recordClientDecision({ ...actor, decision: 'accepted' }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.estimateDecision.create).not.toHaveBeenCalled();
  });

  it('rechazo exige motivo', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    bothGates();

    await expect(
      service.recordClientDecision({ ...actor, decision: 'rejected' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('aceptación registra client_acceptance y pasa a accepted con acceptedAt', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    bothGates();

    await service.recordClientDecision({
      ...actor,
      decision: 'accepted',
      source: 'email',
    });

    expect(prisma.estimateDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        gate: 'client_acceptance',
        source: 'email',
      }),
    });
    expect(prisma.estimate.update).toHaveBeenCalledWith({
      where: { id: 'est-1' },
      data: { status: 'accepted', acceptedAt: expect.any(Date) },
    });
  });

  it('rechazo registra client_rejection con motivo y pasa a rejected', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    bothGates();

    await service.recordClientDecision({
      ...actor,
      decision: 'rejected',
      reason: 'Precio',
    });

    expect(prisma.estimateDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        gate: 'client_rejection',
        reason: 'Precio',
      }),
    });
    expect(prisma.estimate.update).toHaveBeenCalledWith({
      where: { id: 'est-1' },
      data: { status: 'rejected', rejectedAt: expect.any(Date) },
    });
  });

  it('no permite una segunda decisión del cliente', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);
    rows(
      decision('technical_validation'),
      decision('commercial_authorization'),
      decision('client_acceptance'),
    );

    await expect(
      service.recordClientDecision({ ...actor, decision: 'rejected', reason: 'x' }),
    ).rejects.toThrow(ConflictException);
  });

  // ── getState / conversion ───────────────────────────────
  it('getState toma la decisión MÁS RECIENTE por gate', async () => {
    rows(
      decision('technical_validation', new Date('2026-12-09T09:00:00.000Z')),
      decision('technical_validation', new Date('2026-12-09T11:00:00.000Z')),
      decision('commercial_authorization', new Date('2026-12-09T12:00:00.000Z')),
      decision('client_rejection', new Date('2026-12-09T13:00:00.000Z')),
      decision('client_acceptance', new Date('2026-12-09T14:00:00.000Z')),
    );

    const state = await service.getState(prisma, 'est-1');

    expect(state.technicalValidatedAt).toEqual(
      new Date('2026-12-09T11:00:00.000Z'),
    );
    expect(state.clientDecision).toBe('accepted');
    expect(state.clientDecidedAt).toEqual(
      new Date('2026-12-09T14:00:00.000Z'),
    );
  });

  it('assertReadyForConversion lista los gates faltantes', async () => {
    rows(decision('technical_validation'));

    await expect(
      service.assertReadyForConversion(prisma, 'est-1'),
    ).rejects.toThrow(
      'Estimate is missing required gates: commercial_authorization, client_acceptance',
    );
  });

  it('assertReadyForConversion pasa con validación + autorización + aceptación', async () => {
    rows(
      decision('technical_validation'),
      decision('commercial_authorization'),
      decision('client_acceptance'),
    );

    await expect(
      service.assertReadyForConversion(prisma, 'est-1'),
    ).resolves.toBeUndefined();
  });

  it('un rechazo del cliente no habilita la conversión', async () => {
    rows(
      decision('technical_validation'),
      decision('commercial_authorization'),
      decision('client_rejection', new Date('2026-12-09T15:00:00.000Z')),
    );

    await expect(
      service.assertReadyForConversion(prisma, 'est-1'),
    ).rejects.toThrow('client_acceptance');
  });
});
