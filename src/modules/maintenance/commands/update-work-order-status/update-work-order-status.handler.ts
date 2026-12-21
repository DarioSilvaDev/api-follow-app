import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { assertWorkOrderOfWorkshop } from '../../utils/tenant-references';
import { UpdateWorkOrderStatusCommand } from './update-work-order-status.command';

@Injectable()
export class UpdateWorkOrderStatusHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: UpdateWorkOrderStatusCommand) {
    // P0-04 / F-04: una orden de otro taller es 404 y no se actualiza.
    await assertWorkOrderOfWorkshop(
      this.prisma,
      command.id,
      command.workshopId,
    );
    return this.repository.updateWorkOrderStatus(
      command.id,
      command.status,
      command.mileageOut,
    );
  }
}
