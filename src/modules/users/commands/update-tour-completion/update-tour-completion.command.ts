import { BaseCommand } from '../../../../common/commands/base.command';

/**
 * PATCH /users/me/tour-complete — el usuario autenticado marca un tour
 * específico como visto. El `tourId` identifica qué flag actualizar.
 */
export class UpdateTourCompletionCommand extends BaseCommand {
  constructor(
    public readonly userId: string,
    public readonly tourId: string,
  ) {
    super();
  }
}
