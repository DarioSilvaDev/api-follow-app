import { Inject, Injectable } from '@nestjs/common';
import { WorkshopOwnerInvariant } from '../../../../common/authorization/workshop-owner-invariant.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { UserSessionCache } from '../../../../common/cache/user-session-cache';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { USER_REPOSITORY } from '../../tokens';
import type { UserRepository } from '../../repositories/user.repository';
import { DeleteUserCommand } from './delete-user.command';

@Injectable()
export class DeleteUserHandler {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly repository: UserRepository,
    private readonly prisma: PrismaService,
    private readonly ownerInvariant: WorkshopOwnerInvariant,
    private readonly permissionCache: PermissionCache,
    private readonly userSessionCache: UserSessionCache,
  ) {}

  async execute(command: DeleteUserCommand) {
    const existing = await this.repository.findById(command.id);
    if (!existing) {
      throw new NotFoundException('User', command.id);
    }

    // R1: el borrado físico cascadea memberships (FK ON DELETE CASCADE).
    // Chequeo + lock + delete en la MISMA transacción para no dejar un
    // taller sin Owner activo por una carrera.
    await this.prisma.$transaction(async (tx) => {
      await this.ownerInvariant.assertUserDeactivationAllowed({
        tx,
        userId: command.id,
      });
      await tx.user.delete({ where: { id: command.id } });
    });

    this.permissionCache.invalidateUser(command.id);
    this.userSessionCache.invalidate(command.id);
  }
}
