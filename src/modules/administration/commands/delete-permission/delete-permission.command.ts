import { BaseCommand } from '../../../../common/commands/base.command';

export class DeletePermissionCommand extends BaseCommand {
  constructor(public readonly permissionId: string) {
    super();
  }
}
