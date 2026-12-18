import { Injectable } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import { UpdateBranchCommand } from './update-branch.command';

@Injectable()
export class UpdateBranchHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateBranchCommand) {
    const branch = await this.prisma.workshopBranch.findUnique({
      where: { id: command.branchId },
    });

    // 404 tanto si no existe como si pertenece a otro taller: no se filtra
    // la existencia de sucursales ajenas (mismo criterio que el resto).
    if (!branch || branch.workshopId !== command.workshopId) {
      throw new NotFoundException('WorkshopBranch', command.branchId);
    }

    return this.prisma.workshopBranch.update({
      where: { id: command.branchId },
      data: command.dto,
    });
  }
}
