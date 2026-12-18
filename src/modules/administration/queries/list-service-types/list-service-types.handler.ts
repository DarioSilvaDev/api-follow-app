import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';

@Injectable()
export class ListAdminServiceTypesHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute() {
    return this.prisma.serviceType.findMany({
      include: {
        specialties: { include: { specialty: true } },
        _count: { select: { links: true } },
      },
      orderBy: { name: 'asc' },
    });
  }
}
