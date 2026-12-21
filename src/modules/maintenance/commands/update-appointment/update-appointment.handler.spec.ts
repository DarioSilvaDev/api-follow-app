import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';
import { UpdateAppointmentCommand } from './update-appointment.command';
import { UpdateAppointmentHandler } from './update-appointment.handler';

/**
 * P0-04 / F-04: el turno a modificar y toda referencia del body
 * (`workshopId`, `branchId`) deben pertenecer al taller del contexto.
 * Cross-tenant → 404 y sin escritura.
 */
describe('UpdateAppointmentHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: UpdateAppointmentHandler;
  let repository: { updateAppointment: jest.Mock };
  let prisma: {
    appointment: { findFirst: jest.Mock };
    workshopBranch: { findFirst: jest.Mock };
  };

  const run = (dto: UpdateAppointmentDto = {}) =>
    handler.execute(new UpdateAppointmentCommand('appt-A', dto, workshopId));

  beforeEach(() => {
    repository = {
      updateAppointment: jest.fn().mockResolvedValue({ id: 'appt-A' }),
    };
    prisma = {
      appointment: { findFirst: jest.fn().mockResolvedValue({ id: 'appt-A' }) },
      workshopBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-A' }),
      },
    };
    handler = new UpdateAppointmentHandler(
      repository as never,
      prisma as unknown as PrismaService,
    );
  });

  it('actualiza el turno propio (sin referencias en el body)', async () => {
    const result = await run({ reason: 'Nuevo motivo' });

    expect(result).toEqual(expect.objectContaining({ id: 'appt-A' }));
    expect(repository.updateAppointment).toHaveBeenCalledWith('appt-A', {
      reason: 'Nuevo motivo',
    });
  });

  it('404 y sin escritura si el turno es de otro taller', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);

    await expect(run({ reason: 'x' })).rejects.toThrow(NotFoundException);
    expect(repository.updateAppointment).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si la nueva sucursal es de otro taller', async () => {
    prisma.workshopBranch.findFirst.mockResolvedValue(null);

    await expect(run({ branchId: 'branch-B' })).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.updateAppointment).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el body intenta mover el turno a otro taller', async () => {
    await expect(run({ workshopId: 'workshop-B' })).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.updateAppointment).not.toHaveBeenCalled();
  });
});
