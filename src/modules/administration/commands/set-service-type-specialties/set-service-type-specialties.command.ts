import { BaseCommand } from '../../../../common/commands/base.command';
import { SetServiceTypeSpecialtiesDto } from '../../dto/set-service-type-specialties.dto';

export class SetServiceTypeSpecialtiesCommand extends BaseCommand {
  constructor(
    public readonly id: string,
    public readonly dto: SetServiceTypeSpecialtiesDto,
  ) {
    super();
  }
}
