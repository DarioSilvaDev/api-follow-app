import { BaseCommand } from '../../../../common/commands/base.command';
import { CreatePermissionDto } from '../../dto/create-permission.dto';

export class CreatePermissionCommand extends BaseCommand {
  constructor(public readonly dto: CreatePermissionDto) {
    super();
  }
}
