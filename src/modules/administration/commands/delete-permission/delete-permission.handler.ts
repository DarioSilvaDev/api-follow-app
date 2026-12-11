import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { DeletePermissionCommand } from './delete-permission.command';

/**
 * Baja de un permiso del catálogo.
 *
 * Protección: no se permite borrar un permiso que esté asignado a cualquier
 * rol/plan/recurso. En particular, el seed vincula todos los permisos del
 * catálogo al rol `super_admin`, por lo que los permisos "de sistema" quedan
 * protegidos aunque no estén asignados a ningún rol de tenant. Solo los
 * permisos creados por API y aún no asignados son borrables.
 */
@Injectable()
export class DeletePermissionHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: DeletePermissionCommand) {
    const permission = await this.prisma.permission.findUnique({
      where: { id: command.permissionId },
      include: {
        _count: {
          select: {
            systemRolePermissions: true,
            workshopRolePermissions: true,
            dealershipRolePermissions: true,
            planPermissions: true,
            vehicleAccessPermissions: true,
            vehicleSharePermissions: true,
          },
        },
      },
    });

    if (!permission) {
      throw new NotFoundException('Permission', command.permissionId);
    }

    const usage: Array<[string, number]> = [
      ['system roles', permission._count.systemRolePermissions],
      ['workshop roles', permission._count.workshopRolePermissions],
      ['dealership roles', permission._count.dealershipRolePermissions],
      ['plans', permission._count.planPermissions],
      ['vehicle access grants', permission._count.vehicleAccessPermissions],
      ['vehicle share grants', permission._count.vehicleSharePermissions],
    ];
    const inUse = usage.filter(([, count]) => count > 0);

    if (inUse.length > 0) {
      throw new ConflictException(
        `Permission '${permission.code}' is assigned and cannot be deleted (${inUse
          .map(([resource]) => resource)
          .join(', ')})`,
      );
    }

    await this.prisma.permission.delete({
      where: { id: command.permissionId },
    });
  }
}
