import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { WorkshopOwnerInvariant } from '../../../../common/authorization/workshop-owner-invariant.service';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { UpdateMemberRoleCommand } from './update-member-role.command';

@Injectable()
export class UpdateMemberRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
    private readonly ownerInvariant: WorkshopOwnerInvariant,
  ) {}

  async execute(command: UpdateMemberRoleCommand) {
    const { updated, userId } = await this.prisma.$transaction(async (tx) => {
      // Tenant: memberId y roleId deben pertenecer al workshopId efectivo.
      const member = await tx.workshopMember.findUnique({
        where: { id: command.memberId },
        include: {
          role: true,
          user: { select: { status: true, deletedAt: true } },
        },
      });
      if (!member || member.workshopId !== command.workshopId) {
        throw new NotFoundException('WorkshopMember', command.memberId);
      }

      const targetRole = await tx.workshopRole.findUnique({
        where: { id: command.roleId },
      });
      if (!targetRole || targetRole.workshopId !== command.workshopId) {
        throw new NotFoundException('WorkshopRole', command.roleId);
      }

      // Acting member: the current user's membership within the same workshop.
      // The route is guarded by WorkshopGuard + PermissionsGuard (member.role.update),
      // so this is the authoritative actor for the hierarchy check.
      const actorMember = await tx.workshopMember.findUnique({
        where: {
          workshopId_userId: {
            workshopId: command.workshopId,
            userId: command.actorUserId,
          },
        },
        include: { role: true },
      });
      if (!actorMember || actorMember.status !== 'active') {
        throw new ForbiddenException(
          'You are not an active member of this workshop',
        );
      }

      this.assertHierarchy(actorMember, member, targetRole);

      const isActiveOwner =
        member.status === 'active' &&
        member.role?.isSystem === true &&
        member.role.code === 'owner' &&
        member.user.status === 'active' &&
        member.user.deletedAt === null;
      const staysOwner = targetRole.isSystem && targetRole.code === 'owner';

      if (isActiveOwner && !staysOwner) {
        // Democión del último Owner activo → 409, requiere transferencia.
        await this.ownerInvariant.assertNotRemovingLastActiveOwner({
          tx,
          workshopId: command.workshopId,
          memberId: member.id,
          action: 'member.role.update',
        });
      } else {
        // Serializar igualmente contra bajas/cambios concurrentes.
        await this.ownerInvariant.lockWorkshop(tx, command.workshopId);
      }

      const updated = await tx.workshopMember.update({
        where: { id: member.id },
        data: { roleId: command.roleId },
      });
      return { updated, userId: member.userId };
    });

    // Invalidate the affected user's cached permissions (workshop-scoped and global).
    this.permissionCache.invalidateUser(userId);

    return updated;
  }

  /**
   * Workshop role hierarchy — Security Review item 8 (PM decision).
   *
   * Rank order is derived from `WorkshopRole.priority`, where a higher value is a
   * more senior role. System roles seeded are: owner (100) > mechanic (50) >
   * employee (30). Custom workshop roles follow the same `priority` scheme.
   *
   * Rules:
   *  1. Owner may assign ANY role (full workshop control).
   *  2. A non-owner cannot assign a role of HIGHER priority than their own.
   *  3. Nobody may change their OWN role to one of equal-or-higher priority.
   */
  private assertHierarchy(
    actorMember: { userId: string; role: { code: string; priority: number } },
    targetMember: { userId: string },
    targetRole: { code: string; priority: number },
  ): void {
    const actorRole = actorMember.role;
    const isSelf = actorMember.userId === targetMember.userId;

    if (isSelf) {
      if (targetRole.priority >= actorRole.priority) {
        throw new ForbiddenException(
          'You cannot assign yourself an equal or higher role',
        );
      }
      return;
    }

    if (actorRole.code === 'owner') {
      return;
    }

    if (targetRole.priority > actorRole.priority) {
      throw new ForbiddenException(
        'You cannot assign a role with a higher priority than your own',
      );
    }
  }
}
