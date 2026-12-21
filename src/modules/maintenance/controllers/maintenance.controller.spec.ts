import { ForbiddenException, ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MaintenanceController } from './maintenance.controller';
import { PERMISSIONS_KEY } from '../../../common/decorators/permissions.decorator';
import { CONDITIONAL_PERMISSIONS_KEY } from '../../../common/decorators/conditional-permissions.decorator';
import { ConditionalPermissionsGuard } from '../../../common/guards/conditional-permissions.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { WorkshopOnlyGuard } from '../../../common/guards/workshop-only.guard';
import { EstimateStatusPermissionsGuard } from '../guards/estimate-status-permissions.guard';

/**
 * Maintenance write endpoints — D-024 Amendment 2 (Opción A).
 *
 * Maintenance writes (create, update, cancel, convert, items, approve) are
 * WORKSHOP-only by design:
 *
 *   PermissionsGuard + @Permissions(...) already denies PERSONAL for regular
 *   users (workshop permissions are only loaded inside a WORKSHOP context).
 *
 *   WorkshopOnlyGuard closes the super_admin escape: the unconditional
 *   super_admin bypass in PermissionsGuard must not allow maintenance writes
 *   from PERSONAL. WorkshopOnlyGuard runs first and denies any context that is
 *   not WORKSHOP (PERSONAL, PLATFORM, missing), regardless of system role.
 *
 * Read endpoints (list/get/history) intentionally do NOT carry
 * WorkshopOnlyGuard: the owner in PERSONAL keeps read access with
 * ownership/access validation via VehicleAccessService.
 */
describe('MaintenanceController — D-024 A2 (Opción A): maintenance writes are WORKSHOP-only', () => {
  const controller = MaintenanceController as unknown as {
    prototype: Record<string, unknown>;
  };

  function permissionsFor(method: string): string[] | undefined {
    const target = controller.prototype[method];
    return (target as Function | undefined) !== undefined
      ? (Reflect.getMetadata(PERMISSIONS_KEY, target as object) as
          string[] | undefined)
      : undefined;
  }

  function guardsFor(method: string): Function[] | undefined {
    const target = controller.prototype[method];
    return (target as Function | undefined) !== undefined
      ? (Reflect.getMetadata(GUARDS_METADATA, target as object) as
          Function[] | undefined)
      : undefined;
  }

  function conditionalPermissionsFor(method: string):
    | { contextType: string; permissions: string[] }
    | undefined {
    const target = controller.prototype[method];
    return (target as Function | undefined) !== undefined
      ? (Reflect.getMetadata(
          CONDITIONAL_PERMISSIONS_KEY,
          target as object,
        ) as { contextType: string; permissions: string[] } | undefined)
      : undefined;
  }

  // ──────────────────────────────────────────────────────────
  // Write endpoints (must be WORKSHOP-only)
  // ──────────────────────────────────────────────────────────

  const writeEndpoints: Array<[string, string]> = [
    ['createAppointment', 'appointment.create'],
    ['createWorkOrder', 'workorder.create'],
    ['createServiceRecord', 'service-record.create'],
    ['createEstimate', 'estimate.create'],
    ['updateAppointment', 'appointment.update'],
    ['cancelAppointment', 'appointment.cancel'],
    ['updateWorkOrderStatus', 'workorder.close'],
    ['addWorkOrderItem', 'workorder.item.add'],
    ['convertEstimate', 'estimate.convert'],
  ];

  it.each(writeEndpoints)(
    '%s carries @Permissions(%s)',
    (method, permission) => {
      expect(permissionsFor(method)).toEqual([permission]);
    },
  );

  it.each(writeEndpoints.map(([method]) => method))(
    '%s carries WorkshopOnlyGuard (denies PERSONAL/PLATFORM, even super_admin)',
    (method) => {
      const guards = guardsFor(method) ?? [];
      expect(guards).toContain(WorkshopOnlyGuard);
      // WorkshopOnlyGuard must be applied BEFORE PermissionsGuard so the
      // super_admin bypass in PermissionsGuard cannot be reached from PERSONAL.
      expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
        guards.indexOf(PermissionsGuard),
      );
    },
  );

  it.each(writeEndpoints.map(([method]) => method))(
    '%s carries PermissionsGuard (workshop permission enforcement)',
    (method) => {
      expect(guardsFor(method) ?? []).toContain(PermissionsGuard);
    },
  );

  // ──────────────────────────────────────────────────────────
  // Read endpoints (must remain reachable from PERSONAL)
  // ──────────────────────────────────────────────────────────

  const readEndpoints = [
    'listAppointments',
    'listWorkOrders',
    'getAppointment',
    'getWorkOrder',
    'getVehicleServiceHistory',
  ];

  it.each(readEndpoints)(
    '%s does NOT carry WorkshopOnlyGuard (owner in PERSONAL keeps read access)',
    (method) => {
      const guards = guardsFor(method) ?? [];
      expect(guards).not.toContain(WorkshopOnlyGuard);
    },
  );

  it.each(readEndpoints)(
    '%s does NOT carry PermissionsGuard (read access is ownership/access-based)',
    (method) => {
      const guards = guardsFor(method) ?? [];
      expect(guards).not.toContain(PermissionsGuard);
    },
  );

  // Fase B3: permisos de lectura SOLO en WORKSHOP; PERSONAL/DEALERSHIP siguen
  // autorizando en el handler con ownership/access/titularidad.
  const conditionalReads: Array<[string, string]> = [
    ['listAppointments', 'appointment.list'],
    ['listWorkOrders', 'workorder.list'],
    ['getAppointment', 'appointment.read'],
    ['getWorkOrder', 'workorder.read'],
    ['getVehicleServiceHistory', 'history.view'],
  ];

  it.each(conditionalReads)(
    '%s carries ConditionalPermissionsGuard only for WORKSHOP (%s)',
    (method, permission) => {
      expect(guardsFor(method) ?? []).toContain(ConditionalPermissionsGuard);
      expect(conditionalPermissionsFor(method)).toEqual({
        contextType: 'WORKSHOP',
        permissions: [permission],
      });
    },
  );

  // ──────────────────────────────────────────────────────────
  // Estimate status (PR E / D-9)
  // ──────────────────────────────────────────────────────────

  it('updateEstimateStatus carries WorkshopOnlyGuard BEFORE EstimateStatusPermissionsGuard', () => {
    const guards = guardsFor('updateEstimateStatus') ?? [];
    expect(guards).toContain(WorkshopOnlyGuard);
    expect(guards).toContain(EstimateStatusPermissionsGuard);
    expect(guards.indexOf(WorkshopOnlyGuard)).toBeLessThan(
      guards.indexOf(EstimateStatusPermissionsGuard),
    );
    expect(guards).not.toContain(PermissionsGuard);
  });

  it('updateEstimateStatus has NO static @Permissions (permission depends on the transition)', () => {
    expect(permissionsFor('updateEstimateStatus')).toBeUndefined();
  });
});

