import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import {
  buildPageMeta,
  PaginationInput,
  sanitizePagination,
} from '../pagination.util';

@Injectable()
export class GetOutgoingTransfersHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(userId: string, pagination: PaginationInput = {}) {
    const { page, limit, skip } = sanitizePagination(pagination);
    const where = { fromUserId: userId };

    const [data, total] = await Promise.all([
      this.prisma.vehicleTransfer.findMany({
        where,
        skip,
        take: limit,
        include: {
          vehicle: {
            select: {
              id: true,
              licensePlate: true,
              manufactureYear: true,
              modelYear: true,
              color: true,
            },
          },
          fromUser: {
            select: { id: true, firstName: true, lastName: true, alias: true },
          },
          toUser: {
            select: { id: true, firstName: true, lastName: true, alias: true },
          },
        },
        // Tiebreak por id: con offset pagination un orden no único puede
        // duplicar/omitir filas entre páginas.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.vehicleTransfer.count({ where }),
    ]);

    // D-078: symmetric contract `{ id, firstName, lastName, alias }`.
    // `alias` viene del modelo (Fase 2); null si el usuario no tiene alias.
    return { data, meta: buildPageMeta(total, page, limit) };
  }
}
