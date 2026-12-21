import { BaseCommand } from '../../../../common/commands/base.command';

export class CancelAppointmentCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    /** Taller del contexto (P0-04): scope del turno. */
    public readonly workshopId: string,
    public readonly reason?: string,
  ) {
    super();
  }
}
