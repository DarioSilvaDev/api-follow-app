import { ForbiddenException } from '@nestjs/common';
import { VehicleAccessService } from './vehicle-access.service';
import { SuperAdminService } from './super-admin.service';
import { AuthenticatedUser } from '../types/auth.types';
import { CurrentContext } from '../context/interfaces/current-context.interface';

/**
 * Unit tests for VehicleAccessService — D-024 A1 matrix.
 *
 * Tests:
 * - assertVehicleAccess (full mode):
 *   1. Vehicle not exists → return (no throw)
 *   2. Active ownership → return
 *   3. Active VehicleAccess → return
 *   4. WORKSHOP context + membership + vehicle-workshop association → return
 *   5. WORKSHOP context + membership + NO association → ForbiddenException
 *   6. WORKSHOP context + NO membership → fall through to super_admin check
 *   7. super_admin → return
 *   8. Nothing matches → ForbiddenException
 *   9. UNION legs: appointments/cancelled excluded, work_orders/cancelled excluded,
 *      estimates present (no filter), service_records present (no filter),
 *      care_episodes/cancelled excluded (B-2)
 *
 * - assertOwnershipOrSharedAccess (strict mode):
 *   1. Vehicle not exists → return
 *   2. Active ownership → return
 *   3. Active VehicleAccess → return
 *   4. super_admin → return
 *   5. Nothing matches → ForbiddenException
 */
