import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { WorkshopOwnerInvariant } from '../../../../common/authorization/workshop-owner-invariant.service';
import { SuperAdminService } from '../../../../common/authorization/super-admin.service';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { UserSessionCache } from '../../../../common/cache/user-session-cache';
import { DeleteUserCommand } from './delete-user.command';
import { UserDeletedEvent } from '../../events/user-deleted.event';
import type { AuthenticatedUser } from '../../../../common/types/auth.types';

@Injectable()
export class DeleteUserHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly permissionCache: PermissionCache,
    private readonly userSessionCache: UserSessionCache,
    private readonly ownerInvariant: WorkshopOwnerInvariant,
    private readonly superAdmin: SuperAdminService,
  ) {}

  async execute(command: DeleteUserCommand, currentUser: AuthenticatedUser) {
    if (command.userId === currentUser.id) {
      throw new BadRequestException('Cannot delete your own account');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: command.userId },
    });
    if (!user) throw new NotFoundException('User', command.userId);

    const isTargetSuperAdmin = await this.superAdmin.isSuperAdmin(
      command.userId,
    );
    if (isTargetSuperAdmin) {
      const superAdminCount = await this.superAdmin.countSuperAdmins();
      if (superAdminCount <= 1) {
        throw new BadRequestException(
          'Cannot delete the last super admin in the system',
        );
      }

      const isCurrentSuperAdmin = await this.superAdmin.isSuperAdmin(
        currentUser.id,
      );
      if (!isCurrentSuperAdmin) {
        throw new ForbiddenException(
          'Only super admins can delete a super admin',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      // R1: soft-delete también deja memberships active con usuario borrado.
      await this.ownerInvariant.assertUserDeactivationAllowed({
        tx,
        userId: command.userId,
      });
      await tx.user.update({
        where: { id: command.userId },
        data: { deletedAt: new Date() },
      });
    });

    this.eventEmitter.emit(
      'admin.user.deleted',
      new UserDeletedEvent(command.userId),
    );

    this.permissionCache.invalidateUser(command.userId);
    // La cuenta eliminada no debe seguir validando sesión desde la caché.
    this.userSessionCache.invalidate(command.userId);
  }
}
