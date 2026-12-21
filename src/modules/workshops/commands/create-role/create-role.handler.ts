import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { RoleCacheInvalidator } from '../../../../common/authorization/role-cache-invalidator.service';
import {
  assertAllPermissionCodesResolved,
  assertWorkshopAssignablePermissions,
} from '../../../../common/authorization/tenant-role-permissions';
import {
  WORKSHOP_AUDIT_EVENTS,
  WorkshopAuditService,
} from '../../audit/workshop-audit.service';
import { CreateRoleCommand } from './create-role.command';

@Injectable()
export class CreateRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roleCacheInvalidator: RoleCacheInvalidator,
    private readonly audit: WorkshopAuditService,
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
    assertWorkshopAssignablePermissions(permissions);

    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workshopRole.create({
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

      await this.audit.record({
        tx,
        workshopId: command.workshopId,
        actorUserId: command.actorUserId,
        event: WORKSHOP_AUDIT_EVENTS.ROLE_CREATED,
        entityType: 'workshop-role',
        entityId: created.id,
        after: {
          code: created.code,
          name: created.name,
          description: created.description,
          priority: created.priority,
          isSystem: created.isSystem,
          permissionCodes: created.permissions
            .map((rp) => rp.permission.code)
            .sort(),
        },
      });

      return created;
    });

    // R7: revocar solo la caché de los miembros del rol creado, no la global.
    await this.roleCacheInvalidator.invalidateWorkshopRole(
      role.id,
      command.workshopId,
    );
    return role;
  }
}
