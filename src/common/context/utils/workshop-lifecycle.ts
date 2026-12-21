import type { WorkshopStatus } from '@prisma/client';

export interface WorkshopLifecycleState {
  isActive: boolean;
  deletedAt: Date | null;
  status: WorkshopStatus;
}

/**
 * Semántica conservadora del ciclo de vida del taller (P0-03 / F-03):
 * - `deletedAt != null` → inoperable siempre (borrado lógico).
 * - `isActive = false` → inoperable para operar en su contexto.
 * - `status = pending_claim` → inoperable salvo onboarding/claim; esos flujos
 *   usan tokens públicos (wizard) y no contexto WORKSHOP.
 *
 * Decisión pendiente con PM: si se agrega un estado "suspendido" explícito.
 */
export function isWorkshopOperable(
  workshop: WorkshopLifecycleState | null | undefined,
): boolean {
  if (!workshop) return false;
  if (workshop.deletedAt) return false;
  if (!workshop.isActive) return false;
  if (workshop.status === 'pending_claim') return false;
  return true;
}
