import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  EmailMessageRecord,
  EmailMessageRepository,
} from './email-message.repository';

/**
 * Implementación Prisma del registro de envíos (TL-9). `PrismaModule` es
 * global, así que `MailModule` no necesita importarlo.
 */
@Injectable()
export class PrismaEmailMessageRepository implements EmailMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async persist(record: EmailMessageRecord): Promise<void> {
    if (!record.providerMessageId) {
      await this.prisma.emailMessage.create({ data: record });
      return;
    }

    // `providerMessageId` es único: un segundo reporte del mismo envío no
    // duplica la fila ni pisa el estado que el webhook ya pudo haber avanzado
    // (rank monotónico, TL-4).
    await this.prisma.emailMessage.upsert({
      where: { providerMessageId: record.providerMessageId },
      create: record,
      update: {},
    });
  }
}
