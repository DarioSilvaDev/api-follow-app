import { Injectable } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../../common/constants';
import { DealershipVehicleResponseDto } from '../../dto/dealership-vehicle-response.dto';

interface GetDealershipVehiclesQuery {
  page?: number;
  limit?: number;
}

@Injectable()
export class GetDealershipVehiclesHandler {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Panel de la concesionaria (§8 spec): vehículos en exhibición = ownership
   * activo (endsAt: null) con dealershipId = concesionaria (índice
   * @@index([dealershipId, endsAt]) del schema).
   *
   * Respuesta paginada page-based con el shape de VehicleResponseDto para
   * reutilizar el contrato del frontend (ownerships activos incluidos).
   */
  async execute(dealershipId: string, query: GetDealershipVehiclesQuery = {}) {
    const dealership = await this.prisma.dealership.findUnique({
      where: { id: dealershipId },
    });
    if (!dealership) throw new NotFoundException('Dealership', dealershipId);

    // Saneo de page/limit: `?page=abc` llega como NaN y debe caer al default,
    // nunca propagarse al skip/take de Prisma.
    const page =
      typeof query.page === 'number' && Number.isFinite(query.page)
        ? Math.max(1, Math.trunc(query.page))
        : 1;
    const limit =
      typeof query.limit === 'number' && Number.isFinite(query.limit)
        ? Math.min(Math.max(1, Math.trunc(query.limit)), MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;
    const skip = (page - 1) * limit;

    const where = { ownerships: { some: { dealershipId, endsAt: null } } };

    const [vehicles, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        skip,
        take: limit,
        include: {
          version: {
            include: {
              model: {
                include: { brand: true },
              },
            },
          },
          ownerships: {
            where: { endsAt: null },
            include: {
              user: {
                select: { id: true, firstName: true, lastName: true },
              },
              dealership: { select: { id: true, name: true } },
            },
          },
          photos: { where: { isPrimary: true }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return {
      data: vehicles.map((vehicle) =>
        DealershipVehicleResponseDto.from(vehicle),
      ),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
