import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { CancelAppointmentCommand } from './cancel-appointment.command';
import { CancelAppointmentHandler } from './cancel-appointment.handler';

/** P0-04 / F-04: no se cancela un turno de otro taller (404). */
describe('CancelAppointmentHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: CancelAppointmentHandler;
  let repository: { cancelAppointment: jest.Mock };
  let prisma: { appointment: { findFirst: jest.Mock } };

  const run = () =>
    handler.execute(
      new CancelAppointmentCommand('appt-A', workshopId, 'duplicado'),
    );

  beforeEach(() => {
    repository = {
      cancelAppointment: jest.fn().mockResolvedValue({ id: 'appt-A' }),
    };
    prisma = {
      appointment: { findFirst: jest.fn().mockResolvedValue({ id: 'appt-A' }) },
    };
    handler = new CancelAppointmentHandler(
      repository as never,
      prisma as unknown as PrismaService,
    );
  });

  it('cancela el turno propio', async () => {
    const result = await run();

    expect(result).toEqual(expect.objectContaining({ id: 'appt-A' }));
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: { id: 'appt-A', workshopId },
      select: { id: true },
    });
    expect(repository.cancelAppointment).toHaveBeenCalledWith(
      'appt-A',
      'duplicado',
    );
  });

  it('404 y sin escritura si el turno es de otro taller', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(repository.cancelAppointment).not.toHaveBeenCalled();
  });
});
