import { BaseCommand } from '../../../../common/commands/base.command';
import { AddWorkOrderItemDto } from '../../dto/add-work-order-item.dto';

export class AddWorkOrderItemCommand extends BaseCommand {
  constructor(
    public readonly workOrderId: string,
    /** Taller del contexto (P0-04): scope de la orden de trabajo. */
    public readonly workshopId: string,
    public readonly dto: AddWorkOrderItemDto,
  ) {
    super();
  }
}
