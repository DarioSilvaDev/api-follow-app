import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { assertAppointmentOfWorkshop } from '../../utils/tenant-references';
import { CancelAppointmentCommand } from './cancel-appointment.command';

@Injectable()
export class CancelAppointmentHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: CancelAppointmentCommand) {
    // P0-04 / F-04: un turno de otro taller es 404 y no se cancela.
    await assertAppointmentOfWorkshop(
      this.prisma,
      command.id,
      command.workshopId,
    );
    return this.repository.cancelAppointment(command.id, command.reason);
  }
}
