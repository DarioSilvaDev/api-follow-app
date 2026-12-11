// uuid@14 es ESM-only; se mockea antes de importar (transita StorageR2Service)
// — patrón consistente con vehicles.controller.spec.ts / register.handler.spec.ts.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import { ForbiddenException } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { VehicleAccessService } from '../../../../common/authorization/vehicle-access.service';
import type { CurrentContext } from '../../../../common/context/interfaces/current-context.interface';
import type { AuthenticatedUser } from '../../../../common/types/auth.types';
import { GetCareEpisodeHandler } from './get-care-episode.handler';

/**
 * GetCareEpisodeHandler — S1 detalle con proyección por actor.
 *
 * Cubre: proyección dueño/taller/shared, puerta WORKSHOP con membresía
 * activa, 404 sin revelar existencia y firma SOLO de adjuntos activos.
 */
describe('GetCareEpisodeHandler — S1 detail with actor projection', () => {
  let handler: GetCareEpisodeHandler;
  let prismaMock: {
    careEpisode: { findUnique: jest.Mock };
    workshopMember: { findUnique: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
    careEpisodeAttachment: { findMany: jest.Mock };
  };
  let accessMock: { assertOwnershipOrSharedAccess: jest.Mock };
  let storageMock: { getSignedUrl: jest.Mock };

  const careEpisodeId = 'ce-1';
  const vehicleId = 'v-1';
  const workshopId = 'w-1';
  const otherWorkshopId = 'w-2';
  const userId = 'user-1';
  const memberId = 'm-1';

  const personalCtx: CurrentContext = { type: 'PERSONAL', userId };
  const workshopCtx: CurrentContext = {
    type: 'WORKSHOP',
    userId,
    workshopId,
    memberId,
    roleId: 'r-1',
  };
  const user: AuthenticatedUser = { id: userId, email: 'u@test.com' };

  function baseEpisode(overrides: Record<string, unknown> = {}) {
    return {
      id: careEpisodeId,
      vehicleId,
      status: 'open',
      source: 'workshop',
      verification: null,
      title: 'Cambio de aceite',
      serviceDate: new Date('2026-09-10T10:00:00.000Z'),
      workshopId,
      workshopName: null,
      mileageIn: 12345,
      mileageOut: null,
      mileageOutUnreadable: false,
      mileageOutUnreadableReason: null,
      closeNotes: null,
      serviceTypes: [],
      customerComplaint: 'Ruido al frenar',
      customerNotes: 'Comentario del cliente',
      internalNotes: 'Nota interna del taller',
      checkedInAt: new Date('2026-09-10T09:00:00.000Z'),
      closedAt: null,
      createdAt: new Date('2026-09-10T09:00:00.000Z'),
      vehicle: {
        id: vehicleId,
        licensePlate: 'ABC123',
        manufactureYear: 2019,
        version: {
          name: 'Limited 2.0 Sport',
          model: { name: 'Corolla', brand: { name: 'Toyota' } },
        },
      },
      workshop: { name: 'Taller Test' },
      ...overrides,
    };
  }

  function baseAttachment(overrides: Record<string, unknown> = {}) {
    return {
      id: 'att-1',
      key: `care-episodes/${careEpisodeId}/a.webp`,
      originalName: 'antes.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024,
      caption: null,
      phase: 'before',
      uploadedByMemberId: memberId,
      uploadedByUserId: null,
      createdAt: new Date('2026-09-10T10:01:00.000Z'),
      removedAt: null,
      ...overrides,
    };
  }

  const VIEWER_PERMISSIONS = [
    'care-episode.detail.read',
    'care-episode.verify',
    'care-episode.attach',
    'care-episode.close',
  ];

  /** Miembro activo con el rol configurable del viewer (Fase C). */
  function activeMember(permissions: string[] = VIEWER_PERMISSIONS) {
    return {
      workshopId,
      status: 'active',
      role: {
        code: 'owner',
        permissions: permissions.map((code) => ({ permission: { code } })),
      },
    };
  }

  beforeEach(() => {
    prismaMock = {
      careEpisode: { findUnique: jest.fn() },
      workshopMember: { findUnique: jest.fn() },
      vehicleOwnership: { findFirst: jest.fn() },
      careEpisodeAttachment: { findMany: jest.fn() },
    };
    accessMock = { assertOwnershipOrSharedAccess: jest.fn() };
    storageMock = { getSignedUrl: jest.fn() };
    // Default: vehículo sin titular. Cada test que necesite titularidad lo
    // sobreescribe (mismo mock que usa `resolveProjection` en PERSONAL).
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
    handler = new GetCareEpisodeHandler(
      prismaMock as any,
      accessMock as unknown as VehicleAccessService,
      storageMock as any,
    );
  });

  // ──────────────────────────────────────────────────────
  // Existencia y 404
  // ──────────────────────────────────────────────────────

  it('404 cuando el episodio no existe', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(careEpisodeId, user, personalCtx, false),
    ).rejects.toThrow(NotFoundException);
  });

  // ──────────────────────────────────────────────────────
  // Rechazo (RF-9 / D-202): campos SOLO en el detalle
  // ──────────────────────────────────────────────────────

  it('expone rejectedAt/rejectedByMemberId/rejectionReason cuando el registro está rechazado', async () => {
    const rejectedAt = new Date('2026-11-13T12:00:00.000Z');
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({
        source: 'owner',
        verification: 'rejected',
        rejectedAt,
        rejectedByMemberId: 'm-9',
        rejectionReason: 'No coincide el kilometraje',
      }),
    );
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(
      careEpisodeId,
      user,
      personalCtx,
      false,
    );

    expect(result.verification).toBe('rejected');
    expect(result.rejectedAt).toEqual(rejectedAt);
    expect(result.rejectedByMemberId).toBe('m-9');
    expect(result.rejectionReason).toBe('No coincide el kilometraje');
  });

  it('campos de rechazo null en un episodio no rechazado', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(
      careEpisodeId,
      user,
      personalCtx,
      false,
    );

    expect(result.rejectedAt).toBeNull();
    expect(result.rejectedByMemberId).toBeNull();
    expect(result.rejectionReason).toBeNull();
  });

  // ──────────────────────────────────────────────────────
  // Proyección PERSONAL
  // ──────────────────────────────────────────────────────

  it('dueño vigente: ve customerComplaint pero NO internalNotes', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, personalCtx, false);

    expect(result.customerComplaint).toBe('Ruido al frenar');
    expect(result.internalNotes).toBeNull();
    expect(result.customerNotes).toBe('Comentario del cliente');
  });

  it('shared access: NO ve customerComplaint ni internalNotes (neutral)', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, personalCtx, false);

    expect(result.customerComplaint).toBeNull();
    expect(result.internalNotes).toBeNull();
  });

  it('PERSONAL sin acceso (403 del service) → 404 sin revelar existencia', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockRejectedValue(
      new ForbiddenException('no access'),
    );

    await expect(
      handler.execute(careEpisodeId, user, personalCtx, false),
    ).rejects.toThrow(NotFoundException);
  });

  // ──────────────────────────────────────────────────────
  // Proyección WORKSHOP
  // ──────────────────────────────────────────────────────

  it('taller del episodio: ve customerComplaint E internalNotes (membresía activa)', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.customerComplaint).toBe('Ruido al frenar');
    expect(result.internalNotes).toBe('Nota interna del taller');
    expect(result.workshopName).toBe('Taller Test');
  });

  it('taller de OTRO episodio → 404 (no revelar existencia)', async () => {
    const otherCtx: CurrentContext = {
      type: 'WORKSHOP',
      userId,
      workshopId: otherWorkshopId,
      memberId: 'm-2',
      roleId: 'r-1',
    };
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());

    await expect(
      handler.execute(careEpisodeId, user, otherCtx, false),
    ).rejects.toThrow(NotFoundException);
    expect(prismaMock.workshopMember.findUnique).not.toHaveBeenCalled();
  });

  it('WORKSHOP del episodio pero miembro inactivo → 404', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    prismaMock.workshopMember.findUnique.mockResolvedValue({
      workshopId,
      status: 'inactive',
    });

    await expect(
      handler.execute(careEpisodeId, user, workshopCtx, false),
    ).rejects.toThrow(NotFoundException);
  });

  it('empleado (solo detail.read): proyección limitada — sin notas internas, cierre ni rechazo', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({
        status: 'delivered',
        verification: 'rejected',
        rejectedAt: new Date('2026-09-11T12:00:00.000Z'),
        rejectedByMemberId: 'm-9',
        rejectionReason: 'Motivo interno',
        mileageOut: 12390,
        closeNotes: 'Cierre técnico',
      }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      activeMember(['care-episode.detail.read']),
    );
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.customerComplaint).toBe('Ruido al frenar');
    expect(result.customerNotes).toBeNull();
    expect(result.internalNotes).toBeNull();
    expect(result.closeNotes).toBeNull();
    expect(result.mileageOut).toBeNull();
    expect(result.rejectionReason).toBeNull();
    expect(result.rejectedByMemberId).toBeNull();
    expect(result.status).toBe('delivered');
  });

  it('rol personalizado con verify/close/attach conserva la proyección completa', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({ closeNotes: 'Cierre técnico' }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      activeMember([
        'care-episode.detail.read',
        'care-episode.verify',
        'care-episode.close',
        'care-episode.attach',
      ]),
    );
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.internalNotes).toBe('Nota interna del taller');
    expect(result.customerNotes).toBe('Comentario del cliente');
    expect(result.closeNotes).toBe('Cierre técnico');
  });

  // ──────────────────────────────────────────────────────
  // serviceDate — fecha calendario (B-TZ-5 / D-TZ-4)
  // ──────────────────────────────────────────────────────

  it('expone serviceDate como YYYY-MM-DD y conserva checkedInAt/createdAt como instantes ISO', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, personalCtx, false);

    // Mismo payload, dos semánticas: fecha calendario vs instante.
    const json = JSON.parse(JSON.stringify(result));
    expect(json.serviceDate).toBe('2026-09-10');
    expect(json.serviceDate).toHaveLength(10);
    expect(json.serviceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(json.checkedInAt).toContain('T');
    expect(json.checkedInAt.endsWith('Z')).toBe(true);
    expect(json.createdAt).toContain('T');
    expect(json.createdAt.endsWith('Z')).toBe(true);
  });

  it('serviceDate null (episodio de taller sin fecha calendario) → null', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({ serviceDate: null }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.serviceDate).toBeNull();
  });

  it('serviceDate corrupta en DB (Invalid Date) → null, no 500', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({ serviceDate: new Date(NaN) }),
    );
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, personalCtx, false);

    expect(result.serviceDate).toBeNull();
  });

  // ──────────────────────────────────────────────────────
  // Cierre (B-3): egreso, notas y tipos prellenables
  // ──────────────────────────────────────────────────────

  it('episodio cerrado: expone egreso, closeNotes y tipos resueltos', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({
        status: 'delivered',
        closedAt: new Date('2026-09-12T15:00:00.000Z'),
        mileageOut: 12390,
        closeNotes: 'Tablero reemplazado',
        serviceTypes: [
          {
            serviceTypeId: 'st-1',
            customLabel: null,
            serviceType: { code: 'oil_change', name: 'Cambio de aceite' },
          },
          {
            serviceTypeId: null,
            customLabel: 'Revisión de GNC',
            serviceType: null,
          },
        ],
      }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.mileageOut).toBe(12390);
    expect(result.mileageOutUnreadable).toBe(false);
    expect(result.closeNotes).toBe('Tablero reemplazado');
    expect(result.serviceTypes).toEqual([
      {
        serviceTypeId: 'st-1',
        code: 'oil_change',
        name: 'Cambio de aceite',
        customLabel: null,
      },
      {
        serviceTypeId: null,
        code: null,
        name: null,
        customLabel: 'Revisión de GNC',
      },
    ]);
  });

  it('episodio con egreso no legible: expone flag y motivo', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({
        status: 'delivered',
        mileageOut: null,
        mileageOutUnreadable: true,
        mileageOutUnreadableReason: 'Tablero sin funcionar',
      }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.mileageOut).toBeNull();
    expect(result.mileageOutUnreadable).toBe(true);
    expect(result.mileageOutUnreadableReason).toBe('Tablero sin funcionar');
  });

  // ──────────────────────────────────────────────────────
  // Titularidad vigente (D-TL-VC-9 regla 2 / §2.6 reclamos)
  // ──────────────────────────────────────────────────────

  it('vehículo con titular activo → vehicle.hasActiveOwner = true (caso verificación de episodio owner)', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(
      baseEpisode({ source: 'owner' }),
    );
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.vehicle.hasActiveOwner).toBe(true);
  });

  it('vehículo sin titular (alta desde taller) → vehicle.hasActiveOwner = false', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    const result = await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(result.vehicle.hasActiveOwner).toBe(false);
  });

  it('hasActiveOwner usa el mismo predicado que el alta de invite (primario activo, excluye co_owner)', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    prismaMock.workshopMember.findUnique.mockResolvedValue(activeMember());
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([]);

    await handler.execute(careEpisodeId, user, workshopCtx, false);

    expect(prismaMock.vehicleOwnership.findFirst).toHaveBeenCalledWith({
      where: {
        vehicleId,
        endsAt: null,
        type: { not: 'co_owner' },
      },
      select: { id: true },
    });
  });

  // ──────────────────────────────────────────────────────
  // ?signed=true — firma SOLO activos
  // ──────────────────────────────────────────────────────

  it('?signed=true firma solo adjuntos activos; removidos sin url', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([
      baseAttachment(),
      baseAttachment({
        id: 'att-2',
        key: `care-episodes/${careEpisodeId}/b.webp`,
        phase: 'after',
        removedAt: new Date('2026-09-11T10:00:00.000Z'),
        removedByUserId: userId,
      }),
    ]);
    storageMock.getSignedUrl.mockResolvedValue('https://signed/url');

    const result = await handler.execute(careEpisodeId, user, personalCtx, true);

    // Solo el activo fue firmado.
    expect(result.attachments.before[0]).toMatchObject({
      id: 'att-1',
      removed: false,
      url: 'https://signed/url',
    });
    expect(result.attachments.before[0].expiresAt).toBeInstanceOf(Date);
    // Agrupación por fase → 'after' contiene el removido (tombstone visible).
    expect(result.attachments.after[0]).toMatchObject({
      id: 'att-2',
      removed: true,
    });
    expect(result.attachments.after[0].url).toBeUndefined();
    expect(result.attachments.after[0].expiresAt).toBeUndefined();
    expect(storageMock.getSignedUrl).toHaveBeenCalledTimes(1);
    expect(storageMock.getSignedUrl).toHaveBeenCalledWith(
      `care-episodes/${careEpisodeId}/a.webp`,
    );
    // attachmentCount cuenta SOLO activos.
    expect(result.attachmentCount).toBe(1);
  });

  it('sin ?signed=true no firma ningún adjunto', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    accessMock.assertOwnershipOrSharedAccess.mockResolvedValue(undefined);
    prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'o-1' });
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([
      baseAttachment(),
    ]);

    const result = await handler.execute(careEpisodeId, user, personalCtx, false);

    expect(result.attachments.before[0].url).toBeUndefined();
    expect(storageMock.getSignedUrl).not.toHaveBeenCalled();
  });

  it('WORKSHOP sin care-episode.attach: ?signed=true NO firma (Fase C)', async () => {
    prismaMock.careEpisode.findUnique.mockResolvedValue(baseEpisode());
    prismaMock.workshopMember.findUnique.mockResolvedValue(
      activeMember(['care-episode.detail.read']),
    );
    prismaMock.careEpisodeAttachment.findMany.mockResolvedValue([
      baseAttachment(),
    ]);
    storageMock.getSignedUrl.mockResolvedValue('https://signed/url');

    const result = await handler.execute(careEpisodeId, user, workshopCtx, true);

    expect(result.attachments.before[0].url).toBeUndefined();
    expect(storageMock.getSignedUrl).not.toHaveBeenCalled();
  });
});
