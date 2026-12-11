import { BadRequestException } from '@nestjs/common';

/**
 * Módulos de permisos que son de plataforma y nunca deben asignarse a un rol
 * de tenant (taller/concesionaria).
 *
 * `PermissionsGuard` une los permisos de los system roles con los del rol del
 * contexto activo. Si un rol de taller/concesionaria incluyera un permiso
 * `admin.*`, un miembro del tenant podría satisfacer los checks de endpoints
 * admin — especialmente por el fallback legacy que interpreta `params.id`
 * como `workshopId`. Por eso la escritura de roles de tenant valida el módulo.
 */
export const PLATFORM_ONLY_PERMISSION_MODULES = ['admin'] as const;

export interface PermissionIdentity {
  module: string;
  code: string;
}

/**
 * Valida que todos los códigos solicitados existan en el catálogo.
 * Se usa antes de crear/actualizar un rol para no ignorar códigos inválidos
 * silenciosamente (comportamiento previo de los handlers de tenant).
 */
export function assertAllPermissionCodesResolved(
  requestedCodes: string[],
  found: PermissionIdentity[],
): void {
  const foundCodes = new Set(found.map((permission) => permission.code));
  const missing = requestedCodes.filter((code) => !foundCodes.has(code));

  if (missing.length > 0) {
    throw new BadRequestException(
      `Unknown permission codes: ${missing.join(', ')}`,
    );
  }
}

/**
 * Rechaza permisos de plataforma en roles de tenant.
 */
export function assertTenantAssignablePermissions(
  permissions: PermissionIdentity[],
): void {
  const forbidden = permissions.filter((permission) =>
    (PLATFORM_ONLY_PERMISSION_MODULES as readonly string[]).includes(
      permission.module,
    ),
  );

  if (forbidden.length > 0) {
    throw new BadRequestException(
      `Platform permissions cannot be assigned to tenant roles: ${forbidden
        .map((permission) => permission.code)
        .join(', ')}`,
    );
  }
}
