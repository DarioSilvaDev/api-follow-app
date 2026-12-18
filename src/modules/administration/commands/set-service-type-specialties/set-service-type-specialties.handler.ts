import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CatalogCache } from '../../../../common/cache/catalog-cache';
import { SetServiceTypeSpecialtiesCommand } from './set-service-type-specialties.command';

@Injectable()
export class SetServiceTypeSpecialtiesHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(command: SetServiceTypeSpecialtiesCommand) {
    const serviceType = await this.prisma.serviceType.findUnique({
      where: { id: command.id },
    });
    if (!serviceType) {
      throw new NotFoundException('Service type not found');
    }

    const specialtyIds = [...new Set(command.dto.specialtyIds)];
    if (specialtyIds.length > 0) {
      const found = await this.prisma.specialty.findMany({
        where: { id: { in: specialtyIds } },
        select: { id: true },
      });
      const foundIds = new Set(found.map((specialty) => specialty.id));
      const missing = specialtyIds.filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        throw new NotFoundException(
          `Specialties not found: ${missing.join(', ')}`,
        );
      }
    }

    // Reemplazo atómico del set M:N en una sola operación.
    const updated = await this.prisma.serviceType.update({
      where: { id: command.id },
      data: {
        specialties: {
          deleteMany: {},
          create: specialtyIds.map((specialtyId) => ({ specialtyId })),
        },
      },
      include: {
        specialties: { include: { specialty: true } },
        _count: { select: { links: true } },
      },
    });
    this.invalidateCatalogCaches();
    return updated;
  }

  private invalidateCatalogCaches(): void {
    this.catalog.invalidate('catalog:service-types:');
    this.catalog.invalidate('catalog:specialties:');
  }
}
