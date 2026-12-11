import { BadRequestException, Injectable } from '@nestjs/common';
import { EmailMessageStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../common/database/prisma.service';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../../common/constants';

export interface ListEmailMessagesQuery {
  page?: number;
  limit?: number;
  status?: string;
  template?: string;
  providerMessageId?: string;
  /** ISO date/timestamp. Si es una fecha (YYYY-MM-DD) se incluye el día completo. */
  from?: string;
  to?: string;
}

const ALL_STATUSES = Object.values(EmailMessageStatus);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Consulta admin de envíos (TL-8). Solo lectura y paginada; los filtros son
 * exactos salvo el rango de fechas. No expone nada que no esté en EmailMessage.
 */
@Injectable()
export class ListEmailMessagesHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: ListEmailMessagesQuery) {
    const page = positiveInt(query.page, 1, 'page');
    const limit = Math.min(
      positiveInt(query.limit, DEFAULT_PAGE_SIZE, 'limit'),
      MAX_PAGE_SIZE,
    );

    const where: Prisma.EmailMessageWhereInput = {};

    if (query.status !== undefined) {
      if (!ALL_STATUSES.includes(query.status as EmailMessageStatus)) {
        throw new BadRequestException(
          `El filtro status debe ser uno de: ${ALL_STATUSES.join(', ')}`,
        );
      }
      where.status = query.status as EmailMessageStatus;
    }
    if (query.template) {
      where.template = query.template;
    }
    if (query.providerMessageId) {
      where.providerMessageId = query.providerMessageId;
    }

    const createdAt: Prisma.DateTimeFilter = {};
    if (query.from) {
      createdAt.gte = parseDate(query.from, 'from');
    }
    if (query.to) {
      const to = parseDate(query.to, 'to');
      createdAt.lte = DATE_ONLY.test(query.to)
        ? new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1)
        : to;
    }
    if (Object.keys(createdAt).length > 0) {
      where.createdAt = createdAt;
    }

    const [data, total] = await Promise.all([
      this.prisma.emailMessage.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.emailMessage.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}

function positiveInt(
  value: number | undefined,
  fallback: number,
  field: string,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new BadRequestException(
      `El parámetro ${field} debe ser un entero positivo`,
    );
  }
  return value;
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(
      `El filtro ${field} debe ser una fecha válida (ISO)`,
    );
  }
  return date;
}
