import { BaseCommand } from '../../../../common/commands/base.command';
import { EstimateStatus } from '@prisma/client';

export class UpdateEstimateStatusCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    /** Taller del contexto (P0-04): scope del presupuesto. */
    public readonly workshopId: string,
    public readonly status: EstimateStatus,
  ) {
    super();
  }
}