// ──────────────────────────────────────────────────────────
// WorkshopOnlyGuard — behavior unit tests (Opción A matrix)
// ──────────────────────────────────────────────────────────

describe('WorkshopOnlyGuard — D-024 A2 behavior matrix', () => {
  let guard: WorkshopOnlyGuard;

  function makeContext(context: unknown): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ context }),
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    guard = new WorkshopOnlyGuard();
  });

  it('denies owner in PERSONAL context (403 Forbidden)', () => {
    const ctx = makeContext({ type: 'PERSONAL', userId: 'owner-1' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('denies super_admin in PERSONAL context (403 Forbidden)', () => {
    const ctx = makeContext({ type: 'PERSONAL', userId: 'super-admin-1' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('denies PLATFORM context (403 Forbidden)', () => {
    const ctx = makeContext({ type: 'PLATFORM', userId: 'admin-1' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('denies missing/undefined context (403 Forbidden)', () => {
    const ctx = makeContext(undefined);
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows workshop member in WORKSHOP context', () => {
    const ctx = makeContext({
      type: 'WORKSHOP',
      userId: 'mechanic-1',
      workshopId: 'workshop-1',
      memberId: 'member-1',
      roleId: 'role-1',
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────
// F-01 / P0-01 (CRÍTICO) — listados de mantenimiento con scope default-deny
// ──────────────────────────────────────────────────────────

/**
 * Regresión de la fuga cross-tenant (plan 08, P0-01):
 *
 * Antes del fix, en DEALERSHIP/PLATFORM el `ConditionalPermissionsGuard` no
 * exigía nada y el controlador no aplicaba scope: sin `workshopId` el handler
 * consultaba con `where = {}` y devolvía datos de todos los talleres.
 *
 * Matriz: 4 contextos × 2 endpoints (appointments / work-orders).
 * El handler sólo puede ejecutarse con un scope probado (workshopId del
 * contexto, vehicleId con acceso, o plataforma autorizada).
 *
 * E2E pendiente (requiere DB real, plan 08 Anexo B): taller A + taller B +
 * miembro de concesionaria; el miembro no ve filas de A/B; el owner personal
 * sigue viendo su vehículo. Acá se cubre el mismo contrato a nivel unitario.
 */
describe('MaintenanceController — F-01/P0-01: listados con scope default-deny', () => {
  const user = { id: 'user-1', email: 'user@test.com' };

  const personalCtx = { type: 'PERSONAL', userId: user.id };
  const workshopCtx = {
    type: 'WORKSHOP',
    userId: user.id,
    workshopId: 'workshop-A',
    memberId: 'member-A',
    roleId: 'role-A',
  };
  const dealershipCtx = {
    type: 'DEALERSHIP',
    userId: user.id,
    dealershipId: 'dealership-C',
    memberId: 'member-C',
    roleId: 'role-C',
  };
  const platformCtx = { type: 'PLATFORM', userId: user.id };

  interface Harness {
    controller: MaintenanceController;
    vehicleAccess: {
      assertVehicleAccess: jest.Mock;
      assertOwnershipOrSharedAccess: jest.Mock;
    };
    permissionResolver: { resolve: jest.Mock };
    listAppointments: jest.Mock;
    listWorkOrders: jest.Mock;
  }

  function makeHarness(): Harness {
    const vehicleAccess = {
      assertVehicleAccess: jest.fn().mockResolvedValue(undefined),
      assertOwnershipOrSharedAccess: jest.fn().mockResolvedValue(undefined),
    };
    const permissionResolver = {
      resolve: jest.fn().mockResolvedValue({
        systemRoles: [],
        permissions: new Set<string>(),
      }),
    };
    const listAppointments = jest
      .fn()
      .mockResolvedValue({ data: [], meta: {} });
    const listWorkOrders = jest.fn().mockResolvedValue({ data: [], meta: {} });
    const noop = {} as never;

    const controller = new MaintenanceController(
      noop, // prisma
      vehicleAccess as never,
      permissionResolver as never,
      noop, // createAppointmentHandler
      noop, // updateAppointmentHandler
      noop, // cancelAppointmentHandler
      noop, // createWorkOrderHandler
      noop, // updateWorkOrderStatusHandler
      noop, // addWorkOrderItemHandler
      noop, // createServiceRecordHandler
      noop, // createEstimateHandler
      noop, // getAppointmentHandler
      { execute: listAppointments } as never, // listAppointmentsHandler
      noop, // getWorkOrderHandler
      { execute: listWorkOrders } as never, // listWorkOrdersHandler
      noop, // getVehicleServiceHistoryHandler
      noop, // updateEstimateStatusHandler
      noop, // convertEstimateHandler
      noop, // estimateGateService
    );

    return {
      controller,
      vehicleAccess,
      permissionResolver,
      listAppointments,
      listWorkOrders,
    };
  }

  const endpoints = [
    {
      name: 'GET /maintenance/appointments',
      call: (
        controller: MaintenanceController,
        ctx: unknown,
        workshopId?: string,
        vehicleId?: string,
      ) => controller.listAppointments(ctx as never, user as never, workshopId, vehicleId),
      handler: (harness: Harness) => harness.listAppointments,
    },
    {
      name: 'GET /maintenance/work-orders',
      call: (
        controller: MaintenanceController,
        ctx: unknown,
        workshopId?: string,
        vehicleId?: string,
      ) => controller.listWorkOrders(ctx as never, user as never, workshopId, vehicleId),
      handler: (harness: Harness) => harness.listWorkOrders,
    },
  ] as const;

  // ── PERSONAL ──────────────────────────────────────────────

  it.each(endpoints)(
    '$name PERSONAL sin vehicleId → 403 y handler no ejecutado',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await expect(call(harness.controller, personalCtx)).rejects.toThrow(
        ForbiddenException,
      );
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name PERSONAL con workshopId → 403',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await expect(
        call(harness.controller, personalCtx, 'workshop-A', 'vehicle-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name PERSONAL con vehicleId propio → valida acceso y ejecuta con vehicleId',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await call(harness.controller, personalCtx, undefined, 'vehicle-1');

      expect(harness.vehicleAccess.assertVehicleAccess).toHaveBeenCalledWith({
        vehicleId: 'vehicle-1',
        user,
        context: personalCtx,
      });
      expect(handler(harness)).toHaveBeenCalledWith(
        expect.objectContaining({
          workshopId: undefined,
          vehicleId: 'vehicle-1',
        }),
      );
    },
  );

  // ── WORKSHOP ─────────────────────────────────────────────

  it.each(endpoints)(
    '$name WORKSHOP sin workshopId en query → ejecuta con el workshopId del contexto',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await call(harness.controller, workshopCtx);

      expect(handler(harness)).toHaveBeenCalledWith(
        expect.objectContaining({ workshopId: 'workshop-A' }),
      );
    },
  );

  it.each(endpoints)(
    '$name WORKSHOP con workshopId de otro taller → 403',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await expect(
        call(harness.controller, workshopCtx, 'workshop-B'),
      ).rejects.toThrow(ForbiddenException);
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name WORKSHOP con workshopId propio → ejecuta acotado',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await call(harness.controller, workshopCtx, 'workshop-A');

      expect(handler(harness)).toHaveBeenCalledWith(
        expect.objectContaining({ workshopId: 'workshop-A' }),
      );
    },
  );

  // ── DEALERSHIP (regresión crítica: antes llegaba where = {}) ──

  it.each(endpoints)(
    '$name DEALERSHIP sin vehicleId → 403 y handler no ejecutado',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await expect(call(harness.controller, dealershipCtx)).rejects.toThrow(
        ForbiddenException,
      );
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name DEALERSHIP con vehicleId y acceso compartido/titular → ejecuta acotado al vehículo',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await call(harness.controller, dealershipCtx, undefined, 'vehicle-2');

      expect(
        harness.vehicleAccess.assertOwnershipOrSharedAccess,
      ).toHaveBeenCalledWith({
        vehicleId: 'vehicle-2',
        user,
        context: dealershipCtx,
      });
      expect(handler(harness)).toHaveBeenCalledWith(
        expect.objectContaining({ vehicleId: 'vehicle-2' }),
      );
    },
  );

  it.each(endpoints)(
    '$name DEALERSHIP con vehicleId sin acceso → 403 y handler no ejecutado',
    async ({ call, handler }) => {
      const harness = makeHarness();
      harness.vehicleAccess.assertOwnershipOrSharedAccess.mockRejectedValueOnce(
        new ForbiddenException('You do not have access to this vehicle'),
      );

      await expect(
        call(harness.controller, dealershipCtx, undefined, 'vehicle-2'),
      ).rejects.toThrow(ForbiddenException);
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  // ── PLATFORM ────────────────────────────────────────────

  it.each(endpoints)(
    '$name PLATFORM sin super_admin ni permiso admin → 403',
    async ({ call, handler }) => {
      const harness = makeHarness();
      await expect(call(harness.controller, platformCtx)).rejects.toThrow(
        ForbiddenException,
      );
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name PLATFORM con solo admin.dashboard → 403 (no alcanza)',
    async ({ call, handler }) => {
      const harness = makeHarness();
      harness.permissionResolver.resolve.mockResolvedValueOnce({
        systemRoles: [],
        permissions: new Set(['admin.dashboard']),
      });

      await expect(call(harness.controller, platformCtx)).rejects.toThrow(
        ForbiddenException,
      );
      expect(handler(harness)).not.toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name PLATFORM super_admin → ejecuta',
    async ({ call, handler }) => {
      const harness = makeHarness();
      harness.permissionResolver.resolve.mockResolvedValueOnce({
        systemRoles: ['super_admin'],
        permissions: new Set<string>(),
      });

      await call(harness.controller, platformCtx);

      expect(harness.permissionResolver.resolve).toHaveBeenCalledWith(
        user.id,
        {},
      );
      expect(handler(harness)).toHaveBeenCalled();
    },
  );

  it.each(endpoints)(
    '$name PLATFORM con admin.maintenance.list → ejecuta',
    async ({ call, handler }) => {
      const harness = makeHarness();
      harness.permissionResolver.resolve.mockResolvedValueOnce({
        systemRoles: [],
        permissions: new Set(['admin.maintenance.list']),
      });

      await call(harness.controller, platformCtx);

      expect(handler(harness)).toHaveBeenCalled();
    },
  );

  // ── Simulación multi-tenant A / B / concesionaria / personal ──

  it.each(endpoints)(
    '$name multi-tenant: taller A, taller B, concesionaria y owner personal no comparten scope',
    async ({ call, handler }) => {
      const harness = makeHarness();
      const handlerMock = handler(harness);

      const workshopB = {
        type: 'WORKSHOP',
        userId: user.id,
        workshopId: 'workshop-B',
        memberId: 'member-B',
        roleId: 'role-B',
      };

      // Taller A: sólo puede acotar a A.
      await call(harness.controller, workshopCtx);
      expect(handlerMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ workshopId: 'workshop-A' }),
      );

      // Taller B: sólo puede acotar a B (nunca hereda A).
      await call(harness.controller, workshopB);
      expect(handlerMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ workshopId: 'workshop-B' }),
      );

      // Concesionaria sin vehicleId: no ve ni A ni B → 403, sin nueva llamada.
      const callsBeforeDealership = handlerMock.mock.calls.length;
      await expect(call(harness.controller, dealershipCtx)).rejects.toThrow(
        ForbiddenException,
      );
      expect(handlerMock).toHaveBeenCalledTimes(callsBeforeDealership);

      // Concesionaria con vehicleId: acotada al vehículo con acceso.
      await call(harness.controller, dealershipCtx, undefined, 'vehicle-2');
      expect(handlerMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ vehicleId: 'vehicle-2' }),
      );

      // Owner personal: acotado a su propio vehículo.
      await call(harness.controller, personalCtx, undefined, 'vehicle-3');
      expect(handlerMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ vehicleId: 'vehicle-3' }),
      );
    },
  );
});
