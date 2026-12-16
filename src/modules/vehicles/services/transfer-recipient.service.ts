import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/database/prisma.service';
import { CodedHttpException } from '../../../common/exceptions/coded.exception';
import { ERROR_CODES } from '../../../common/exceptions/error-codes';
import {
  TRANSFER_RECIPIENT_TYPE_ALIAS,
  TransferRecipientDto,
} from '../dto/transfer-vehicle.dto';

/**
 * Resolución del destinatario de una transferencia (email o alias),
 * compartida entre el alta (`POST /vehicles/:id/transfer`) y el preview de
 * confirmación (`POST /vehicles/:id/transfer/preview`).
 *
 * Centraliza el 400 genérico anti-enumeración (Security Review #12): ambos
 * endpoints responden idéntico cuando la cuenta no existe, para no revelar si
 * un email/alias está registrado.
 */
@Injectable()
export class TransferRecipientService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resuelve `recipient` al usuario destinatario.
   *
   * - alias: SIEMPRE se normaliza (trim + lowercase); la unicidad
   *   case-insensitive ya está garantizada por el índice funcional LOWER(alias),
   *   por lo que el where usa el valor normalizado tal cual (sin LOWER extra).
   * - email: se busca tal cual (comportamiento histórico conservado).
   */
  async resolve(recipient: TransferRecipientDto) {
    const { type, value } = recipient;

    const user =
      type === TRANSFER_RECIPIENT_TYPE_ALIAS
        ? await this.prisma.user.findUnique({
            where: { alias: value.trim().toLowerCase() },
          })
        : await this.prisma.user.findUnique({
            where: { email: value },
          });

    if (!user) {
      throw this.recipientNotFound();
    }
    return user;
  }

  /** Auto-transferencia (mismo criterio en alta y preview). */
  assertNotSelf(toUserId: string, fromUserId: string): void {
    if (toUserId === fromUserId) {
      throw this.selfTransfer();
    }
  }

  /**
   * Mensaje genérico para no revelar si el canal (email o alias) existe
   * (anti-enumeración). Paridad verificada por test: alias inexistente
   * responde idéntico a email inexistente.
   */
  recipientNotFound(): CodedHttpException {
    return new CodedHttpException(
      HttpStatus.BAD_REQUEST,
      'Unable to transfer the vehicle to the specified recipient',
      ERROR_CODES.VALIDATION_ERROR,
      { code: 'TRANSFER_RECIPIENT_NOT_FOUND' },
    );
  }

  selfTransfer(): CodedHttpException {
    return new CodedHttpException(
      HttpStatus.BAD_REQUEST,
      'Cannot transfer vehicle to yourself',
      ERROR_CODES.VALIDATION_ERROR,
      { code: 'TRANSFER_SELF' },
    );
  }
}
