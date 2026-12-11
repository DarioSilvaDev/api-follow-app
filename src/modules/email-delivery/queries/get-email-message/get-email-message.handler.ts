import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Detalle admin de un envío con su historial de eventos de webhook, en orden
 * cronológico del proveedor (no del de recepción).
 */
@Injectable()
export class GetEmailMessageHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(id: string) {
    // Un id no-UUID haría fallar el cast a uuid de Prisma (500): la semántica
    // correcta para un recurso inexistente es 404, sin tocar la DB.
    if (!UUID_PATTERN.test(id)) {
      throw new NotFoundException('Email message', id);
    }

    const message = await this.prisma.emailMessage.findUnique({
      where: { id },
      include: {
        webhookEvents: { orderBy: { providerCreatedAt: 'asc' } },
      },
    });

    if (!message) {
      throw new NotFoundException('Email message', id);
    }

    return message;
  }
}
