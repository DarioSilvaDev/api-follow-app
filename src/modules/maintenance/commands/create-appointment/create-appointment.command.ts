import { BaseCommand } from '../../../../common/commands/base.command';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';

export class CreateAppointmentCommand extends BaseCommand {
  constructor(
    public readonly dto: CreateAppointmentDto,
    /**
     * Usuario del contexto (staff del taller que ejecuta la operación).
     * NO es el cliente: el handler resuelve el `customerId` persistido como
     * titular activo del vehículo (P0-06) y usa este id sólo como fallback
     * explícito cuando el vehículo no tiene titular usuario.
     */
    public readonly requestingUserId: string,
    /** Taller del contexto (P0-04): scope de los ids anidados. */
    public readonly workshopId: string,
  ) {
    super();
  }
}
