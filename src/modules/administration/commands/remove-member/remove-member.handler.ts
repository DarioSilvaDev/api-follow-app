import { Injectable, NotFoundException } from '@nestjs/common';
import { WorkshopOwnerInvariant } from '../../../../common/authorization/workshop-owner-invariant.service';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { RemoveMemberCommand } from './remove-member.command';

@Injectable()
export class RemoveMemberHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
    private readonly ownerInvariant: WorkshopOwnerInvariant,
  ) {}

  async execute(command: RemoveMemberCommand) {
    const member = await this.prisma.$transaction(async (tx) => {
      const found = await tx.workshopMember.findUnique({
        where: { id: command.memberId },
        include: {
          role: true,
          user: { select: { status: true, deletedAt: true } },
        },
      });
      if (
        !found ||
        found.status === 'inactive' ||
        found.workshopId !== command.workshopId
      ) {
        throw new NotFoundException('WorkshopMember', command.memberId);
      }

      await this.ownerInvariant.lockWorkshop(tx, command.workshopId);

      const isActiveOwner =
        found.status === 'active' &&
        found.role?.isSystem === true &&
        found.role.code === 'owner' &&
        found.user.status === 'active' &&
        found.user.deletedAt === null;
      if (isActiveOwner) {
        await this.ownerInvariant.assertNotRemovingLastActiveOwner({
          tx,
          workshopId: command.workshopId,
          memberId: found.id,
          action: 'member.remove',
        });
      }

      await tx.workshopMember.update({
        where: { id: found.id },
        data: { status: 'inactive', leftAt: new Date() },
      });
      return found;
    });

    // Corrección Fase C: invalidar TODAS las claves del usuario, no solo
    // `<userId>:<workshopId>` (la caché global y otros scopes quedaban stale).
    this.permissionCache.invalidateUser(member.userId);
  }
}
