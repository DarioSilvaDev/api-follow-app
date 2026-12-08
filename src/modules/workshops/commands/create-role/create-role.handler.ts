import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import {
  assertAllPermissionCodesResolved,
  assertTenantAssignablePermissions,
} from '../../../../common/authorization/tenant-role-permissions';
import { CreateRoleCommand } from './create-role.command';

@Injectable()
export class CreateRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
  ) {}

  async execute(command: CreateRoleCommand) {
    const workshop = await this.prisma.workshop.findUnique({
      where: { id: command.workshopId },
      select: { id: true },
    });
    if (!workshop) {
      throw new NotFoundException('Workshop', command.workshopId);
    }

    const existing = await this.prisma.workshopRole.findUnique({
      where: {
        workshopId_code: {
          workshopId: command.workshopId,
          code: command.dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        `Role code '${command.dto.code}' already exists in this workshop`,
      );
    }

    const permissionCodes = [...new Set(command.dto.permissionCodes ?? [])];
    const permissions =
      permissionCodes.length > 0
        ? await this.prisma.permission.findMany({
            where: { code: { in: permissionCodes } },
          })
        : [];

    assertAllPermissionCodesResolved(permissionCodes, permissions);
    assertTenantAssignablePermissions(permissions);

    const role = await this.prisma.workshopRole.create({
      data: {
        workshopId: command.workshopId,
        code: command.dto.code,
        name: command.dto.name,
        description: command.dto.description,
        priority: command.dto.priority ?? 0,
        isSystem: false,
        permissions: {
          create: permissions.map((p) => ({
            permissionId: p.id,
          })),
        },
      },
      include: { permissions: { include: { permission: true } } },
    });

    this.permissionCache.clear();
    return role;
  }
}
