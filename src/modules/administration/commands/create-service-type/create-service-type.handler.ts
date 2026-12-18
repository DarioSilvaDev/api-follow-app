import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CatalogCache } from '../../../../common/cache/catalog-cache';
import { CreateServiceTypeCommand } from './create-service-type.command';

@Injectable()
export class CreateServiceTypeHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(command: CreateServiceTypeCommand) {
    const existing = await this.prisma.serviceType.findUnique({
      where: { code: command.dto.code },
    });
    if (existing) {
      throw new ConflictException(
        `Service type code '${command.dto.code}' already exists`,
      );
    }

    const serviceType = await this.prisma.serviceType.create({
      data: {
        code: command.dto.code,
        name: command.dto.name,
        description: command.dto.description ?? null,
        ...(command.dto.isActive !== undefined
          ? { isActive: command.dto.isActive }
          : {}),
      },
    });
    this.invalidateCatalogCaches();
    return serviceType;
  }

  private invalidateCatalogCaches(): void {
    this.catalog.invalidate('catalog:service-types:');
    this.catalog.invalidate('catalog:specialties:');
  }
}
