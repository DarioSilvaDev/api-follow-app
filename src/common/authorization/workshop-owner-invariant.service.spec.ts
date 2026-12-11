import { ConflictException, NotFoundException } from '@nestjs/common';
import { WorkshopOwnerInvariant } from './workshop-owner-invariant.service';

/**
 * WorkshopOwnerInvariant — Fase C / R1.
 *
 * La concurrencia real (SELECT FOR UPDATE) se verifica con integración
 * PostgreSQL; aquí se cubre la semántica del helper dentro de una tx.
 */
describe('WorkshopOwnerInvariant', () => {
  let service: WorkshopOwnerInvariant;
  let tx: {
    $queryRaw: jest.Mock;
    workshopMember: { findMany: jest.Mock };
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'w-1' }]),
      workshopMember: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new WorkshopOwnerInvariant({} as any);
  });

  const reduce = (memberId = 'm-1') =>
    service.assertNotRemovingLastActiveOwner({
      tx: tx as any,
      workshopId: 'w-1',
      memberId,
      action: 'member.remove',
    });

  it('bloquea la fila del workshop antes de contar', async () => {
    tx.workshopMember.findMany.mockResolvedValue([{ id: 'm-1' }, { id: 'm-2' }]);

    await reduce();

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw.mock.calls[0][0]).toEqual(
      expect.arrayContaining([
        expect.stringContaining('FOR UPDATE'),
      ]),
    );
  });

  it('404 si el workshop no existe (lock no aplicable)', async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(reduce()).rejects.toThrow(NotFoundException);
    expect(tx.workshopMember.findMany).not.toHaveBeenCalled();
  });

  it('409 si el miembro es el último Owner activo', async () => {
    tx.workshopMember.findMany.mockResolvedValue([{ id: 'm-1' }]);

    await expect(reduce()).rejects.toThrow(ConflictException);
  });

  it('permite si queda otro Owner activo', async () => {
    tx.workshopMember.findMany.mockResolvedValue([{ id: 'm-1' }, { id: 'm-2' }]);

    await expect(reduce()).resolves.toBeUndefined();
  });

  it('permite si el miembro afectado no es Owner', async () => {
    tx.workshopMember.findMany.mockResolvedValue([{ id: 'm-2' }]);

    await expect(reduce('m-1')).resolves.toBeUndefined();
  });

  it('cuenta solo Owner activo, de sistema, con usuario activo y del mismo taller', async () => {
    tx.workshopMember.findMany.mockResolvedValue([{ id: 'm-1' }, { id: 'm-2' }]);

    await reduce();

    expect(tx.workshopMember.findMany).toHaveBeenCalledWith({
      where: {
        workshopId: 'w-1',
        status: 'active',
        role: { workshopId: 'w-1', isSystem: true, code: 'owner' },
        user: { status: 'active', deletedAt: null },
      },
      select: { id: true },
    });
  });

  it('user.deactivate bloquea cada taller en orden y rechaza si es único Owner', async () => {
    tx.workshopMember.findMany
      .mockResolvedValueOnce([
        { id: 'm-w2', workshopId: 'w-2' },
        { id: 'm-w1', workshopId: 'w-1' },
      ])
      .mockResolvedValueOnce([{ id: 'm-w1' }, { id: 'other' }])
      .mockResolvedValueOnce([{ id: 'm-w2' }]);

    const result = service.assertUserDeactivationAllowed({
      tx: tx as any,
      userId: 'u-1',
    });

    await expect(result).resolves.toBeUndefined();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('user.deactivate → 409 si en algún taller es el único Owner', async () => {
    tx.workshopMember.findMany
      .mockResolvedValueOnce([{ id: 'm-w1', workshopId: 'w-1' }])
      .mockResolvedValueOnce([{ id: 'm-w1' }]);

    await expect(
      service.assertUserDeactivationAllowed({ tx: tx as any, userId: 'u-1' }),
    ).rejects.toThrow(ConflictException);
  });
});
