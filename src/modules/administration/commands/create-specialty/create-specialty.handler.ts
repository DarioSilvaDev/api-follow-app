import { Injectable, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CreateSpecialtyCommand } from './create-specialty.command';
import { CatalogCache } from '../../../../common/cache/catalog-cache';

@Injectable()
export class CreateSpecialtyHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCache,
  ) {}

  async execute(command: CreateSpecialtyCommand) {
    const existing = await this.prisma.specialty.findUnique({
      where: { code: command.dto.code },
    });
    if (existing) {
      throw new ConflictException(
        `Specialty code '${command.dto.code}' already exists`,
      );
    }

    const specialty = await this.prisma.specialty.create({
      data: command.dto,
    });
    this.invalidateSpecialtyCaches();
    return specialty;
  }

  private invalidateSpecialtyCaches(): void {
    this.catalog.invalidate('catalog:specialties:');
    this.catalog.invalidate('catalog:service-types:');
  }
}
