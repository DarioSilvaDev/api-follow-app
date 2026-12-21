import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { ServiceRecordedEvent } from '../../events/service-recorded.event';
import {
  assertMemberOfWorkshop,
  assertWorkOrderOfWorkshop,
} from '../../utils/tenant-references';
import { CreateServiceRecordCommand } from './create-service-record.command';

@Injectable()
export class CreateServiceRecordHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: CreateServiceRecordCommand) {
    const { workshopId, workOrderId, performedByMemberId, vehicleId } =
      command.dto;

    // P0-04 / F-04: última barrera de tenant. Taller del body = contexto;
    // work order del mismo taller y vehículo; ejecutor miembro del taller.
    if (workshopId !== command.workshopId) {
      throw new NotFoundException('Workshop', workshopId);
    }
    if (workOrderId) {
      await assertWorkOrderOfWorkshop(
        this.prisma,
        workOrderId,
        command.workshopId,
        vehicleId,
      );
    }
    if (performedByMemberId) {
      await assertMemberOfWorkshop(
        this.prisma,
        performedByMemberId,
        command.workshopId,
      );
    }

    const record = await this.repository.createServiceRecord({
      ...command.dto,
      serviceDate: new Date(command.dto.serviceDate),
      totalCost: command.dto.totalCost
        ? Number(command.dto.totalCost)
        : undefined,
    });

    this.eventEmitter.emit(
      'service.recorded',
      new ServiceRecordedEvent(
        record.id,
        command.dto.vehicleId,
        command.dto.mileageAtService,
      ),
    );

    return record;
  }
}
