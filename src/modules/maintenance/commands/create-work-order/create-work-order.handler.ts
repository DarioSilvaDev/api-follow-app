import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { WorkOrderCreatedEvent } from '../../events/work-order-created.event';
import {
  assertAppointmentOfWorkshop,
  assertBranchOfWorkshop,
} from '../../utils/tenant-references';
import { resolveVehicleCustomerId } from '../../utils/vehicle-customer';
import { CreateWorkOrderCommand } from './create-work-order.command';

@Injectable()
export class CreateWorkOrderHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: CreateWorkOrderCommand) {
    const { workshopId, branchId, appointmentId, vehicleId } = command.dto;

    // P0-04 / F-04: última barrera de tenant. El taller del body debe ser el
    // del contexto; sucursal y turno (si viene) deben pertenecer a ese taller,
    // y el turno al mismo vehículo. 404 sin revelar existencia.
    if (workshopId !== command.workshopId) {
      throw new NotFoundException('Workshop', workshopId);
    }
    await assertBranchOfWorkshop(this.prisma, branchId, command.workshopId);
    if (appointmentId) {
      await assertAppointmentOfWorkshop(
        this.prisma,
        appointmentId,
        command.workshopId,
        vehicleId,
      );
    }

    // P0-06 / F-07: el cliente es el titular activo del vehículo; el usuario
    // del contexto es sólo fallback explícito (ver `vehicle-customer.ts`).
    const customerId = await resolveVehicleCustomerId(
      this.prisma,
      vehicleId,
      command.requestingUserId,
    );

    const workOrder = await this.repository.createWorkOrder({
      ...command.dto,
      customerId,
      number: command.number,
    });

    this.eventEmitter.emit(
      'work-order.created',
      new WorkOrderCreatedEvent(
        workOrder.id,
        workOrder.number,
        command.dto.vehicleId,
      ),
    );

    return workOrder;
  }
}
