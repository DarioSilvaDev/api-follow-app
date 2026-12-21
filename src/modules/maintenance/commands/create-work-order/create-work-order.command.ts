import { BaseCommand } from '../../../../common/commands/base.command';
import { CreateWorkOrderDto } from '../../dto/create-work-order.dto';

export class CreateWorkOrderCommand extends BaseCommand {
  constructor(
    public readonly dto: CreateWorkOrderDto,
    /**
     * Usuario del contexto (staff del taller que ejecuta la operación).
     * NO es el cliente: el handler resuelve el `customerId` persistido como
     * titular activo del vehículo (P0-06) y usa este id sólo como fallback
     * explícito cuando el vehículo no tiene titular usuario.
     */
    public readonly requestingUserId: string,
    public readonly number: string,
    /** Taller del contexto (P0-04): scope de los ids anidados. */
    public readonly workshopId: string,
  ) {
    super();
  }
}
