// uuid@14 es ESM-only; se mockea antes de importar (el controller transita
// handlers → StorageR2Service) — patrón consistente con vehicles.controller.spec.ts.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CareEpisodesController } from './care-episodes.controller';
import { PERMISSIONS_KEY } from '../../../common/decorators/permissions.decorator';
import { CONDITIONAL_PERMISSIONS_KEY } from '../../../common/decorators/conditional-permissions.decorator';
import { ConditionalPermissionsGuard } from '../../../common/guards/conditional-permissions.guard';
import { ContextGuard } from '../../../common/context/guards/context.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { WorkshopOnlyGuard } from '../../../common/guards/workshop-only.guard';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';

/**
 * CareEpisodesController — F-020 guard matrix.
 *
 *   POST /care-episodes (create):
 *     class  — JwtAuthGuard + ContextGuard (authenticated + resolved context)
 *     method — WorkshopOnlyGuard BEFORE PermissionsGuard + @Permissions('care-episode.create')
 *              (WorkshopOnly first prevents the PermissionsGuard super_admin
 *              bypass from being reached from PERSONAL — D-024 A2 pattern,
 *              applied verbatim to care-episode creation per spec §6.)
 *
 *   GET /care-episodes/lookup (find vehicle by plate):
 *     class  — JwtAuthGuard + ContextGuard
 *     method — WorkshopOnlyGuard + ThrottlerGuard (no PermissionsGuard:
 *              lookup does not need the permission, only WORKSHOP context +
 *              rate limiting to prevent plate enumeration — spec §6.2)
 *
 *   GET /care-episodes (F-023 list + D-213 primaryPhoto opt-in):
 *     class  — JwtAuthGuard + ContextGuard
 *     method — WorkshopOnlyGuard BEFORE PermissionsGuard +
 *              @Permissions('care-episode.list'); ?signed=true se reenvía
 *              al handler (autoridad = episodio del workshop, NO /vehicles/*).
 */
