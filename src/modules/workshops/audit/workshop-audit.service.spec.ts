import { WorkshopAuditService, WORKSHOP_AUDIT_EVENTS } from './workshop-audit.service';

describe('WorkshopAuditService', () => {
  it('escribe el registro en la transacción recibida (contexto WORKSHOP)', async () => {
    const tx = { workshopAuditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) } };
    const service = new WorkshopAuditService();

    await service.record({
      tx: tx as any,
      workshopId: 'w-1',
      actorUserId: 'u-1',
      event: WORKSHOP_AUDIT_EVENTS.ROLE_UPDATED,
      entityType: 'workshop-role',
      entityId: 'r-1',
      before: { permissionCodes: ['a'] },
      after: { permissionCodes: ['b'] },
    });

    expect(tx.workshopAuditLog.create).toHaveBeenCalledWith({
      data: {
        workshopId: 'w-1',
        actorUserId: 'u-1',
        contextType: 'WORKSHOP',
        event: 'workshop.role.updated',
        entityType: 'workshop-role',
        entityId: 'r-1',
        before: { permissionCodes: ['a'] },
        after: { permissionCodes: ['b'] },
      },
    });
  });

  it('omite before/after cuando no aplican (create/delete)', async () => {
    const tx = { workshopAuditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) } };
    const service = new WorkshopAuditService();

    await service.record({
      tx: tx as any,
      workshopId: 'w-1',
      actorUserId: null,
      event: WORKSHOP_AUDIT_EVENTS.ROLE_CREATED,
      entityType: 'workshop-role',
      entityId: 'r-1',
      after: { code: 'supervisor' },
    });

    const data = tx.workshopAuditLog.create.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('before');
    expect(data.after).toEqual({ code: 'supervisor' });
    expect(data.actorUserId).toBeNull();
  });
});
