import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { resolveVehicleDisplayName } from '../../../../common/vehicles/vehicle-display-name';
import { PreviewTransferRecipientDto } from '../../dto/preview-transfer-recipient.dto';
import { TransferRecipientService } from '../../services/transfer-recipient.service';

/**
 * PreviewTransferRecipientHandler — datos para el paso de resumen del diálogo
 * de transferencia ANTES de crear la solicitud.
 *
 * No crea nada ni emite eventos: solo valida titularidad y resuelve el
 * destinatario para que la UI muestre nombre/apellido y evite transferir a la
 * cuenta equivocada por un email/alias mal tipeado.
 *
 * Seguridad:
 * - Mismo chequeo de titularidad activa que el alta (sin bypass de acceso
 *   compartido ni de super_admin: el POST tampoco lo permite).
 * - Mismo 400 genérico anti-enumeración que el alta cuando la cuenta no
 *   existe (delegado a TransferRecipientService, SR#12).
 * - Nunca devuelve el email del destinatario; el alias es parte del contrato
 *   simétrico D-078.
 */
@Injectable()
export class PreviewTransferRecipientHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recipientService: TransferRecipientService,
  ) {}

  async execute(
    vehicleId: string,
    userId: string,
    dto: PreviewTransferRecipientDto,
  ) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: {
        ownerships: {
          where: { endsAt: null },
          take: 1,
          orderBy: { startsAt: 'desc' },
        },
        version: { include: { model: { include: { brand: true } } } },
      },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle', vehicleId);
    }

    const currentOwnership = vehicle.ownerships[0];
    if (!currentOwnership || currentOwnership.userId !== userId) {
      throw new ForbiddenException('You do not own this vehicle');
    }

    const recipient = await this.recipientService.resolve(dto.recipient);
    this.recipientService.assertNotSelf(recipient.id, userId);

    return {
      recipient: {
        id: recipient.id,
        firstName: recipient.firstName,
        lastName: recipient.lastName,
        alias: recipient.alias,
      },
      vehicle: {
        id: vehicle.id,
        name: resolveVehicleDisplayName(vehicle),
        licensePlate: vehicle.licensePlate,
        manufactureYear: vehicle.manufactureYear ?? null,
        modelYear: vehicle.modelYear ?? null,
        color: vehicle.color ?? null,
      },
    };
  }
}