describe('CareEpisodesController — F-020 guard matrix', () => {
  const classGuards = Reflect.getMetadata(
    GUARDS_METADATA,
    CareEpisodesController,
  ) as Function[] | undefined;

  function methodGuards(method: string): Function[] {
    const target = (
      CareEpisodesController.prototype as Record<string, unknown>
    )[method] as object | undefined;
    return target
      ? ((Reflect.getMetadata(GUARDS_METADATA, target) ?? []) as Function[])
      : [];
  }

  function permissionsFor(method: string): string[] | undefined {
    const target = (
      CareEpisodesController.prototype as Record<string, unknown>
    )[method] as object | undefined;
    return target
      ? (Reflect.getMetadata(PERMISSIONS_KEY, target) as string[] | undefined)
      : undefined;
  }

  function conditionalPermissionsFor(method: string):
    | { contextType: string; permissions: string[] }
    | undefined {
    const target = (
      CareEpisodesController.prototype as Record<string, unknown>
    )[method] as object | undefined;
    return target
      ? (Reflect.getMetadata(
          CONDITIONAL_PERMISSIONS_KEY,
          target,
        ) as { contextType: string; permissions: string[] } | undefined)
      : undefined;
  }

  // ──────────────────────────────────────────────────────
  // Class-level guards
  // ──────────────────────────────────────────────────────

  it('applies JwtAuthGuard + ContextGuard at class level (all endpoints)', () => {
    expect(classGuards).toContain(JwtAuthGuard);
    expect(classGuards).toContain(ContextGuard);
  });

  // ──────────────────────────────────────────────────────
  // POST create
  // ──────────────────────────────────────────────────────

  it('POST create carries @Permissions(care-episode.create)', () => {
    expect(permissionsFor('create')).toEqual(['care-episode.create']);
  });

  it('POST create carries PermissionsGuard', () => {
    expect(methodGuards('create')).toContain(PermissionsGuard);
  });

  it('POST create carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass from PERSONAL)', () => {
    const guards = methodGuards('create');
    expect(guards).toContain(WorkshopOnlyGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  // ──────────────────────────────────────────────────────
  // GET lookup
  // ──────────────────────────────────────────────────────

  it('GET lookup carries WorkshopOnlyGuard (WORKSHOP context required)', () => {
    expect(methodGuards('lookup')).toContain(WorkshopOnlyGuard);
  });

  it('GET lookup carries ThrottlerGuard but NOT PermissionsGuard (no permission, rate limit only)', () => {
    const guards = methodGuards('lookup');
    expect(guards).toContain(ThrottlerGuard);
    expect(guards).not.toContain(PermissionsGuard);
  });

  // ──────────────────────────────────────────────────────
  // POST owner (RF-1)
  // ──────────────────────────────────────────────────────

  it('POST owner carries ThrottlerGuard but NOT WorkshopOnlyGuard nor PermissionsGuard (PERSONAL context, ownership enforced by handler)', () => {
    const guards = methodGuards('createOwner');
    expect(guards).toContain(ThrottlerGuard);
    expect(guards).not.toContain(WorkshopOnlyGuard);
    expect(guards).not.toContain(PermissionsGuard);
  });

  it('POST owner has NO permission requirement', () => {
    expect(permissionsFor('createOwner')).toBeUndefined();
  });

  it('POST owner is decorated with a multipart interceptor (S6 dual route: FilesInterceptor), without touching guards/permissions', () => {
    const target = (
      CareEpisodesController.prototype as Record<string, unknown>
    )['createOwner'] as object | undefined;
    const interceptors = target
      ? (Reflect.getMetadata(INTERCEPTORS_METADATA, target) ?? [])
      : [];
    // El interceptor acepta JSON (multer ignora no-multipart) y agrega
    // el parseo multipart/form-data del campo `files` — la ruta es DUAL.
    expect(interceptors.length).toBeGreaterThan(0);
  });

  // ──────────────────────────────────────────────────────
  // GET verifications (RF-4)
  // ──────────────────────────────────────────────────────

  it('GET verifications carries @Permissions(care-episode.verify)', () => {
    expect(permissionsFor('listVerifications')).toEqual([
      'care-episode.verify',
    ]);
  });

  it('GET verifications carries WorkshopOnlyGuard BEFORE PermissionsGuard', () => {
    const guards = methodGuards('listVerifications');
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  // ──────────────────────────────────────────────────────
  // GET /care-episodes (F-023 listado + D-213 miniatura)
  // ──────────────────────────────────────────────────────

  it('GET list carries @Permissions(care-episode.list)', () => {
    expect(permissionsFor('list')).toEqual(['care-episode.list']);
  });

  it('GET list carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass)', () => {
    const guards = methodGuards('list');
    expect(guards).toContain(WorkshopOnlyGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  it('GET list reenvía signed=true al handler (D-213, opt-in)', async () => {
    const listHandler = {
      execute: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    };
    const ctx = {
      type: 'WORKSHOP',
      userId: 'user-1',
      workshopId: 'w-1',
      memberId: 'member-1',
      roleId: 'role-1',
    } as const;
    const fakeController = {
      listCareEpisodesHandler: listHandler,
      permissionResolver: {
        resolve: jest.fn().mockResolvedValue({
          systemRoles: [],
          permissions: new Set([
            'care-episode.detail.read',
            'care-episode.attach',
          ]),
        }),
      },
    };

    await CareEpisodesController.prototype.list.call(
      fakeController,
      { id: 'user-1', email: 'u@test.com' },
      ctx,
      '1',
      '5',
      'ABC',
      'true',
    );

    expect(listHandler.execute).toHaveBeenCalledWith({
      workshopId: 'w-1',
      page: 1,
      limit: 5,
      q: 'ABC',
      signed: true,
    });
  });

  it('GET list sin signed (o con valor distinto de "true") NO pide firma', async () => {
    const listHandler = {
      execute: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    };
    const ctx = {
      type: 'WORKSHOP',
      userId: 'user-1',
      workshopId: 'w-1',
      memberId: 'member-1',
      roleId: 'role-1',
    } as const;
    const fakeController = {
      listCareEpisodesHandler: listHandler,
      permissionResolver: { resolve: jest.fn() },
    };

    for (const signed of [undefined, 'false', 'TRUE']) {
      await CareEpisodesController.prototype.list.call(
        fakeController,
        { id: 'user-1', email: 'u@test.com' },
        ctx,
        undefined,
        undefined,
        undefined,
        signed,
      );
    }
    expect(fakeController.permissionResolver.resolve).not.toHaveBeenCalled();

    expect(listHandler.execute).toHaveBeenCalledTimes(3);
    const calls = listHandler.execute.mock.calls as unknown[][];
    for (const call of calls) {
      expect(call[0]).toEqual({
        workshopId: 'w-1',
        page: undefined,
        limit: undefined,
        q: undefined,
        signed: false,
      });
    }
  });

  it('GET list con signed=true pero sin permiso de evidencia NO firma (Fase C)', async () => {
    const listHandler = {
      execute: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    };
    const ctx = {
      type: 'WORKSHOP',
      userId: 'user-1',
      workshopId: 'w-1',
      memberId: 'member-1',
      roleId: 'role-1',
    } as const;
    const fakeController = {
      listCareEpisodesHandler: listHandler,
      permissionResolver: {
        resolve: jest.fn().mockResolvedValue({
          systemRoles: [],
          permissions: new Set(['care-episode.list', 'care-episode.detail.read']),
        }),
      },
    };

    await CareEpisodesController.prototype.list.call(
      fakeController,
      { id: 'user-1', email: 'u@test.com' },
      ctx,
      undefined,
      undefined,
      undefined,
      'true',
    );

    expect(listHandler.execute).toHaveBeenCalledWith(
      expect.objectContaining({ signed: false }),
    );
  });

  // ──────────────────────────────────────────────────────
  // POST :id/verify (RF-5)
  // ──────────────────────────────────────────────────────

  it('POST verify carries @Permissions(care-episode.verify)', () => {
    expect(permissionsFor('verify')).toEqual(['care-episode.verify']);
  });

  it('POST verify carries WorkshopOnlyGuard BEFORE PermissionsGuard', () => {
    const guards = methodGuards('verify');
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  // ──────────────────────────────────────────────────────
  // POST :id/reject (RF-9 — rechazo del registro del propietario)
  // ──────────────────────────────────────────────────────

  it('POST reject REUSES @Permissions(care-episode.verify) (D-067, sin cambios de seed)', () => {
    expect(permissionsFor('reject')).toEqual(['care-episode.verify']);
  });

  it('POST reject carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass from PERSONAL)', () => {
    const guards = methodGuards('reject');
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  it('POST reject is explicitly @HttpCode(200) (el default de POST sería 201)', () => {
    const target = (
      CareEpisodesController.prototype as unknown as Record<string, unknown>
    )['reject'] as object | undefined;
    expect(target).toBeDefined();
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, target as object)).toBe(200);
  });

  // ──────────────────────────────────────────────────────
  // POST :id/close (B-3 — cierre de atención)
  // ──────────────────────────────────────────────────────

  it('POST close carries @Permissions(care-episode.close)', () => {
    expect(permissionsFor('close')).toEqual(['care-episode.close']);
  });

  it('POST close carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass from PERSONAL)', () => {
    const guards = methodGuards('close');
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  // ──────────────────────────────────────────────────────
  // GET :id (S1 — detail con proyección por actor)
  // ──────────────────────────────────────────────────────

  it('GET :id (getDetail) carries ConditionalPermissionsGuard but NOT WorkshopOnlyGuard/PermissionsGuard', () => {
    const guards = methodGuards('getDetail');
    expect(guards).toContain(ConditionalPermissionsGuard);
    expect(guards).not.toContain(WorkshopOnlyGuard);
    expect(guards).not.toContain(PermissionsGuard);
  });

  it('GET :id (getDetail) requires care-episode.detail.read ONLY in WORKSHOP context', () => {
    expect(permissionsFor('getDetail')).toBeUndefined();
    expect(conditionalPermissionsFor('getDetail')).toEqual({
      contextType: 'WORKSHOP',
      permissions: ['care-episode.detail.read'],
    });
  });

  // ──────────────────────────────────────────────────────
  // POST :id/attachments (S4 — attach-after del taller)
  // ──────────────────────────────────────────────────────

  it('POST attachments carries @Permissions(care-episode.attach)', () => {
    expect(permissionsFor('attach')).toEqual(['care-episode.attach']);
  });

  it('POST attachments carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass from PERSONAL)', () => {
    const guards = methodGuards('attach');
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  // ──────────────────────────────────────────────────────
  // DELETE :id/attachments/:attachmentId (S5 — void auditado)
  // ──────────────────────────────────────────────────────

  it('DELETE attachments has NO permission requirement (gates en handler)', () => {
    expect(permissionsFor('removeAttachment')).toBeUndefined();
  });

  it('DELETE attachments has NO WorkshopOnlyGuard (PERSONAL ctx puede remover)', () => {
    const guards = methodGuards('removeAttachment');
    expect(guards).not.toContain(WorkshopOnlyGuard);
    expect(guards).not.toContain(PermissionsGuard);
  });

  // ──────────────────────────────────────────────────────
  // POST check-in (B-2 — check-in unificado)
  // ──────────────────────────────────────────────────────

  it('POST check-in carries @Permissions(care-episode.create) (mismo permiso que el alta)', () => {
    expect(permissionsFor('checkIn')).toEqual(['care-episode.create']);
  });

  it('POST check-in carries WorkshopOnlyGuard BEFORE PermissionsGuard (no super_admin bypass from PERSONAL)', () => {
    const guards = methodGuards('checkIn');
    expect(guards).toContain(WorkshopOnlyGuard);
    expect(guards).toContain(PermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(PermissionsGuard),
    );
  });

  it('POST check-in is decorated with a multipart interceptor (D-163 dual route: FilesInterceptor), sin tocar guards/permissions', () => {
    const target = (
      CareEpisodesController.prototype as Record<string, unknown>
    )['checkIn'] as object | undefined;
    const interceptors = target
      ? ((Reflect.getMetadata(INTERCEPTORS_METADATA, target) ??
          []) as unknown[])
      : [];
    // El interceptor acepta JSON (multer ignora no-multipart) y agrega el
    // parseo multipart del campo `files` (foto del tablero, D-163).
    expect(interceptors.length).toBeGreaterThan(0);
  });

  // ──────────────────────────────────────────────────────
  // GET service-types (B-2 — catálogo del check-in)
  // ──────────────────────────────────────────────────────

  it('GET service-types carries WorkshopOnlyGuard (WORKSHOP context required)', () => {
    expect(methodGuards('listServiceTypes')).toContain(WorkshopOnlyGuard);
  });

  it('GET service-types has NO permission requirement (lectura de catálogo)', () => {
    expect(permissionsFor('listServiceTypes')).toBeUndefined();
  });

  it('GET service-types has NO ThrottlerGuard (no es enumeración de placas)', () => {
    expect(methodGuards('listServiceTypes')).not.toContain(ThrottlerGuard);
  });

  // ──────────────────────────────────────────────────────
  // Route ordering (F-012)
  // ──────────────────────────────────────────────────────

  describe('route ordering (F-012)', () => {
    const methodOrder = Object.getOwnPropertyNames(
      CareEpisodesController.prototype,
    ).filter((name) => name !== 'constructor');

    it('declares static GET routes (lookup, verifications) BEFORE GET :id (getDetail)', () => {
      expect(methodOrder.indexOf('lookup')).toBeLessThan(
        methodOrder.indexOf('getDetail'),
      );
      expect(methodOrder.indexOf('listVerifications')).toBeLessThan(
        methodOrder.indexOf('getDetail'),
      );
    });

    it('declares POST owner (static) BEFORE dynamic POST :id/attachments', () => {
      expect(methodOrder.indexOf('createOwner')).toBeLessThan(
        methodOrder.indexOf('attach'),
      );
    });

    it('declares GET service-types (static) BEFORE GET :id (getDetail)', () => {
      expect(methodOrder.indexOf('listServiceTypes')).toBeLessThan(
        methodOrder.indexOf('getDetail'),
      );
    });

    it('declares POST check-in (static) BEFORE dynamic POST :id/attachments', () => {
      expect(methodOrder.indexOf('checkIn')).toBeLessThan(
        methodOrder.indexOf('attach'),
      );
    });
  });
});
