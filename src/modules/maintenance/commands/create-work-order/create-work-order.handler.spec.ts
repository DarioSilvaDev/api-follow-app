import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { CreateWorkOrderDto } from '../../dto/create-work-order.dto';
import { CreateWorkOrderCommand } from './create-work-order.command';
import { CreateWorkOrderHandler } from './create-work-order.handler';

/**
 * P0-04 / F-04: `branchId` y `appointmentId` del body deben pertenecer al
 * taller del contexto; el turno además al mismo vehículo. Cross-tenant → 404
 * y sin escritura.
 */
describe('CreateWorkOrderHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';
  const customerId = 'user-1';
  const number = 'WO-1';

  let handler: CreateWorkOrderHandler;
  let repository: { createWorkOrder: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let prisma: {
    workshopBranch: { findFirst: jest.Mock };
    appointment: { findFirst: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
  };

  const makeDto = (
    overrides: Partial<CreateWorkOrderDto> = {},
  ): CreateWorkOrderDto => ({
    vehicleId: 'vehicle-1',
    workshopId,
    branchId: 'branch-A',
    ...overrides,
  });

  const run = (dto: CreateWorkOrderDto = makeDto()) =>
    handler.execute(
      new CreateWorkOrderCommand(dto, customerId, number, workshopId),
    );

  beforeEach(() => {
    repository = {
      createWorkOrder: jest
        .fn()
        .mockResolvedValue({ id: 'wo-1', number, vehicleId: 'vehicle-1' }),
    };
    eventEmitter = { emit: jest.fn() };
    prisma = {
      workshopBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-A' }),
      },
      appointment: { findFirst: jest.fn().mockResolvedValue({ id: 'appt-A' }) },
      vehicleOwnership: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    handler = new CreateWorkOrderHandler(
      repository as never,
      eventEmitter as unknown as EventEmitter2,
      prisma as unknown as PrismaService,
    );
  });

  it('crea la orden cuando sucursal y turno pertenecen al taller y vehículo', async () => {
    const result = await run(makeDto({ appointmentId: 'appt-A' }));

    expect(result).toEqual(expect.objectContaining({ id: 'wo-1' }));
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'appt-A',
        workshopId,
        vehicleId: 'vehicle-1',
      },
      select: { id: true },
    });
    expect(repository.createWorkOrder).toHaveBeenCalled();
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'work-order.created',
      expect.anything(),
    );
  });

  it('404 y sin escritura si la sucursal es de otro taller', async () => {
    prisma.workshopBranch.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ branchId: 'branch-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createWorkOrder).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el turno es de otro taller', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ appointmentId: 'appt-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createWorkOrder).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el turno es del taller pero de otro vehículo', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);

    await expect(
      run(makeDto({ appointmentId: 'appt-A', vehicleId: 'vehicle-2' })),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'appt-A',
        workshopId,
        vehicleId: 'vehicle-2',
      },
      select: { id: true },
    });
    expect(repository.createWorkOrder).not.toHaveBeenCalled();
  });

  // ── P0-06 / F-07: semántica de customerId ──────────────────

  it('usa el titular activo del vehículo como customerId', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue({ userId: 'owner-1' });

    await run();

    expect(repository.createWorkOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'owner-1' }),
    );
  });

  it('sin titular usa el usuario del contexto como fallback documentado', async () => {
    await run();

    expect(repository.createWorkOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
  });

  it('ignora un customerId arbitrario enviado en el body', async () => {
    const dto = { ...makeDto(), customerId: 'attacker' } as CreateWorkOrderDto;

    await run(dto);

    expect(repository.createWorkOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
    expect(repository.createWorkOrder).not.toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'attacker' }),
    );
  });
});
