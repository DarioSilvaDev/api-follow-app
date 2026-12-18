import { BaseCommand } from '../../../../common/commands/base.command';
import { UpdateBranchDto } from '../../dto/update-branch.dto';

export class UpdateBranchCommand extends BaseCommand {
  constructor(
    public readonly workshopId: string,
    public readonly branchId: string,
    public readonly dto: UpdateBranchDto,
  ) {
    super();
  }
}
