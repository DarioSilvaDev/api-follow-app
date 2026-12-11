import { Injectable } from '@nestjs/common';
import { PermissionCache } from '../cache/permission-cache';
import { PrismaService } from '../database/prisma.service';
import { ResolvedPermissions } from '../types/auth.types';

export interface PermissionScope {
  dealershipId?: string;
  workshopId?: string;
}

/**
 * PermissionResolver — Resolución de permisos efectivos por (usuario, scope).
 *
 * Extraído de `PermissionsGuard` para que el guard condicional y las
 * proyecciones de lectura usen EXACTAMENTE la misma fuente (y la misma caché).
 * Un miembro inactivo NO aporta permisos de su rol (fail-closed).
 *
 * @see ADR-003 -- Authorization & Permission Engine
 */
@Injectable()
export class PermissionResolver {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
  ) {}

  cacheKey(userId: string, scope: PermissionScope): string {
    if (scope.dealershipId) {
      return `${userId}:dealership:${scope.dealershipId}`;
    }
    if (scope.workshopId) {
      return `${userId}:${scope.workshopId}`;
    }
    return userId;
  }

  async resolve(
    userId: string,
    scope: PermissionScope,
  ): Promise<ResolvedPermissions> {
    const cacheKey = this.cacheKey(userId, scope);
    const cached = this.permissionCache.get(cacheKey);
    if (cached) return cached;

    const systemAssignments = await this.prisma.systemRoleAssignment.findMany({
      where: { userId },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    const systemRoles = systemAssignments.map((a) => a.role.type);
    const permissions = new Set<string>();

    for (const assignment of systemAssignments) {
      for (const rp of assignment.role.permissions) {
        permissions.add(rp.permission.code);
      }
    }

    if (scope.dealershipId) {
      const member = await this.prisma.dealershipMember.findUnique({
        where: {
          dealershipId_userId: {
            dealershipId: scope.dealershipId,
            userId,
          },
        },
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      });

      if (member && member.status === 'active') {
        for (const rp of member.role.permissions) {
          permissions.add(rp.permission.code);
        }
      }
    } else if (scope.workshopId) {
      const member = await this.prisma.workshopMember.findUnique({
        where: {
          workshopId_userId: { workshopId: scope.workshopId, userId },
        },
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      });

      if (member && member.status === 'active') {
        for (const rp of member.role.permissions) {
          permissions.add(rp.permission.code);
        }
      }
    }

    const result: ResolvedPermissions = { systemRoles, permissions };
    this.permissionCache.set(cacheKey, result);
    return result;
  }
}
