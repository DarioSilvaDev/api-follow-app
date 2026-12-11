import { SetMetadata } from '@nestjs/common';
import { ContextType } from '../context/interfaces/current-context.interface';

export const CONDITIONAL_PERMISSIONS_KEY = 'conditional_permissions';

export interface ConditionalPermissionsMetadata {
  contextType: ContextType;
  permissions: string[];
}

/**
 * @ConditionalPermissions(contextType, ...permissions)
 *
 * Exige los permisos listados SOLO cuando el contexto activo es `contextType`.
 * En los demás contextos (PERSONAL, DEALERSHIP, PLATFORM) la ruta queda intacta
 * y la autorización sigue siendo responsabilidad del handler (ownership,
 * acceso compartido, titularidad de concesionaria, etc.).
 *
 * No reemplaza a `WorkshopOnlyGuard` en rutas WORKSHOP-only.
 *
 * @see DOCS-IMPLEMENTATION-PLAN-AUTORIZACION-V1.md §6 — Fase B1
 */
export const ConditionalPermissions = (
  contextType: ContextType,
  ...permissions: string[]
) =>
  SetMetadata(CONDITIONAL_PERMISSIONS_KEY, {
    contextType,
    permissions,
  } as ConditionalPermissionsMetadata);
