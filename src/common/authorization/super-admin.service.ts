import { Injectable } from '@nestjs/common';
import { SystemRoleType } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

/**
 * P1-03 (F-13) — Único lugar que nombra el rol de plataforma `super_admin`.
 *
 * El valor real vive en el enum Prisma `SystemRoleType`; este alias existe para
 * que el resto del código no repita el string literal. Cualquier chequeo de
 * super admin (en DB o en memoria) debe pasar por este archivo.
 */
export const SUPER_ADMIN_ROLE_TYPE = SystemRoleType.super_admin;

/**
 * Chequeo en memoria para roles ya resueltos (guards, controladores,
 * proyecciones de permisos). No consulta la base.
 */
export function hasSuperAdminRole(
  systemRoles: readonly string[] | undefined | null,
): boolean {
  return !!systemRoles?.includes(SUPER_ADMIN_ROLE_TYPE);
}

/**
 * SuperAdminService — resolución del rol de plataforma `super_admin`.
 *
 * Antes cada handler replicaba su propia consulta a `systemRole` +
 * `systemRoleAssignment`. Ahora todos inyectan este servicio, de modo que la
 * definición del rol y su forma de resolverlo viven en un solo lugar.
 */
@Injectable()
export class SuperAdminService {
  constructor(private readonly prisma: PrismaService) {}

  /** True si el usuario tiene asignado el rol de plataforma `super_admin`. */
  async isSuperAdmin(userId: string): Promise<boolean> {
    const role = await this.prisma.systemRole.findUnique({
      where: { type: SUPER_ADMIN_ROLE_TYPE },
      select: { id: true },
    });
    if (!role) return false;

    const assignment = await this.prisma.systemRoleAssignment.findFirst({
      where: { userId, roleId: role.id },
      select: { id: true },
    });

    return !!assignment;
  }

  /** Cantidad de usuarios con rol `super_admin` (invariantes de último admin). */
  async countSuperAdmins(): Promise<number> {
    const role = await this.prisma.systemRole.findUnique({
      where: { type: SUPER_ADMIN_ROLE_TYPE },
      select: { id: true },
    });
    if (!role) return 0;

    return this.prisma.systemRoleAssignment.count({
      where: { roleId: role.id },
    });
  }

  /** Variante en memoria sobre roles ya resueltos. */
  hasSuperAdminRole(
    systemRoles: readonly string[] | undefined | null,
  ): boolean {
    return hasSuperAdminRole(systemRoles);
  }
}