describe('VehicleAccessService', () => {
  let service: VehicleAccessService;
  let prismaMock: {
    vehicle: { findUnique: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
    vehicleAccess: { findFirst: jest.Mock };
    workshopMember: { findUnique: jest.Mock };
    dealershipMember: { findUnique: jest.Mock };
    systemRole: { findUnique: jest.Mock };
    systemRoleAssignment: { findFirst: jest.Mock };
    $queryRawUnsafe: jest.Mock;
  };

  const mockUser: AuthenticatedUser = {
    id: 'user-1',
    email: 'test@example.com',
  };

  const personalCtx: CurrentContext = {
    type: 'PERSONAL',
    userId: 'user-1',
  };

  const workshopCtx: CurrentContext = {
    type: 'WORKSHOP',
    userId: 'user-1',
    workshopId: 'workshop-1',
    memberId: 'member-1',
    roleId: 'role-1',
  };

  beforeEach(() => {
    prismaMock = {
      vehicle: { findUnique: jest.fn() },
      vehicleOwnership: { findFirst: jest.fn() },
      vehicleAccess: { findFirst: jest.fn() },
      workshopMember: { findUnique: jest.fn() },
      dealershipMember: { findUnique: jest.fn() },
      systemRole: { findUnique: jest.fn() },
      systemRoleAssignment: { findFirst: jest.fn() },
      $queryRawUnsafe: jest.fn(),
    };
    service = new VehicleAccessService(
      prismaMock as any,
      new SuperAdminService(prismaMock as any),
    );
  });

  describe('assertVehicleAccess (full mode)', () => {
    it('should return without throwing when vehicle does not exist', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue(null);
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: personalCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has active ownership', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'own-1' });
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: personalCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has active VehicleAccess', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue({ id: 'acc-1' });
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: personalCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when WORKSHOP context with active membership and vehicle-workshop association', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.workshopMember.findUnique.mockResolvedValue({
        id: 'member-1',
        status: 'active',
      });
      prismaMock.$queryRawUnsafe.mockResolvedValue([
        { workshop_id: 'workshop-1' },
      ]);
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: workshopCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('should throw ForbiddenException when WORKSHOP context with membership but NO vehicle-workshop association', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.workshopMember.findUnique.mockResolvedValue({
        id: 'member-1',
        status: 'active',
      });
      prismaMock.$queryRawUnsafe.mockResolvedValue([]);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: workshopCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should exclude cancelled appointments and work_orders from vehicle-workshop association (Wave P3 — B6 Amendment 3)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.workshopMember.findUnique.mockResolvedValue({
        id: 'member-1',
        status: 'active',
      });
      prismaMock.$queryRawUnsafe.mockResolvedValue([] as unknown[]);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);

      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: workshopCtx,
        }),
      ).rejects.toThrow(ForbiddenException);

      const sql = prismaMock.$queryRawUnsafe.mock.calls[0][0] as string;

      // (a) appointments leg: status <> 'cancelled'
      expect(sql).toContain(
        "SELECT workshop_id FROM appointments WHERE vehicle_id = $1::uuid AND workshop_id = $2::uuid AND status <> 'cancelled'",
      );
      // (b) work_orders leg: status <> 'cancelled' (Wave P3 — Amendment 3)
      expect(sql).toContain(
        "SELECT workshop_id FROM work_orders WHERE vehicle_id = $1::uuid AND workshop_id = $2::uuid AND status <> 'cancelled'",
      );
      // (c) estimates leg: present WITHOUT status filter (D-019)
      expect(sql).toContain(
        'SELECT workshop_id FROM estimates WHERE vehicle_id = $1::uuid AND workshop_id = $2::uuid',
      );
      // (d) service_records leg: present WITHOUT status filter
      expect(sql).toContain(
        'SELECT workshop_id FROM service_records WHERE vehicle_id = $1::uuid AND workshop_id = $2::uuid',
      );
      // (e) care_episodes leg (B-2): status <> 'cancelled' (delivered asocia)
      expect(sql).toContain(
        "SELECT workshop_id FROM care_episodes WHERE vehicle_id = $1::uuid AND workshop_id = $2::uuid AND status <> 'cancelled'",
      );
    });

    it('should throw ForbiddenException when WORKSHOP context with no membership and no super_admin', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.workshopMember.findUnique.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: workshopCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return when user has super_admin system role', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa-role' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
        id: 'assign-1',
      });
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: personalCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('should throw ForbiddenException when no access path matches', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertVehicleAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: personalCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('assertOwnershipOrSharedAccess (strict mode)', () => {
    it('should return without throwing when vehicle does not exist', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has active ownership', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'own-1' });
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has active VehicleAccess', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue({ id: 'acc-1' });
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has super_admin system role', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa-role' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
        id: 'assign-1',
      });
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).resolves.toBeUndefined();
    });

    it('should throw ForbiddenException when no access path matches', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should NOT check workshop membership (strict mode)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
        }),
      ).rejects.toThrow(ForbiddenException);
      // workshopMember.findUnique should NOT have been called in strict mode
      expect(prismaMock.workshopMember.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('DEALERSHIP read access — FIX-B1 (RB-04)', () => {
    const dealershipCtx: CurrentContext = {
      type: 'DEALERSHIP',
      userId: 'user-1',
      dealershipId: 'dealership-1',
      memberId: 'member-1',
      roleId: 'role-1',
    };

    const memberWithReadPermission = {
      id: 'member-1',
      status: 'active',
      role: {
        permissions: [{ permission: { code: 'history.view' } }],
      },
    };

    const memberWithoutReadPermission = {
      id: 'member-1',
      status: 'active',
      role: {
        permissions: [{ permission: { code: 'dealership.vehicle.take' } }],
      },
    };

    it('allows an active member with read permission of the TITULAR dealership', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      // 1er findFirst (ownership persona) → null; 2do (titularidad dealership) → activo
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'own-dealer' });
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.dealershipMember.findUnique.mockResolvedValue(
        memberWithReadPermission,
      );
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).resolves.toBeUndefined();
    });

    it('rejects a member of a dealership that is NOT the current titular owner (no leak across dealerships)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null) // persona
        .mockResolvedValueOnce(null); // dealership NO titular
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.dealershipMember.findUnique.mockResolvedValue(
        memberWithReadPermission,
      );
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects an active member whose role lacks read permissions (e.g. only take)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.dealershipMember.findUnique.mockResolvedValue(
        memberWithoutReadPermission,
      );
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects a non-member caller even in DEALERSHIP context', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.dealershipMember.findUnique.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('keeps the persona branch first: a personal owner is granted BEFORE the dealership check', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        id: 'own-persona',
      });
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).resolves.toBeUndefined();
      expect(
        prismaMock.dealershipMember.findUnique,
      ).not.toHaveBeenCalled();
    });

    it('rejects a person WITHOUT access in DEALERSHIP context (no ownership, no access, no membership)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(null);
      prismaMock.dealershipMember.findUnique.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnershipOrSharedAccess({
          vehicleId: 'v1',
          user: mockUser,
          context: dealershipCtx,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('assertOwnership (Security Review #8 — P1)', () => {
    it('should return without throwing when vehicle does not exist', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue(null);
      await expect(
        service.assertOwnership({ vehicleId: 'v1', user: mockUser }),
      ).resolves.toBeUndefined();
    });

    it('should return when user has active ownership', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        id: 'own-1',
      });
      await expect(
        service.assertOwnership({ vehicleId: 'v1', user: mockUser }),
      ).resolves.toBeUndefined();
    });

    it('should throw 403 PERMISSION_DENIED for a user with only shared VehicleAccess (no ownership)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue({
        id: 'acc-1',
      }); // shared access present
      prismaMock.systemRole.findUnique.mockResolvedValue(null);

      await expect(
        service.assertOwnership({ vehicleId: 'v1', user: mockUser }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return when user has super_admin system role even without ownership', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa-role' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
        id: 'assign-1',
      });
      await expect(
        service.assertOwnership({ vehicleId: 'v1', user: mockUser }),
      ).resolves.toBeUndefined();
    });

    it('should NOT use VehicleAccess as a satisfaction path (ownership is required)', async () => {
      prismaMock.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue({
        id: 'acc-1',
      });
      prismaMock.systemRole.findUnique.mockResolvedValue(null);

      await expect(
        service.assertOwnership({ vehicleId: 'v1', user: mockUser }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getCapabilities (Gap 1 — D-12)', () => {
    const dealershipCtx: CurrentContext = {
      type: 'DEALERSHIP',
      userId: 'user-1',
      dealershipId: 'd1',
      memberId: 'dm1',
      roleId: 'dr1',
    };

    const notSuperAdmin = () => {
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
    };

    const dealershipMember = (codes: string[], status = 'active') => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue({
        status,
        role: {
          permissions: codes.map((code) => ({ permission: { code } })),
        },
      });
    };

    it('super_admin → todas las capacidades en true', async () => {
      prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa' });
      prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({ id: 'a1' });

      await expect(
        service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: personalCtx,
        }),
      ).resolves.toEqual({
        canEdit: true,
        canRecordMileage: true,
        canCorrectVin: true,
      });
    });

    it('PERSONAL con ownership activo → editar, km y VIN', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'own-1' });

      await expect(
        service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: personalCtx,
        }),
      ).resolves.toEqual({
        canEdit: true,
        canRecordMileage: true,
        canCorrectVin: true,
      });
    });

    it('PERSONAL sin ownership → todas false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);

      await expect(
        service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: personalCtx,
        }),
      ).resolves.toEqual({
        canEdit: false,
        canRecordMileage: false,
        canCorrectVin: false,
      });
    });

    it('DEALERSHIP titular con permiso → solo canRecordMileage (edición y VIN quedan false)', async () => {
      notSuperAdmin();
      // 1ª consulta: ownership personal (null). 2ª: titularidad de la concesionaria.
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'titular-1' });
      dealershipMember(['dealership.mileage.record']);

      await expect(
        service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: dealershipCtx,
        }),
      ).resolves.toEqual({
        canEdit: false,
        canRecordMileage: true,
        canCorrectVin: false,
      });
    });

    it('DEALERSHIP sin permiso de km → canRecordMileage false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMember(['dealership.vehicle.sell']);

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canRecordMileage).toBe(false);
    });

    it('DEALERSHIP no titular → canRecordMileage false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      dealershipMember(['dealership.mileage.record']);

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canRecordMileage).toBe(false);
    });

    it('DEALERSHIP con membresía no activa → canRecordMileage false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMember(['dealership.mileage.record'], 'inactive');

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canRecordMileage).toBe(false);
    });

    // ─────────────────────────────────────────────────────────────
    // D-144 (revisada 2026-12-22): la corrección de VIN se gobierna por el
    // permiso `dealership.vehicle.vin.correct`, no por `role.code`. La
    // titularidad de la concesionaria sigue siendo requisito.
    // ─────────────────────────────────────────────────────────────

    const dealershipMemberForVin = (
      code: string,
      codes: string[],
      status = 'active',
    ) => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue({
        status,
        role: {
          code,
          permissions: codes.map((c) => ({ permission: { code: c } })),
        },
      });
    };

    // D-133/D-149: miembro con permiso `dealership.vehicle.edit` (owner/admin/
    // seller por igual). El código de rol se mantiene en el mock para probar
    // que la corrección de VIN ya no lo consulta.
    const dealershipMemberEdit = (code: string, status = 'active') => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue({
        status,
        role: {
          code,
          permissions: [{ permission: { code: 'dealership.vehicle.edit' } }],
        },
      });
    };

    it.each(['owner', 'admin', 'seller'])(
      'DEALERSHIP %s titular CON el permiso → canCorrectVin true (D-144: el permiso decide)',
      async (code) => {
        notSuperAdmin();
        // 1ª: ownership personal (null). 2ª: titularidad de la concesionaria.
        prismaMock.vehicleOwnership.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'titular-1' });
        dealershipMemberForVin(code, ['dealership.vehicle.vin.correct']);

        const caps = await service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: dealershipCtx,
        });

        expect(caps.canCorrectVin).toBe(true);
      },
    );

    it.each(['owner', 'admin'])(
      'DEALERSHIP %s titular SIN el permiso → canCorrectVin false (el rol no alcanza)',
      async (code) => {
        notSuperAdmin();
        prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
        dealershipMemberForVin(code, []);

        const caps = await service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: dealershipCtx,
        });

        expect(caps.canCorrectVin).toBe(false);
      },
    );

    it('DEALERSHIP con el permiso pero NO titular → canCorrectVin false (la titularidad sigue siendo requisito)', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMemberForVin('owner', ['dealership.vehicle.vin.correct']);

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canCorrectVin).toBe(false);
    });

    it('DEALERSHIP con el permiso pero membresía no activa → canCorrectVin false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMemberForVin(
        'admin',
        ['dealership.vehicle.vin.correct'],
        'inactive',
      );

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canCorrectVin).toBe(false);
    });

    // ─────────────────────────────────────────────────────────────
    // D-133/D-149: canEdit — la concesionaria TITULAR ACTIVA edita mientras es
    // titular (owner/admin/seller por igual, `dealership.vehicle.edit`). La
    // escritura muere con la transferencia. PERSONAL queda intacto.
    // ─────────────────────────────────────────────────────────────

    it.each(['owner', 'admin', 'seller'])(
      'DEALERSHIP %s titular con permiso edit → canEdit true (D-149)',
      async (code) => {
        notSuperAdmin();
        // 1ª: ownership personal (null). 2ª: titularidad de la concesionaria.
        prismaMock.vehicleOwnership.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'titular-1' });
        dealershipMemberEdit(code);

        const caps = await service.getCapabilities({
          vehicleId: 'v1',
          userId: 'user-1',
          context: dealershipCtx,
        });

        expect(caps.canEdit).toBe(true);
      },
    );

    it('DEALERSHIP titular con permiso edit pero la concesionaria NO es titular → canEdit false (la escritura muere con la transferencia)', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst
        .mockResolvedValueOnce(null) // ownership personal
        .mockResolvedValueOnce(null); // titularidad de la concesionaria (no titular)
      dealershipMemberEdit('owner');

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canEdit).toBe(false);
    });

    it('DEALERSHIP titular SIN permiso dealership.vehicle.edit → canEdit false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMember(['dealership.mileage.record']);

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canEdit).toBe(false);
    });

    it('DEALERSHIP con membresía no activa → canEdit false', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      dealershipMemberEdit('owner', 'inactive');

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: dealershipCtx,
      });

      expect(caps.canEdit).toBe(false);
    });

    it('PERSONAL con ownership activo → canEdit true (intacto, sin consultar la concesionaria)', async () => {
      notSuperAdmin();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({ id: 'own-1' });

      const caps = await service.getCapabilities({
        vehicleId: 'v1',
        userId: 'user-1',
        context: personalCtx,
      });

      expect(caps.canEdit).toBe(true);
      expect(prismaMock.dealershipMember.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('assertDealershipVehicleWrite (D-133/D-149)', () => {
    const dealershipCtx: CurrentContext = {
      type: 'DEALERSHIP',
      userId: 'user-1',
      dealershipId: 'd1',
      memberId: 'dm1',
      roleId: 'dr1',
    };

    const memberWithEdit = (status = 'active') => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue({
        status,
        role: {
          permissions: [{ permission: { code: 'dealership.vehicle.edit' } }],
        },
      });
    };

    it('miembro titular activo con permiso edit → true (owner/admin/seller por igual)', async () => {
      memberWithEdit();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
        id: 'titular-1',
      });

      await expect(
        service.assertDealershipVehicleWrite('v1', 'user-1', dealershipCtx),
      ).resolves.toBe(true);
    });

    it('miembro activo titular SIN permiso edit → false (no consulta titularidad)', async () => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue({
        status: 'active',
        role: { permissions: [{ permission: { code: 'history.view' } }] },
      });

      await expect(
        service.assertDealershipVehicleWrite('v1', 'user-1', dealershipCtx),
      ).resolves.toBe(false);
      expect(prismaMock.vehicleOwnership.findFirst).not.toHaveBeenCalled();
    });

    it('membresía no activa → false', async () => {
      memberWithEdit('inactive');

      await expect(
        service.assertDealershipVehicleWrite('v1', 'user-1', dealershipCtx),
      ).resolves.toBe(false);
    });

    it('caller sin membresía → false', async () => {
      prismaMock.dealershipMember.findUnique.mockResolvedValue(null);

      await expect(
        service.assertDealershipVehicleWrite('v1', 'user-1', dealershipCtx),
      ).resolves.toBe(false);
    });

    it('miembro activo con permiso edit pero la concesionaria NO es titular → false', async () => {
      memberWithEdit();
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);

      await expect(
        service.assertDealershipVehicleWrite('v1', 'user-1', dealershipCtx),
      ).resolves.toBe(false);
    });
  });

  // ═══════════════════════════════════════════════════════════
  // P0-05 (F-06) — contrato de VehicleAccessPermission
  // ═══════════════════════════════════════════════════════════
  describe('P0-05 (F-06) — VehicleAccess permission contract', () => {
    const accessWith = (codes: string[]) => ({
      id: 'acc-1',
      permissions: codes.map((code) => ({ permission: { code } })),
    });

    const givenAccessRow = (codes: string[] | null) => {
      prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
      prismaMock.systemRole.findUnique.mockResolvedValue(null);
      prismaMock.vehicleAccess.findFirst.mockResolvedValue(
        codes === null ? null : accessWith(codes),
      );
    };

    describe('hasVehiclePermission', () => {
      it('owner activo → true sin evaluar VehicleAccess (bypass)', async () => {
        prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
          id: 'own-1',
        });

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.read'),
        ).resolves.toBe(true);

        expect(prismaMock.vehicleAccess.findFirst).not.toHaveBeenCalled();
      });

      it('super_admin → true (bypass)', async () => {
        prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
        prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa' });
        prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
          id: 'a1',
        });

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.photos.write'),
        ).resolves.toBe(true);
      });

      it('VehicleAccess vigente con el permiso → true', async () => {
        givenAccessRow(['vehicle.read']);

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.read'),
        ).resolves.toBe(true);
      });

      it('VehicleAccess vigente con solo vehicle.read → false para escritura', async () => {
        givenAccessRow(['vehicle.read']);

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.photos.write'),
        ).resolves.toBe(false);
      });

      it('VehicleAccess vigente sin permisos → false', async () => {
        givenAccessRow([]);

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.read'),
        ).resolves.toBe(false);
      });

      it('sin VehicleAccess vigente → false', async () => {
        givenAccessRow(null);

        await expect(
          service.hasVehiclePermission('v1', 'user-1', 'vehicle.read'),
        ).resolves.toBe(false);
      });

      it('solo considera accesos no revocados y no expirados', async () => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
        givenAccessRow(['vehicle.read']);

        try {
          await service.hasVehiclePermission('v1', 'user-1', 'vehicle.read');

          expect(prismaMock.vehicleAccess.findFirst).toHaveBeenCalledWith({
            where: {
              vehicleId: 'v1',
              userId: 'user-1',
              revokedAt: null,
              OR: [
                { expiresAt: null },
                {
                  expiresAt: {
                    gt: new Date('2026-01-01T00:00:00.000Z'),
                  },
                },
              ],
            },
            select: {
              id: true,
              permissions: {
                select: { permission: { select: { code: true } } },
              },
            },
          });
        } finally {
          jest.useRealTimers();
        }
      });
    });

    describe('assertVehiclePermission', () => {
      it('permiso presente → resuelve sin invocar el fallback', async () => {
        givenAccessRow(['vehicle.read']);
        const fallback = jest.fn().mockResolvedValue(undefined);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.read',
            fallback,
          }),
        ).resolves.toBeUndefined();

        expect(fallback).not.toHaveBeenCalled();
      });

      it('fila vigente SIN el permiso → 403 y NO cae al fallback', async () => {
        givenAccessRow(['vehicle.read']);
        const fallback = jest.fn().mockResolvedValue(undefined);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.photos.write',
            fallback,
          }),
        ).rejects.toThrow(ForbiddenException);

        expect(fallback).not.toHaveBeenCalled();
      });

      it('con vehicle.read no puede escribir fotos', async () => {
        givenAccessRow(['vehicle.read']);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.photos.write',
          }),
        ).rejects.toThrow(ForbiddenException);
      });

      it('con vehicle.photos.write sí puede escribir fotos', async () => {
        givenAccessRow(['vehicle.photos.write']);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.photos.write',
          }),
        ).resolves.toBeUndefined();
      });

      it('sin fila de acceso → delega en el fallback (otras vías)', async () => {
        givenAccessRow(null);
        const fallback = jest.fn().mockResolvedValue(undefined);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.read',
            fallback,
          }),
        ).resolves.toBeUndefined();

        expect(fallback).toHaveBeenCalledTimes(1);
      });

      it('sin fila de acceso y sin fallback → 403', async () => {
        givenAccessRow(null);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.read',
          }),
        ).rejects.toThrow(ForbiddenException);
      });

      it('owner → resuelve por bypass (no afectado) sin fallback', async () => {
        prismaMock.vehicleOwnership.findFirst.mockResolvedValue({
          id: 'own-1',
        });
        const fallback = jest.fn().mockResolvedValue(undefined);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.photos.write',
            fallback,
          }),
        ).resolves.toBeUndefined();

        expect(fallback).not.toHaveBeenCalled();
      });

      it('super_admin → resuelve por bypass sin fallback', async () => {
        prismaMock.vehicleOwnership.findFirst.mockResolvedValue(null);
        prismaMock.systemRole.findUnique.mockResolvedValue({ id: 'sa' });
        prismaMock.systemRoleAssignment.findFirst.mockResolvedValue({
          id: 'a1',
        });
        const fallback = jest.fn().mockResolvedValue(undefined);

        await expect(
          service.assertVehiclePermission({
            vehicleId: 'v1',
            user: mockUser,
            code: 'vehicle.documents.write',
            fallback,
          }),
        ).resolves.toBeUndefined();

        expect(fallback).not.toHaveBeenCalled();
      });
    });
  });
});
