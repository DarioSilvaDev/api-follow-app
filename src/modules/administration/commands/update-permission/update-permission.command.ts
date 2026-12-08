import { BaseCommand } from '../../../../common/commands/base.command';
import { UpdatePermissionDto } from '../../dto/update-permission.dto';

export class UpdatePermissionCommand extends BaseCommand {
  constructor(
    public readonly permissionId: string,
    public readonly dto: UpdatePermissionDto,
  ) {
    super();
  }
}
