import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/database/prisma.service';
import { CatalogCache } from '../../../common/cache/catalog-cache';
import { ModelResponseDto } from '../dto/model-response.dto';

@Injectable()
export class ListModelsHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(
    brandId?: string,
    includeInactive = false,
  ): Promise<ModelResponseDto[]> {
    const key = `catalog:vehicle:models:${brandId ?? '*'}:${
      includeInactive ? 'all' : 'active'
    }`;

    return this.catalog.getOrSet(key, async () => {
      const where: Record<string, unknown> = {};
      if (!includeInactive) where.isActive = true;
      if (brandId) where.brandId = brandId;

      const models = await this.prisma.vehicleModel.findMany({
        where,
        orderBy: { name: 'asc' },
      });
      return models.map((m) => ModelResponseDto.from(m));
    });
  }
}
