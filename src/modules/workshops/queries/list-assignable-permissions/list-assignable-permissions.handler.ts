import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { WORKSHOP_NON_ASSIGNABLE_PERMISSION_MODULES } from '../../../../common/authorization/tenant-role-permissions';

/**
 * Catálogo de permisos que un rol de taller puede recibir.
 *
 * El catálogo completo (`GET /admin/permissions`) es de plataforma. Para que el
 * owner pueda configurar sus roles desde "Mi taller" se expone esta lectura
 * acotada: excluye los módulos que `assertWorkshopAssignablePermissions`
 * rechaza al escribir roles de taller (plataforma `admin` y concesionaria
 * `dealership`).
 */
@Injectable()
export class ListAssignablePermissionsHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute() {
    return this.prisma.permission.findMany({
      where: {
        module: { notIn: [...WORKSHOP_NON_ASSIGNABLE_PERMISSION_MODULES] },
      },
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }
}
