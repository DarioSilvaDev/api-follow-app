import { BaseCommand } from '../../../../common/commands/base.command';

export class ConvertEstimateCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    public readonly userId: string,
    /** Tenant efectivo del contexto WORKSHOP; el handler lo revalida. */
    public readonly workshopId: string,
  ) {
    super();
  }
}
