import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { WorkshopOwnerInvariant } from '../../../../common/authorization/workshop-owner-invariant.service';
import { PrismaService } from '../../../../common/database/prisma.service';
import { PermissionCache } from '../../../../common/cache/permission-cache';
import { MemberJoinedEvent } from '../../events/member-joined.event';
import { AcceptInvitationCommand } from './accept-invitation.command';

@Injectable()
export class AcceptInvitationHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly permissionCache: PermissionCache,
    private readonly ownerInvariant: WorkshopOwnerInvariant,
  ) {}

  async execute(command: AcceptInvitationCommand) {
    const { member, workshopId } = await this.prisma.$transaction(async (tx) => {
      const invitation = await tx.workshopInvitation.findUnique({
        where: { token: command.token },
      });

      if (
        !invitation ||
        invitation.status !== 'pending' ||
        invitation.expiresAt < new Date()
      ) {
        throw new UnauthorizedException('Invalid or expired invitation');
      }

      // Security Review #5 (P1): the invitation is bound to a specific email.
      if (
        command.email &&
        invitation.email.toLowerCase() !== command.email.toLowerCase()
      ) {
        throw new ForbiddenException(
          'This invitation is not addressed to your account',
        );
      }

      // R3 + concurrencia: bloquear el taller y re-leer la invitación dentro
      // de la transacción. El rol debe pertenecer al workshop de la invitación.
      await this.ownerInvariant.lockWorkshop(tx, invitation.workshopId);
      const fresh = await tx.workshopInvitation.findUnique({
        where: { id: invitation.id },
      });
      if (!fresh || fresh.status !== 'pending' || fresh.expiresAt < new Date()) {
        throw new UnauthorizedException('Invalid or expired invitation');
      }

      const role = await tx.workshopRole.findFirst({
        where: { id: fresh.roleId, workshopId: fresh.workshopId },
        select: { id: true },
      });
      if (!role) {
        throw new ForbiddenException(
          'Invitation role does not belong to this workshop',
        );
      }

      const created = await tx.workshopMember.create({
        data: {
          workshopId: fresh.workshopId,
          userId: command.userId,
          roleId: fresh.roleId,
          status: 'active',
          joinedAt: new Date(),
        },
      });

      // Gate atómico: dos accepts concurrentes no pueden consumir el token.
      const gate = await tx.workshopInvitation.updateMany({
        where: { id: fresh.id, status: 'pending' },
        data: { status: 'accepted', acceptedAt: new Date() },
      });
      if (gate.count !== 1) {
        throw new UnauthorizedException('Invalid or expired invitation');
      }

      return { member: created, workshopId: fresh.workshopId };
    });

    // Evento e invalidación DESPUÉS del commit.
    this.eventEmitter.emit(
      'workshop.member.joined',
      new MemberJoinedEvent(workshopId, command.userId),
    );
    this.permissionCache.invalidateUser(command.userId);

    return member;
  }
}
