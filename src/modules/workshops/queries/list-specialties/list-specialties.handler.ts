import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CatalogCache } from '../../../../common/cache/catalog-cache';

@Injectable()
export class ListWorkshopSpecialtiesHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(workshopId: string) {
    return this.catalog.getOrSet(
      `catalog:specialties:workshop:${workshopId}`,
      () =>
        this.prisma.workshopSpecialty.findMany({
          where: { workshopId },
          include: { specialty: true },
          orderBy: { specialty: { name: 'asc' } },
        }),
    );
  }
}

@Injectable()
export class ListPublicSpecialtiesHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute() {
    return this.catalog.getOrSet('catalog:specialties:public', () =>
      this.prisma.specialty.findMany({
        orderBy: { name: 'asc' },
      }),
    );
  }
}
