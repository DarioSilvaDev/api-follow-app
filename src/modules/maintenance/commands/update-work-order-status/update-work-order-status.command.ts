import { BaseCommand } from '../../../../common/commands/base.command';

export class UpdateWorkOrderStatusCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    /** Taller del contexto (P0-04): scope de la orden de trabajo. */
    public readonly workshopId: string,
    public readonly status: string,
    public readonly mileageOut?: number,
  ) {
    super();
  }
}
