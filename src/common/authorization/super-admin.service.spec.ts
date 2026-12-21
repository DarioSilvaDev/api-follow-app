import { SuperAdminService, hasSuperAdminRole } from './super-admin.service';

/**
 * P1-03 (F-13) — fuente única del rol de plataforma `super_admin`.
 */
describe('SuperAdminService', () => {
  let prisma: {
    systemRole: { findUnique: jest.Mock };
    systemRoleAssignment: { findFirst: jest.Mock; count: jest.Mock };
  };
  let service: SuperAdminService;

  beforeEach(() => {
    prisma = {
      systemRole: { findUnique: jest.fn() },
      systemRoleAssignment: { findFirst: jest.fn(), count: jest.fn() },
    };
    service = new SuperAdminService(prisma as never);
  });

  describe('isSuperAdmin', () => {
    it('true cuando el usuario tiene asignado el rol super_admin', async () => {
      prisma.systemRole.findUnique.mockResolvedValue({ id: 'role-sa' });
      prisma.systemRoleAssignment.findFirst.mockResolvedValue({ id: 'a1' });

      await expect(service.isSuperAdmin('u1')).resolves.toBe(true);
      expect(prisma.systemRole.findUnique).toHaveBeenCalledWith({
        where: { type: 'super_admin' },
        select: { id: true },
      });
      expect(prisma.systemRoleAssignment.findFirst).toHaveBeenCalledWith({
        where: { userId: 'u1', roleId: 'role-sa' },
        select: { id: true },
      });
    });

    it('false cuando el rol super_admin no existe en el catálogo', async () => {
      prisma.systemRole.findUnique.mockResolvedValue(null);

      await expect(service.isSuperAdmin('u1')).resolves.toBe(false);
      expect(prisma.systemRoleAssignment.findFirst).not.toHaveBeenCalled();
    });

    it('false cuando el usuario no tiene la asignación', async () => {
      prisma.systemRole.findUnique.mockResolvedValue({ id: 'role-sa' });
      prisma.systemRoleAssignment.findFirst.mockResolvedValue(null);

      await expect(service.isSuperAdmin('u1')).resolves.toBe(false);
    });
  });

  describe('countSuperAdmins', () => {
    it('cuenta las asignaciones al rol super_admin', async () => {
      prisma.systemRole.findUnique.mockResolvedValue({ id: 'role-sa' });
      prisma.systemRoleAssignment.count.mockResolvedValue(2);

      await expect(service.countSuperAdmins()).resolves.toBe(2);
      expect(prisma.systemRoleAssignment.count).toHaveBeenCalledWith({
        where: { roleId: 'role-sa' },
      });
    });

    it('0 cuando el rol no existe', async () => {
      prisma.systemRole.findUnique.mockResolvedValue(null);

      await expect(service.countSuperAdmins()).resolves.toBe(0);
    });
  });

  describe('hasSuperAdminRole', () => {
    it('true si los roles resueltos incluyen super_admin', () => {
      expect(hasSuperAdminRole(['user', 'super_admin'])).toBe(true);
      expect(service.hasSuperAdminRole(['super_admin'])).toBe(true);
    });

    it('false para ausente, vacío o rol distinto', () => {
      expect(hasSuperAdminRole(undefined)).toBe(false);
      expect(hasSuperAdminRole(null)).toBe(false);
      expect(hasSuperAdminRole([])).toBe(false);
      expect(hasSuperAdminRole(['admin', 'support'])).toBe(false);
    });
  });
});
