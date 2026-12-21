import { PrismaService } from '../../../common/database/prisma.service';

/**
 * P0-06 / F-07 (mínimo, sin migración): resuelve el `customerId` que se
 * persiste en Appointment, WorkOrder y Estimate.
 *
 * Contrato (decisión PM):
 * - `customerId` representa al TITULAR del vehículo al momento de crear el
 *   registro: `VehicleOwnership` activo (`endsAt = null`) con `userId` no
 *   nulo.
 * - Desempate determinístico si hubiera más de un titular activo:
 *   `startsAt` descendente y, ante empate exacto, `id` ascendente. El UUID no
 *   tiene semántica temporal; el orden sólo busca ser estable entre
 *   ejecuciones.
 * - Fallback EXPLÍCITO: si el vehículo no tiene titular usuario activo (sin
 *   ownership, o titular concesionaria con `userId = null`), se usa el usuario
 *   del contexto (staff que ejecuta la operación). Esto NO significa que el
 *   staff sea el cliente: es el único `User` válido disponible mientras
 *   `customerId` siga siendo FK a `User`.
 *
 * Limitación conocida (P1-07): al ser FK a `User`, no se puede representar a un
 * titular concesionaria ni a un cliente que no sea usuario del sistema. El
 * modelo `Customer` tenant-scoped reemplazará este contrato y migrará los
 * datos con backfill.
 */
export async function resolveVehicleCustomerId(
  prisma: PrismaService,
  vehicleId: string,
  fallbackUserId: string,
): Promise<string> {
  const titular = await prisma.vehicleOwnership.findFirst({
    where: { vehicleId, endsAt: null, userId: { not: null } },
    orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
    select: { userId: true },
  });

  return titular?.userId ?? fallbackUserId;
}
