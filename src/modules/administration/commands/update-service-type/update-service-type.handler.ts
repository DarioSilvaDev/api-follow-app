import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CatalogCache } from '../../../../common/cache/catalog-cache';
import { UpdateServiceTypeCommand } from './update-service-type.command';

@Injectable()
export class UpdateServiceTypeHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(command: UpdateServiceTypeCommand) {
    const serviceType = await this.prisma.serviceType.findUnique({
      where: { id: command.id },
    });
    if (!serviceType) {
      throw new NotFoundException('Service type not found');
    }

    if (command.dto.code && command.dto.code !== serviceType.code) {
      const duplicate = await this.prisma.serviceType.findUnique({
        where: { code: command.dto.code },
      });
      if (duplicate) {
        throw new ConflictException(
          `Service type code '${command.dto.code}' already exists`,
        );
      }
    }

    const updated = await this.prisma.serviceType.update({
      where: { id: command.id },
      data: command.dto,
    });
    this.invalidateCatalogCaches();
    return updated;
  }

  private invalidateCatalogCaches(): void {
    this.catalog.invalidate('catalog:service-types:');
    this.catalog.invalidate('catalog:specialties:');
  }
}
