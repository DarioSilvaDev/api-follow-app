import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AcceptInvitationHandler } from './accept-invitation.handler';
import { AcceptInvitationCommand } from './accept-invitation.command';

/**
 * AcceptInvitationHandler — email binding (Security Review #5) + Fase C:
 * transacción, relectura bajo lock, rol del mismo taller y gate anti-doble-acept.
 */
describe('AcceptInvitationHandler — email binding + tenant + transaction', () => {
  let handler: AcceptInvitationHandler;
  let prismaMock: any;
  let eventEmitterMock: { emit: jest.Mock };
  let permissionCacheMock: { invalidateUser: jest.Mock };
  let ownerInvariant: { lockWorkshop: jest.Mock };

  const pendingInvitation = {
    id: 'inv-1',
    workshopId: 'w1',
    roleId: 'r1',
    email: 'target@example.com',
    token: 'tok-1',
    status: 'pending',
    expiresAt: new Date(Date.now() + 100000),
  };

  beforeEach(() => {
    prismaMock = {
      workshopInvitation: {
        findUnique: jest.fn().mockResolvedValue(pendingInvitation),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      workshopMember: { create: jest.fn().mockResolvedValue({ id: 'member-1' }) },
      workshopRole: { findFirst: jest.fn().mockResolvedValue({ id: 'r1' }) },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prismaMock)),
    };
    eventEmitterMock = { emit: jest.fn() };
    permissionCacheMock = { invalidateUser: jest.fn() };
    ownerInvariant = { lockWorkshop: jest.fn().mockResolvedValue(undefined) };
    handler = new AcceptInvitationHandler(
      prismaMock as any,
      eventEmitterMock as unknown as EventEmitter2,
      permissionCacheMock as any,
      ownerInvariant as any,
    );
  });

  it('rejects with 403 PERMISSION_DENIED when invitation email does not match the authenticated user', async () => {
    const cmd = new AcceptInvitationCommand(
      'tok-1',
      'user-different',
      'other@example.com',
    );

    await expect(handler.execute(cmd)).rejects.toThrow(ForbiddenException);
    expect(prismaMock.workshopMember.create).not.toHaveBeenCalled();
    expect(prismaMock.workshopInvitation.updateMany).not.toHaveBeenCalled();
    expect(ownerInvariant.lockWorkshop).not.toHaveBeenCalled();
  });

  it('accepts the invitation when the emails match (case-insensitive), after locking and re-checking the role', async () => {
    const cmd = new AcceptInvitationCommand(
      'tok-1',
      'user-1',
      'TARGET@example.com',
    );

    const member = await handler.execute(cmd);

    expect(member).toEqual({ id: 'member-1' });
    expect(ownerInvariant.lockWorkshop).toHaveBeenCalledWith(
      prismaMock,
      'w1',
    );
    expect(prismaMock.workshopRole.findFirst).toHaveBeenCalledWith({
      where: { id: 'r1', workshopId: 'w1' },
      select: { id: true },
    });
    expect(prismaMock.workshopInvitation.updateMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', status: 'pending' },
      data: { status: 'accepted', acceptedAt: expect.any(Date) },
    });
    expect(eventEmitterMock.emit).toHaveBeenCalled();
    expect(permissionCacheMock.invalidateUser).toHaveBeenCalledWith('user-1');
  });

  it('rechaza un rol que no pertenece al taller de la invitación (R3)', async () => {
    prismaMock.workshopRole.findFirst.mockResolvedValue(null);

    await expect(
      handler.execute(new AcceptInvitationCommand('tok-1', 'user-1')),
    ).rejects.toThrow(ForbiddenException);
    expect(prismaMock.workshopMember.create).not.toHaveBeenCalled();
  });

  it('doble accept concurrente: gate count=0 → 401 y sin evento', async () => {
    prismaMock.workshopInvitation.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      handler.execute(new AcceptInvitationCommand('tok-1', 'user-1')),
    ).rejects.toThrow(UnauthorizedException);
    expect(eventEmitterMock.emit).not.toHaveBeenCalled();
    expect(permissionCacheMock.invalidateUser).not.toHaveBeenCalled();
  });

  it('keeps rejecting invalid/expired/unaccepted invitations', async () => {
    prismaMock.workshopInvitation.findUnique.mockResolvedValue(null);
    const cmd = new AcceptInvitationCommand('bad-token', 'user-1', 'a@b.com');
    await expect(handler.execute(cmd)).rejects.toThrow(UnauthorizedException);
  });
});
