import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { OWNER_RECOVERY_PERMISSIONS } from '../../workshops.constants';
import { UpdateRoleCommand } from './update-role.command';

/**
 * UpdateRoleHandler — roles de taller.
 *
 * D-8 / Fase D: en roles `isSystem=true` solo se pueden cambiar permisos
 * (`permissionCodes`). `code`, `name`, `description`, `priority`, `id`,
 * `workshopId` e `isSystem` quedan protegidos: la identidad del rol es
 * estable aunque sus permisos sean configurables.
 */
@Injectable()
export class UpdateRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roleCacheInvalidator: RoleCacheInvalidator,
    private readonly audit: WorkshopAuditService,
  ) {}

  async execute(command: UpdateRoleCommand) {
    const role = await this.prisma.workshopRole.findFirst({
      where: { id: command.roleId, workshopId: command.workshopId },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (role.isSystem) {
      // `ValidationPipe whitelist` descarta campos desconocidos, pero no
      // reemplaza este check: los campos del DTO existen y deben rechazarse.
      if (
        command.dto.name !== undefined ||
        command.dto.description !== undefined ||
        command.dto.priority !== undefined
      ) {
        throw new ForbiddenException(
          'System roles only allow permission changes; identity fields cannot be modified',
        );
      }
      if (command.dto.permissionCodes === undefined) {
        throw new BadRequestException(
          'System roles can only be updated through permissionCodes',
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (command.dto.name !== undefined) data.name = command.dto.name;
    if (command.dto.description !== undefined)
      data.description = command.dto.description;
    if (command.dto.priority !== undefined)
      data.priority = command.dto.priority;

    let permissions:
      Array<{ id: string; code: string; module: string }> | undefined;
    if (command.dto.permissionCodes !== undefined) {
      const permissionCodes = [...new Set(command.dto.permissionCodes)];
      permissions =
        permissionCodes.length > 0
          ? await this.prisma.permission.findMany({
              where: { code: { in: permissionCodes } },
            })
          : [];

      assertAllPermissionCodesResolved(permissionCodes, permissions);
      assertWorkshopAssignablePermissions(permissions);

      // Recuperación del Owner: el set resultante debe conservar los 6
      // permisos operativos. Se evalúa después de resolver códigos para que
      // un código inválido siga siendo 400 y no 409.
      if (role.isSystem && role.code === 'owner') {
        const missing = OWNER_RECOVERY_PERMISSIONS.filter(
          (code) => !permissionCodes.includes(code),
        );
        if (missing.length > 0) {
          throw new ConflictException(
            `Cannot remove owner recovery permissions: ${missing.join(', ')}`,
          );
        }
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (permissions !== undefined) {
        await tx.workshopRolePermission.deleteMany({
          where: { roleId: command.roleId },
        });

        if (permissions.length > 0) {
          await tx.workshopRolePermission.createMany({
            data: permissions.map((p) => ({
              roleId: command.roleId,
              permissionId: p.id,
            })),
          });
        }
      }

      const result = await tx.workshopRole.update({
        where: { id: command.roleId },
        data,
        include: { permissions: { include: { permission: true } } },
      });

      await this.audit.record({
        tx,
        workshopId: command.workshopId,
        actorUserId: command.actorUserId,
        event: WORKSHOP_AUDIT_EVENTS.ROLE_UPDATED,
        entityType: 'workshop-role',
        entityId: command.roleId,
        before: this.snapshot(role),
        after: this.snapshot(result),
      });

      return result;
    });

    // R7: revocar TODOS los miembros del rol (no solo el actor ni un scope).
    await this.roleCacheInvalidator.invalidateWorkshopRole(
      command.roleId,
      command.workshopId,
    );
    return updated;
  }

  /** Estado auditable del rol: identidad + permisos ordenados. */
  private snapshot(role: {
    code: string;
    name: string;
    description: string | null;
    priority: number;
    isSystem: boolean;
    permissions?: Array<{ permission: { code: string } }>;
  }) {
    return {
      code: role.code,
      name: role.name,
      description: role.description,
      priority: role.priority,
      isSystem: role.isSystem,
      permissionCodes: (role.permissions ?? [])
        .map((rp) => rp.permission.code)
        .sort(),
    };
  }
}
