import { BaseCommand } from '../../../../common/commands/base.command';

export class DeleteServiceTypeCommand extends BaseCommand {
  constructor(public readonly id: string) {
    super();
  }
}
