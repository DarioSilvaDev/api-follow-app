import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { assertWorkOrderOfWorkshop } from '../../utils/tenant-references';
import { AddWorkOrderItemCommand } from './add-work-order-item.command';

@Injectable()
export class AddWorkOrderItemHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: AddWorkOrderItemCommand) {
    // P0-04 / F-04: no se agregan items a una orden de otro taller.
    await assertWorkOrderOfWorkshop(
      this.prisma,
      command.workOrderId,
      command.workshopId,
    );
    return this.repository.addWorkOrderItem(command.workOrderId, command.dto);
  }
}
