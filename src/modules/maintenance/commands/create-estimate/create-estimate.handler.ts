import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { MAINTENANCE_REPOSITORY } from '../../tokens';
import type { MaintenanceRepository } from '../../repositories/maintenance.repository';
import {
  assertBranchOfWorkshop,
  assertWorkOrderOfWorkshop,
} from '../../utils/tenant-references';
import { resolveVehicleCustomerId } from '../../utils/vehicle-customer';
import { CreateEstimateCommand } from './create-estimate.command';

@Injectable()
export class CreateEstimateHandler {
  constructor(
    @Inject(MAINTENANCE_REPOSITORY)
    private readonly repository: MaintenanceRepository,
    private readonly prisma: PrismaService,
  ) {}

  async execute(command: CreateEstimateCommand) {
    const { workshopId, branchId, workOrderId, vehicleId } = command.dto;

    // P0-04 / F-04: última barrera de tenant. Taller del body = contexto;
    // sucursal del taller; work order (si viene) del taller y del vehículo.
    if (workshopId !== command.workshopId) {
      throw new NotFoundException('Workshop', workshopId);
    }
    await assertBranchOfWorkshop(this.prisma, branchId, command.workshopId);
    if (workOrderId) {
      await assertWorkOrderOfWorkshop(
        this.prisma,
        workOrderId,
        command.workshopId,
        vehicleId,
      );
    }

    const subtotal = command.dto.items.reduce(
      (sum, i) => sum + i.quantity * i.unitPrice,
      0,
    );
    const taxAmount = command.dto.taxRate
      ? subtotal * (command.dto.taxRate / 100)
      : 0;
    const total = subtotal + taxAmount;

    // P0-06 / F-07: el cliente es el titular activo del vehículo; el usuario
    // del contexto es sólo fallback explícito (ver `vehicle-customer.ts`).
    const customerId = await resolveVehicleCustomerId(
      this.prisma,
      vehicleId,
      command.requestingUserId,
    );

    return this.repository.createEstimate({
      ...command.dto,
      customerId,
      number: command.number,
      validUntil: command.dto.validUntil
        ? new Date(command.dto.validUntil)
        : undefined,
      subtotal,
      taxAmount: command.dto.taxRate ? taxAmount : undefined,
      total,
    });
  }
}
