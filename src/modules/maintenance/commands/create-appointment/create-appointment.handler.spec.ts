import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { CreateAppointmentCommand } from './create-appointment.command';
import { CreateAppointmentHandler } from './create-appointment.handler';

/**
 * P0-04 / F-04: `branchId` del body debe pertenecer al taller del contexto.
 * Un id de otro tenant → 404 y sin escritura.
 */
describe('CreateAppointmentHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';
  const customerId = 'user-1';

  let handler: CreateAppointmentHandler;
  let repository: { createAppointment: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let prisma: {
    workshopBranch: { findFirst: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
  };

  const makeDto = (
    overrides: Partial<CreateAppointmentDto> = {},
  ): CreateAppointmentDto => ({
    vehicleId: 'vehicle-1',
    workshopId,
    branchId: 'branch-A',
    scheduledFor: '2026-12-21T10:00:00.000Z',
    reason: 'Service',
    ...overrides,
  });

  const run = (dto: CreateAppointmentDto = makeDto()) =>
    handler.execute(new CreateAppointmentCommand(dto, customerId, workshopId));

  beforeEach(() => {
    repository = {
      createAppointment: jest
        .fn()
        .mockResolvedValue({ id: 'appt-1', vehicleId: 'vehicle-1' }),
    };
    eventEmitter = { emit: jest.fn() };
    prisma = {
      workshopBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-A' }),
      },
      vehicleOwnership: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    handler = new CreateAppointmentHandler(
      repository as never,
      eventEmitter as unknown as EventEmitter2,
      prisma as unknown as PrismaService,
    );
  });

  it('crea el turno cuando la sucursal pertenece al taller', async () => {
    const result = await run();

    expect(result).toEqual(expect.objectContaining({ id: 'appt-1' }));
    expect(repository.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId,
        branchId: 'branch-A',
        customerId,
      }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'appointment.created',
      expect.anything(),
    );
  });

  it('404 y sin escritura si la sucursal es de otro taller', async () => {
    prisma.workshopBranch.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ branchId: 'branch-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createAppointment).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el body apunta a otro taller', async () => {
    await expect(run(makeDto({ workshopId: 'workshop-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createAppointment).not.toHaveBeenCalled();
  });

  // ── P0-06 / F-07: semántica de customerId ──────────────────

  it('usa el titular activo del vehículo como customerId (y en el evento)', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue({ userId: 'owner-1' });

    await run();

    expect(repository.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'owner-1' }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'appointment.created',
      expect.objectContaining({ customerId: 'owner-1' }),
    );
  });

  it('sin titular usa el usuario del contexto como fallback documentado', async () => {
    await run();

    expect(repository.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
  });

  it('ignora un customerId arbitrario enviado en el body', async () => {
    const dto = { ...makeDto(), customerId: 'attacker' } as CreateAppointmentDto;

    await run(dto);

    expect(repository.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
    expect(repository.createAppointment).not.toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'attacker' }),
    );
  });
});
