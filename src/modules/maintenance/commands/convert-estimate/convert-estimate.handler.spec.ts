import { BadRequestException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { ConvertEstimateHandler } from './convert-estimate.handler';
import { ConvertEstimateCommand } from './convert-estimate.command';

/**
 * ConvertEstimateHandler — PR E.
 * Lock de la fila del estimate, tenant fail-closed, revalidación dentro de la
 * transacción, gate accepted→converted y evento existente después del commit.
 */
describe('ConvertEstimateHandler — lock, tenant and conversion gates', () => {
  let handler: ConvertEstimateHandler;
  let prisma: any;
  let eventEmitter: { emit: jest.Mock };
  let gateService: { assertReadyForConversion: jest.Mock };

  const estimate = {
    id: 'est-1',
    workshopId: 'w-1',
    vehicleId: 'v-1',
    branchId: 'b-1',
    customerId: 'c-1',
    careEpisodeId: null as string | null,
    status: 'accepted',
    workOrderId: null as string | null,
    validUntil: null as Date | null,
    items: [
      {
        type: 'labor',
        description: 'Alineación',
        quantity: 1,
        unitPrice: 100,
        total: 100,
        isTaxable: true,
        sortOrder: 0,
      },
    ],
  };
  const lockedRow = { id: 'est-1', status: 'accepted', workshop_id: 'w-1' };
  const createdWorkOrder = {
    id: 'wo-1',
    number: 'WO-1',
    vehicleId: 'v-1',
    workshopId: 'w-1',
  };
  const detailedWorkOrder = { ...createdWorkOrder, items: [] };

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([lockedRow]),
      estimate: {
        findUnique: jest.fn().mockResolvedValue(estimate),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      workshopBranch: { findFirst: jest.fn().mockResolvedValue({ id: 'b-1' }) },
      careEpisode: { findFirst: jest.fn() },
      workOrder: {
        create: jest.fn().mockResolvedValue(createdWorkOrder),
        findUnique: jest.fn().mockResolvedValue(detailedWorkOrder),
      },
      workOrderItem: { createMany: jest.fn() },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    eventEmitter = { emit: jest.fn() };
    gateService = {
      assertReadyForConversion: jest.fn().mockResolvedValue(undefined),
    };
    handler = new ConvertEstimateHandler(
      prisma,
      eventEmitter as unknown as EventEmitter2,
      gateService as any,
    );
  });

  const run = () =>
    handler.execute(new ConvertEstimateCommand('est-1', 'u-1', 'w-1'));

  it('404 si el estimate no existe (nunca continúa)', async () => {
    prisma.$queryRaw.mockResolvedValue([]);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('404 si el estimate es de otro taller (no revela existencia)', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { ...lockedRow, workshop_id: 'w-other' },
    ]);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });

  it('400 si el estado no es accepted', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...lockedRow, status: 'sent' }]);

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });

  it('convierte: lee con lock ANTES del detalle, crea WO con el tenant del estimate, copia items y aplica el gate', async () => {
    const result = await run();

    expect(result).toEqual(detailedWorkOrder);
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.estimate.findUnique.mock.invocationCallOrder[0],
    );
    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: {
        number: expect.stringMatching(/^WO-\d+$/),
        vehicleId: 'v-1',
        workshopId: 'w-1',
        branchId: 'b-1',
        customerId: 'c-1',
        status: 'open',
      },
    });
    expect(prisma.workOrderItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          workOrderId: 'wo-1',
          description: 'Alineación',
          sortOrder: 0,
        }),
      ],
    });
    expect(prisma.estimate.updateMany).toHaveBeenCalledWith({
      where: { id: 'est-1', status: 'accepted', workOrderId: null },
      data: { status: 'converted', workOrderId: 'wo-1' },
    });
    expect(gateService.assertReadyForConversion).toHaveBeenCalledWith(
      prisma,
      'est-1',
    );
  });

  it('sin gates D-9 → 409 propagado y NO se crea work order', async () => {
    gateService.assertReadyForConversion.mockRejectedValue(
      new ConflictException('missing gates'),
    );

    await expect(run()).rejects.toThrow(ConflictException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('emite el evento existente work-order.created SOLO después del commit', async () => {
    await run();

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'work-order.created',
      expect.objectContaining({
        workOrderId: 'wo-1',
        number: 'WO-1',
        vehicleId: 'v-1',
      }),
    );
    expect(prisma.$transaction.mock.invocationCallOrder[0]).toBeLessThan(
      eventEmitter.emit.mock.invocationCallOrder[0],
    );
  });

  it('gate count=0 (doble conversión) → 400', async () => {
    prisma.estimate.updateMany.mockResolvedValue({ count: 0 });

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('400 si validUntil ya venció', async () => {
    prisma.estimate.findUnique.mockResolvedValue({
      ...estimate,
      validUntil: new Date('2020-01-01T00:00:00.000Z'),
    });

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });

  it('400 si la sucursal no pertenece al taller del estimate', async () => {
    prisma.workshopBranch.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });

  it('400 si el care episode no coincide con taller/vehículo', async () => {
    prisma.estimate.findUnique.mockResolvedValue({
      ...estimate,
      careEpisodeId: 'ce-1',
    });
    prisma.careEpisode.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.careEpisode.findFirst).toHaveBeenCalledWith({
      where: { id: 'ce-1', workshopId: 'w-1', vehicleId: 'v-1' },
      select: { id: true },
    });
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });

  it('400 si el estimate ya tiene workOrderId aunque el lock diga accepted', async () => {
    prisma.estimate.findUnique.mockResolvedValue({
      ...estimate,
      workOrderId: 'wo-legacy',
    });

    await expect(run()).rejects.toThrow(BadRequestException);
    expect(prisma.workOrder.create).not.toHaveBeenCalled();
  });
});
