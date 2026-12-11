import { EstimateStatus } from '@prisma/client';

/**
 * Transiciones válidas del PATCH de estado.
 *
 * Con D-9 completo, los cambios con gates tienen endpoints propios:
 * - `draft → sent`: `POST estimates/:id/authorize` (requiere validación técnica);
 * - `sent → accepted|rejected`: `POST estimates/:id/client-decision`;
 * - `accepted → converted`: `POST estimates/:id/convert` (crea WorkOrder).
 *
 * El PATCH queda solo para el vencimiento (`sent → expired`), que no es un
 * gate de decisión.
 */
export const VALID_ESTIMATE_TRANSITIONS: Record<
  EstimateStatus,
  EstimateStatus[]
> = {
  [EstimateStatus.draft]: [],
  [EstimateStatus.sent]: [EstimateStatus.expired],
  [EstimateStatus.accepted]: [],
  [EstimateStatus.rejected]: [],
  [EstimateStatus.expired]: [],
  [EstimateStatus.converted]: [],
};

export type EstimateTransitionPermission =
  | 'estimate.validate'
  | 'estimate.authorize';

/**
 * Permiso requerido por las transiciones que quedan en el PATCH.
 * Los gates de D-9 usan @Permissions estático en sus endpoints propios.
 */
export const ESTIMATE_TRANSITION_PERMISSIONS: Record<
  string,
  EstimateTransitionPermission
> = {
  [`${EstimateStatus.sent}->${EstimateStatus.expired}`]: 'estimate.validate',
};

export function isValidEstimateTransition(
  from: EstimateStatus,
  to: EstimateStatus,
): boolean {
  return VALID_ESTIMATE_TRANSITIONS[from]?.includes(to) ?? false;
}

/** `undefined` si la transición no es válida o no está mapeada a permiso. */
export function requiredPermissionForEstimateTransition(
  from: EstimateStatus,
  to: EstimateStatus,
): EstimateTransitionPermission | undefined {
  if (!isValidEstimateTransition(from, to)) return undefined;
  return ESTIMATE_TRANSITION_PERMISSIONS[`${from}->${to}`];
}
