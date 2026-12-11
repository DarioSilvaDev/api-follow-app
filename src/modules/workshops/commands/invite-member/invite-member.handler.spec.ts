// uuid@14 es ESM-only; se mockea antes de importar el handler.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import { NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InviteMemberHandler } from './invite-member.handler';
import { InviteMemberCommand } from './invite-member.command';

/**
 * InviteMemberHandler — Fase C / R3: el rol debe pertenecer al workshop.
 */
describe('InviteMemberHandler — role belongs to workshop (R3)', () => {
  let handler: InviteMemberHandler;
  let prisma: any;
  let eventEmitter: { emit: jest.Mock };

  const dto = { email: 'invitee@test.com', roleId: 'r-1' } as any;

  beforeEach(() => {
    prisma = {
      workshop: { findUnique: jest.fn().mockResolvedValue({ id: 'w-1' }) },
      workshopRole: { findFirst: jest.fn().mockResolvedValue({ id: 'r-1' }) },
      workshopInvitation: {
        create: jest.fn().mockResolvedValue({ id: 'inv-1' }),
      },
    };
    eventEmitter = { emit: jest.fn() };
    handler = new InviteMemberHandler(
      prisma,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('resuelve el rol por (id, workshopId) y crea la invitación pending', async () => {
    const result = await handler.execute(
      new InviteMemberCommand('w-1', dto, 'inviter-1'),
    );

    expect(prisma.workshopRole.findFirst).toHaveBeenCalledWith({
      where: { id: 'r-1', workshopId: 'w-1' },
      select: { id: true },
    });
    expect(prisma.workshopInvitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workshopId: 'w-1',
        roleId: 'r-1',
        invitedById: 'inviter-1',
        status: 'pending',
      }),
    });
    expect(result).toEqual({ id: 'inv-1' });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'workshop.member.invited',
      expect.anything(),
    );
  });

  it('roleId de otro workshop → 404 y NO crea la invitación', async () => {
    prisma.workshopRole.findFirst.mockResolvedValue(null);

    await expect(
      handler.execute(new InviteMemberCommand('w-1', dto, 'inviter-1')),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.workshopInvitation.create).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });
});
