import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { DeleteRoleCommand } from './delete-role.command';

@Injectable()
export class DeleteRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionCache: PermissionCache,
  ) {}

  async execute(command: DeleteRoleCommand) {
    const role = await this.prisma.dealershipRole.findFirst({
      where: { id: command.roleId, dealershipId: command.dealershipId },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (role.isSystem) {
      throw new ForbiddenException('Cannot delete system roles');
    }

    const [memberCount, invitationCount] = await Promise.all([
      this.prisma.dealershipMember.count({
        where: { roleId: command.roleId },
      }),
      this.prisma.dealershipInvitation.count({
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

    await this.prisma.dealershipRole.delete({ where: { id: command.roleId } });
    this.permissionCache.clear();
  }
}
