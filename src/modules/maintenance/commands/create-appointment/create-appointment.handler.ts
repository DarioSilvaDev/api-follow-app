import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import { AppointmentCreatedEvent } from '../../events/appointment-created.event';
import { assertBranchOfWorkshop } from '../../utils/tenant-references';
import { resolveVehicleCustomerId } from '../../utils/vehicle-customer';
import { CreateAppointmentCommand } from './create-appointment.command';

@Injectable()
export class CreateAppointmentHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: CreateAppointmentCommand) {
    const { scheduledFor, workshopId, branchId, ...rest } = command.dto;

    // P0-04 / F-04: última barrera de tenant. El body no puede apuntar a otro
    // taller y la sucursal debe pertenecer al taller del contexto. 404 sin
    // revelar existencia (mismo criterio que care-episodes).
    if (workshopId !== command.workshopId) {
      throw new NotFoundException('Workshop', workshopId);
    }
    await assertBranchOfWorkshop(this.prisma, branchId, command.workshopId);

    // P0-06 / F-07: el cliente es el titular activo del vehículo; el usuario
    // del contexto es sólo fallback explícito (ver `vehicle-customer.ts`).
    const customerId = await resolveVehicleCustomerId(
      this.prisma,
      command.dto.vehicleId,
      command.requestingUserId,
    );

    const appointment = await this.repository.createAppointment({
      ...rest,
      workshopId,
      branchId,
      scheduledFor: new Date(scheduledFor),
      customerId,
    });

    this.eventEmitter.emit(
      'appointment.created',
      new AppointmentCreatedEvent(
        appointment.id,
        command.dto.vehicleId,
        customerId,
      ),
    );

    return appointment;
  }
}
