import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  HttpStatus,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { CodedHttpException } from '../../../../common/exceptions/coded.exception';
import { ERROR_CODES } from '../../../../common/exceptions/error-codes';
import { VehicleTransferRequestedEvent } from '../../events/vehicle-transfer-requested.event';
import { TransferRecipientService } from '../../services/transfer-recipient.service';
import { TransferVehicleCommand } from './transfer-vehicle.command';

@Injectable()
export class TransferVehicleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly recipientService: TransferRecipientService,
  ) {}

  async execute(command: TransferVehicleCommand) {
    // Defensa en profundidad (además del @Equals(true) del DTO): mismo
    // criterio que AcceptTransferQrHandler para la transferencia por QR.
    if (!command.dto.confirmation) {
      throw new BadRequestException('Debes confirmar la transferencia');
    }

    // Canal: email (comportamiento histórico conservado) o alias (contrato PM).
    // La resolución y el 400 anti-enumeración viven en el servicio compartido
    // con el preview de confirmación (paridad de respuestas garantizada).
    const recipient = await this.recipientService.resolve(command.dto.recipient);
    this.recipientService.assertNotSelf(recipient.id, command.fromUserId);
    const toUserId = recipient.id;
    const { type } = command.dto.recipient;

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: command.vehicleId },
      include: {
        ownerships: { where: { endsAt: null }, take: 1, orderBy: { startsAt: 'desc' } },
      },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle', command.vehicleId);
    }

    const currentOwnership = vehicle.ownerships[0];
    if (!currentOwnership || currentOwnership.userId !== command.fromUserId) {
      throw new ForbiddenException('You do not own this vehicle');
    }

    // D-092: an expired pending transfer must NOT block creating a new one.
    // Only a pending that is still alive (expiresAt null or in the future)
    // counts as an active blocker.
    const existingPending = await this.prisma.vehicleTransfer.findFirst({
      where: {
        vehicleId: command.vehicleId,
        status: 'pending',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (existingPending) {
      throw this.pendingTransfer();
    }

    const transfer = await this.prisma.vehicleTransfer.create({
      data: {
        vehicleId: command.vehicleId,
        fromUserId: command.fromUserId,
        toUserId,
        status: 'pending',
        requestedAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        notes: command.dto.notes,
      },
    });

    await this.prisma.vehicleTransferEvent.create({
      data: {
        transferId: transfer.id,
        type: 'requested',
        performedByUserId: command.fromUserId,
        // Canal de resolución del destinatario (trazabilidad). Nunca el
        // valor (email/alias) — sin PII en el evento.
        metadata: { recipientLookup: type },
      },
    });

    this.eventEmitter.emit(
      'vehicle.transfer.requested',
      new VehicleTransferRequestedEvent(
        transfer.id,
        command.vehicleId,
        command.fromUserId,
        toUserId,
      ),
    );

    return transfer;
  }

  /** D-092: ya hay una solicitud pendiente vigente para el vehículo. */
  private pendingTransfer(): CodedHttpException {
    return new CodedHttpException(
      HttpStatus.BAD_REQUEST,
      'There is already a pending transfer for this vehicle',
      ERROR_CODES.VALIDATION_ERROR,
      { code: 'TRANSFER_PENDING' },
    );
  }
}
