import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { CreateServiceRecordDto } from '../../dto/create-service-record.dto';
import { CreateServiceRecordCommand } from './create-service-record.command';
import { CreateServiceRecordHandler } from './create-service-record.handler';

/**
 * P0-04 / F-04: `workOrderId` y `performedByMemberId` del body deben
 * pertenecer al taller del contexto; la orden además al mismo vehículo.
 * Cross-tenant → 404 y sin escritura.
 */
describe('CreateServiceRecordHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: CreateServiceRecordHandler;
  let repository: { createServiceRecord: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let prisma: {
    workOrder: { findFirst: jest.Mock };
    workshopMember: { findFirst: jest.Mock };
  };

  const makeDto = (
    overrides: Partial<CreateServiceRecordDto> = {},
  ): CreateServiceRecordDto => ({
    vehicleId: 'vehicle-1',
    workshopId,
    mileageAtService: 45000,
    description: 'Cambio de aceite',
    serviceDate: '2026-12-20',
    ...overrides,
  });

  const run = (dto: CreateServiceRecordDto = makeDto()) =>
    handler.execute(new CreateServiceRecordCommand(dto, workshopId));

  beforeEach(() => {
    repository = {
      createServiceRecord: jest
        .fn()
        .mockResolvedValue({ id: 'sr-1', vehicleId: 'vehicle-1' }),
    };
    eventEmitter = { emit: jest.fn() };
    prisma = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-A' }) },
      workshopMember: {
        findFirst: jest.fn().mockResolvedValue({ id: 'member-A' }),
      },
    };
    handler = new CreateServiceRecordHandler(
      repository as never,
      eventEmitter as unknown as EventEmitter2,
      prisma as unknown as PrismaService,
    );
  });

  it('registra el servicio cuando orden y ejecutor pertenecen al taller', async () => {
    const result = await run(
      makeDto({ workOrderId: 'wo-A', performedByMemberId: 'member-A' }),
    );

    expect(result).toEqual(expect.objectContaining({ id: 'sr-1' }));
    expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'wo-A', workshopId, vehicleId: 'vehicle-1' },
      select: { id: true },
    });
    expect(prisma.workshopMember.findFirst).toHaveBeenCalledWith({
      where: { id: 'member-A', workshopId },
      select: { id: true },
    });
    expect(repository.createServiceRecord).toHaveBeenCalled();
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'service.recorded',
      expect.anything(),
    );
  });

  it('404 y sin escritura si la orden es de otro taller', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ workOrderId: 'wo-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createServiceRecord).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si la orden es del taller pero de otro vehículo', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(
      run(makeDto({ workOrderId: 'wo-A', vehicleId: 'vehicle-2' })),
    ).rejects.toThrow(NotFoundException);
    expect(repository.createServiceRecord).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el ejecutor es de otro taller', async () => {
    prisma.workshopMember.findFirst.mockResolvedValue(null);

    await expect(
      run(makeDto({ performedByMemberId: 'member-B' })),
    ).rejects.toThrow(NotFoundException);
    expect(repository.createServiceRecord).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el body apunta a otro taller', async () => {
    await expect(run(makeDto({ workshopId: 'workshop-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createServiceRecord).not.toHaveBeenCalled();
  });
});
