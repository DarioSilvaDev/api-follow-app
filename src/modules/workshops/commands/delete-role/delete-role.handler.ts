import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { RoleCacheInvalidator } from '../../../../common/authorization/role-cache-invalidator.service';
import {
  WORKSHOP_AUDIT_EVENTS,
  WorkshopAuditService,
} from '../../audit/workshop-audit.service';
import { DeleteRoleCommand } from './delete-role.command';

@Injectable()
export class DeleteRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roleCacheInvalidator: RoleCacheInvalidator,
    private readonly audit: WorkshopAuditService,
  ) {}

  async execute(command: DeleteRoleCommand) {
    const role = await this.prisma.workshopRole.findFirst({
      where: { id: command.roleId, workshopId: command.workshopId },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (role.isSystem) {
      throw new ForbiddenException('Cannot delete system roles');
    }

    const [memberCount, invitationCount] = await Promise.all([
      this.prisma.workshopMember.count({
        where: { roleId: command.roleId },
      }),
      this.prisma.workshopInvitation.count({
        where: { roleId: command.roleId },
      }),
    ]);
    if (memberCount > 0) {
      throw new BadRequestException(
        'Cannot delete role with active members. Reassign members first.',
      );
    }
    if (invitationCount > 0) {
      throw new BadRequestException(
        'Cannot delete role with associated invitations. Remove or reassign them first.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.workshopRole.delete({ where: { id: command.roleId } });
      await this.audit.record({
        tx,
        workshopId: command.workshopId,
        actorUserId: command.actorUserId,
        event: WORKSHOP_AUDIT_EVENTS.ROLE_DELETED,
        entityType: 'workshop-role',
        entityId: command.roleId,
        before: {
          code: role.code,
          name: role.name,
          description: role.description,
          priority: role.priority,
          isSystem: role.isSystem,
          permissionCodes: role.permissions
            .map((rp) => rp.permission.code)
            .sort(),
        },
      });
    });

    // Defensivo: el handler ya impide borrar roles con miembros, pero no
    // conviene un `clear()` global que invalida a otros tenants.
    await this.roleCacheInvalidator.invalidateWorkshopRole(
      command.roleId,
      command.workshopId,
    );
  }
}
