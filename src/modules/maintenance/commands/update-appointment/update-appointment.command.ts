import { BaseCommand } from '../../../../common/commands/base.command';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';

export class UpdateAppointmentCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    public readonly dto: UpdateAppointmentDto,
    /** Taller del contexto (P0-04): scope de los ids anidados. */
    public readonly workshopId: string,
  ) {
    super();
  }
}
