import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CatalogCache } from '../../../../common/cache/catalog-cache';
import { DeleteServiceTypeCommand } from './delete-service-type.command';

@Injectable()
export class DeleteServiceTypeHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(command: DeleteServiceTypeCommand) {
    const serviceType = await this.prisma.serviceType.findUnique({
      where: { id: command.id },
      select: { id: true, _count: { select: { links: true } } },
    });
    if (!serviceType) {
      throw new NotFoundException('Service type not found');
    }
    // care_episode_service_types.service_type_id es ON DELETE SET NULL: borrar
    // un tipo en uso dejaría los ítems de los episodios huérfanos. Se prefiere
    // desactivarlo (isActive=false) para conservar la trazabilidad.
    if (serviceType._count.links > 0) {
      throw new ConflictException(
        'Service type is in use by care episodes; deactivate it instead',
      );
    }

    await this.prisma.serviceType.delete({ where: { id: command.id } });
    this.invalidateCatalogCaches();
  }

  private invalidateCatalogCaches(): void {
    this.catalog.invalidate('catalog:service-types:');
    this.catalog.invalidate('catalog:specialties:');
  }
}
