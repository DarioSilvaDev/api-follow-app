import {
  Injectable,
  NotFoundException,
  BadRequestException,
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
      const member = await tx.workshopMember.findUnique({
        where: { id: command.memberId },
        include: {
          role: true,
          user: { select: { status: true, deletedAt: true } },
        },
      });
      if (
        !member ||
        member.status === 'inactive' ||
        member.workshopId !== command.workshopId
      ) {
        throw new NotFoundException('WorkshopMember', command.memberId);
      }

      // R3: rol por (id, workshopId), nunca findUnique global.
      const role = await tx.workshopRole.findFirst({
        where: { id: command.roleId, workshopId: command.workshopId },
        select: { id: true, code: true, isSystem: true },
      });
      if (!role) {
        throw new BadRequestException(
          'Role does not belong to the same workshop',
        );
      }

      const isActiveOwner =
        member.status === 'active' &&
        member.role?.isSystem === true &&
        member.role.code === 'owner' &&
        member.user.status === 'active' &&
        member.user.deletedAt === null;
      if (isActiveOwner && !(role.isSystem && role.code === 'owner')) {
        await this.ownerInvariant.assertNotRemovingLastActiveOwner({
          tx,
          workshopId: command.workshopId,
          memberId: member.id,
          action: 'member.role.update',
        });
      } else {
        await this.ownerInvariant.lockWorkshop(tx, command.workshopId);
      }

      const result = await tx.workshopMember.update({
        where: { id: member.id },
        data: { roleId: command.roleId },
      });
      return { updated: result, userId: member.userId };
    });

    this.permissionCache.invalidateUser(userId);
    return updated;
  }
}
