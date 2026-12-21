import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import {
  SUPER_ADMIN_ROLE_TYPE,
  SuperAdminService,
} from '../../../../common/authorization/super-admin.service';
import { SystemRoleRevokedEvent } from '../../events/system-role-revoked.event';
import { RevokeSystemRoleCommand } from './revoke-system-role.command';
import type { AuthenticatedUser } from '../../../../common/types/auth.types';

@Injectable()
export class RevokeSystemRoleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly permissionCache: PermissionCache,
    private readonly superAdmin: SuperAdminService,
  ) {}

  async execute(
    command: RevokeSystemRoleCommand,
    currentUser: AuthenticatedUser,
  ) {
    if (command.userId === currentUser.id) {
      throw new BadRequestException('Cannot revoke your own role');
    }

    const role = await this.prisma.systemRole.findUnique({
      where: { id: command.roleId },
    });
    if (!role) throw new NotFoundException('SystemRole', command.roleId);

    if (role.type === SUPER_ADMIN_ROLE_TYPE) {
      const isSuperAdmin = await this.superAdmin.isSuperAdmin(currentUser.id);
      if (!isSuperAdmin) {
        throw new ForbiddenException(
          'Only super admins can revoke the super_admin role',
        );
      }

      const superAdminCount = await this.superAdmin.countSuperAdmins();
      if (superAdminCount <= 1) {
        throw new BadRequestException(
          'Cannot revoke the last super admin in the system',
        );
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: command.userId },
    });
    if (!user) throw new NotFoundException('User', command.userId);

    const assignment = await this.prisma.systemRoleAssignment.findUnique({
      where: {
        userId_roleId: { userId: command.userId, roleId: role.id },
      },
    });
    if (!assignment) {
      throw new NotFoundException(
        'SystemRoleAssignment',
        `${command.userId}:${role.type}`,
      );
    }

    await this.prisma.systemRoleAssignment.delete({
      where: { id: assignment.id },
    });

    this.eventEmitter.emit(
      'admin.system_role.revoked',
      new SystemRoleRevokedEvent(command.userId, role.type),
    );

    this.permissionCache.invalidateUser(command.userId);
  }
}
