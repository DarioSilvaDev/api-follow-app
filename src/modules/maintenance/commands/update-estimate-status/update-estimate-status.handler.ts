import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { EstimateStatus } from '@prisma/client';
import { VALID_ESTIMATE_TRANSITIONS } from '../../estimate-status.transitions';
import { UpdateEstimateStatusCommand } from './update-estimate-status.command';

@Injectable()
export class UpdateEstimateStatusHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateEstimateStatusCommand) {
    // P0-04 / F-04: el presupuesto se busca acotado al taller del contexto;
    // uno de otro taller es 404 (no se revela su existencia).
    const estimate = await this.prisma.estimate.findFirst({
      where: { id: command.id, workshopId: command.workshopId },
    });
    if (!estimate) {
      throw new NotFoundException('Estimate', command.id);
    }

    const allowed = VALID_ESTIMATE_TRANSITIONS[estimate.status];
    if (!allowed || !allowed.includes(command.status)) {
      throw new BadRequestException(
        `Cannot transition from '${estimate.status}' to '${command.status}'`,
      );
    }

    const updateData: Record<string, unknown> = { status: command.status };
    if (command.status === EstimateStatus.accepted) {
      updateData.acceptedAt = new Date();
    }
    if (command.status === EstimateStatus.rejected) {
      updateData.rejectedAt = new Date();
    }

    return this.prisma.estimate.update({
      where: { id: command.id },
      data: updateData,
    });
  }
}
