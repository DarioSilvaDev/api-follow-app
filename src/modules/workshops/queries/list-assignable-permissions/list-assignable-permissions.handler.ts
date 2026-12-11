import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PLATFORM_ONLY_PERMISSION_MODULES } from '../../../../common/authorization/tenant-role-permissions';

/**
 * Catálogo de permisos que un rol de taller puede recibir.
 *
 * El catálogo completo (`GET /admin/permissions`) es de plataforma. Para que el
 * owner pueda configurar sus roles desde "Mi taller" se expone esta lectura
 * acotada: excluye los módulos de plataforma (`admin`) que
 * `assertTenantAssignablePermissions` rechaza al escribir roles de tenant.
 */
@Injectable()
export class ListAssignablePermissionsHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute() {
    return this.prisma.permission.findMany({
      where: { module: { notIn: [...PLATFORM_ONLY_PERMISSION_MODULES] } },
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }
}
