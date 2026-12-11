import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/database/prisma.service';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../common/constants';

interface ListVehiclesQuery {
  page?: number;
  limit?: number;
}

@Injectable()
export class ListVehiclesHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: ListVehiclesQuery = {}) {
    // Paginación page-based: saneamos page/limit para que `?page=abc`
    // (Number('abc') = NaN) no produzca NaN ni un 500. Enteros, page >= 1 y
    // limit acotado a [1, MAX_PAGE_SIZE].
    const page =
      typeof query.page === 'number' && Number.isFinite(query.page)
        ? Math.max(1, Math.trunc(query.page))
        : 1;
    const limit =
      typeof query.limit === 'number' && Number.isFinite(query.limit)
        ? Math.min(Math.max(1, Math.trunc(query.limit)), MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;
    const skip = (page - 1) * limit;

    const [vehicles, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        skip,
        take: limit,
        include: {
          version: {
            include: {
              model: {
                include: {
                  brand: true,
                },
              },
            },
          },
          ownerships: {
            where: { endsAt: null },
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                },
              },
            },
            take: 1,
          },
          _count: {
            select: { photos: true, documents: true, mileages: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vehicle.count(),
    ]);

    return {
      data: vehicles,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
