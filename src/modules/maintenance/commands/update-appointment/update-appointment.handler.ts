import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import {
  assertAppointmentOfWorkshop,
  assertBranchOfWorkshop,
} from '../../utils/tenant-references';
import { UpdateAppointmentCommand } from './update-appointment.command';

@Injectable()
export class UpdateAppointmentHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: UpdateAppointmentCommand) {
    // P0-04 / F-04: el turno debe pertenecer al taller del contexto y toda
    // referencia del body (taller/sucursal) al mismo tenant. 404 sin revelar
    // existencia.
    await assertAppointmentOfWorkshop(
      this.prisma,
      command.id,
      command.workshopId,
    );

    if (
      command.dto.workshopId &&
      command.dto.workshopId !== command.workshopId
    ) {
      throw new NotFoundException('Workshop', command.dto.workshopId);
    }
    if (command.dto.branchId) {
      await assertBranchOfWorkshop(
        this.prisma,
        command.dto.branchId,
        command.workshopId,
      );
    }

    return this.repository.updateAppointment(command.id, command.dto);
  }
}
