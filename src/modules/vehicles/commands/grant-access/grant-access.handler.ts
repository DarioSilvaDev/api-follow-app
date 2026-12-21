import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { GrantAccessCommand } from './grant-access.command';

@Injectable()
export class GrantAccessHandler {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: GrantAccessCommand) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: command.vehicleId },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle', command.vehicleId);
    }

    // P0-05 (F-06): se validan los permisos ANTES de escribir el acceso.
    // Solo se otorgan permisos existentes del catálogo `module = 'vehicle'`:
    // un id inexistente → 404; uno de otro módulo (workshop/dealership/admin)
    // → 400. Evita filas de permiso que luego el enforcement interpretaría mal.
    const permissionIds = command.dto.permissionIds?.length
      ? [...new Set(command.dto.permissionIds)]
      : [];
    if (permissionIds.length > 0) {
      const permissions = await this.prisma.permission.findMany({
        where: { id: { in: permissionIds } },
        select: { id: true, module: true },
      });

      const foundIds = new Set(permissions.map((p) => p.id));
      const missingIds = permissionIds.filter((id) => !foundIds.has(id));
      if (missingIds.length > 0) {
        throw new NotFoundException(
          `Permissions not found: ${missingIds.join(', ')}`,
        );
      }

      const foreignPermissions = permissions.filter(
        (p) => p.module !== 'vehicle',
      );
      if (foreignPermissions.length > 0) {
        throw new BadRequestException(
          `Permissions are not vehicle permissions: ${foreignPermissions
            .map((p) => p.id)
            .join(', ')}`,
        );
      }
    }

    const access = await this.prisma.vehicleAccess.upsert({
      where: {
        vehicleId_userId: {
          vehicleId: command.vehicleId,
          userId: command.dto.userId,
        },
      },
      update: { revokedAt: null },
      create: {
        vehicleId: command.vehicleId,
        userId: command.dto.userId,
        grantedByUserId: command.grantedByUserId,
      },
    });

    if (permissionIds.length > 0) {
      await this.prisma.vehicleAccessPermission.createMany({
        data: permissionIds.map((permissionId) => ({
          vehicleAccessId: access.id,
          permissionId,
        })),
        skipDuplicates: true,
      });
    }

    return access;
  }
}
