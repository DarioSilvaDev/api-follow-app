import { Injectable } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';

@Injectable()
export class GetInvitationsHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(workshopId: string) {
    const workshop = await this.prisma.workshop.findUnique({
      where: { id: workshopId },
    });
    if (!workshop) throw new NotFoundException('Workshop', workshopId);

    // Fase C: proyección de lectura. `token` y los datos de `invitedBy` no
    // salen del repo (defense in depth además de `fromList` en el controller).
    return this.prisma.workshopInvitation.findMany({
      where: { workshopId },
      select: {
        id: true,
        workshopId: true,
        roleId: true,
        invitedById: true,
        email: true,
        expiresAt: true,
        status: true,
        acceptedAt: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
