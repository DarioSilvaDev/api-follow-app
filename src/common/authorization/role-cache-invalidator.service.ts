import { Injectable } from '@nestjs/common';
import { PermissionCache } from '../cache/permission-cache';
import { PrismaService } from '../database/prisma.service';

/**
 * RoleCacheInvalidator — R7 / Fase C.
 *
 * Un cambio en los permisos de un rol debe revocar la caché de TODOS sus
 * miembros activos, no solo la del actor ni la de un scope concreto.
 * `invalidateUser` limpia la clave global y las scoped (`userId:*`).
 */
@Injectable()
export class RoleCacheInvalidator {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
  ) {}

  async invalidateWorkshopRole(
    roleId: string,
    workshopId: string,
  ): Promise<void> {
    const members = await this.prisma.workshopMember.findMany({
      where: { roleId, workshopId, status: 'active' },
      select: { userId: true },
    });
    for (const member of members) {
      this.permissionCache.invalidateUser(member.userId);
    }
  }
}
