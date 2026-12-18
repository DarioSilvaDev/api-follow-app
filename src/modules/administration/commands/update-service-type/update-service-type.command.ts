import { BaseCommand } from '../../../../common/commands/base.command';
import { UpdateServiceTypeDto } from '../../dto/update-service-type.dto';

export class UpdateServiceTypeCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    public readonly dto: UpdateServiceTypeDto,
  ) {
    super();
  }
}
