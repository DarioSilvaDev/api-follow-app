import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/database/prisma.service';
import { CatalogCache } from '../../../common/cache/catalog-cache';
import { BrandResponseDto } from '../dto/brand-response.dto';

@Injectable()
export class ListBrandsHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(includeInactive = false): Promise<BrandResponseDto[]> {
    const key = `catalog:vehicle:brands:${includeInactive ? 'all' : 'active'}`;

    return this.catalog.getOrSet(key, async () => {
      const where = includeInactive ? {} : { isActive: true };
      const brands = await this.prisma.vehicleBrand.findMany({
        where,
        orderBy: { name: 'asc' },
      });
      return brands.map((b) => BrandResponseDto.from(b));
    });
  }
}
