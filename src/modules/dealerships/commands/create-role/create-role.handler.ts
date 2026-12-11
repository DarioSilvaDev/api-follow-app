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
    const dealership = await this.prisma.dealership.findUnique({
      where: { id: command.dealershipId },
    });
    if (!dealership)
      throw new NotFoundException('Dealership', command.dealershipId);

    const existing = await this.prisma.dealershipRole.findUnique({
      where: {
        dealershipId_code: {
          dealershipId: command.dealershipId,
          code: command.dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        `Role code '${command.dto.code}' already exists in this dealership`,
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

    const role = await this.prisma.dealershipRole.create({
      data: {
        dealershipId: command.dealershipId,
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
