import { BaseCommand } from '../../../../common/commands/base.command';

export class RemoveMemberCommand extends BaseCommand {
  /**
   * `workshopId` viene del contexto activo (o del path en rutas legacy) y
   * enlaza el `memberId` al tenant: un memberId de otro taller es 404.
   */
  constructor(
    public readonly memberId: string,
    public readonly workshopId: string,
  ) {
    super();
  }
}
