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

/**
 * Módulos que nunca se asignan a un rol de TALLER: los de plataforma (`admin`)
 * más los propios de concesionaria (`dealership`). Un rol de taller no opera
 * en el contexto DEALERSHIP, así que ofrecer esos permisos solo confunde y
 * amplía la superficie del rol sin efecto legítimo.
 *
 * No aplica a roles de concesionaria: `assertTenantAssignablePermissions`
 * (solo `admin`) sigue siendo la regla compartida para ellos.
 */
export const WORKSHOP_NON_ASSIGNABLE_PERMISSION_MODULES = [
  ...PLATFORM_ONLY_PERMISSION_MODULES,
  'dealership',
] as const;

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

/**
 * Rechaza permisos que no aplican a un rol de TALLER: plataforma (`admin`) y
 * concesionaria (`dealership`). Usar SOLO en escritura de roles de taller; los
 * roles de concesionaria mantienen `assertTenantAssignablePermissions`.
 */
export function assertWorkshopAssignablePermissions(
  permissions: PermissionIdentity[],
): void {
  const forbidden = permissions.filter((permission) =>
    (WORKSHOP_NON_ASSIGNABLE_PERMISSION_MODULES as readonly string[]).includes(
      permission.module,
    ),
  );

  if (forbidden.length > 0) {
    throw new BadRequestException(
      `Permissions cannot be assigned to workshop roles: ${forbidden
        .map((permission) => permission.code)
        .join(', ')}`,
    );
  }
}
