import { BaseCommand } from '../../../../common/commands/base.command';
import { CreateServiceRecordDto } from '../../dto/create-service-record.dto';

export class CreateServiceRecordCommand extends BaseCommand {
  constructor(
    public readonly dto: CreateServiceRecordDto,
    /** Taller del contexto (P0-04): scope de los ids anidados. */
    public readonly workshopId: string,
  ) {
    super();
  }
}
