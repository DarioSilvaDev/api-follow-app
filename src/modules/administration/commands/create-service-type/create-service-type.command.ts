import { BaseCommand } from '../../../../common/commands/base.command';
import { CreateServiceTypeDto } from '../../dto/create-service-type.dto';

export class CreateServiceTypeCommand extends BaseCommand {
  constructor(public readonly dto: CreateServiceTypeDto) {
    super();
  }
}
