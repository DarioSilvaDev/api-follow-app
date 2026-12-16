import { BadRequestException } from '@nestjs/common';
import {
  assertAllPermissionCodesResolved,
  assertTenantAssignablePermissions,
  assertWorkshopAssignablePermissions,
} from './tenant-role-permissions';

describe('tenant-role-permissions', () => {
  describe('assertAllPermissionCodesResolved', () => {
    it('no lanza si todos los códigos existen', () => {
      expect(() =>
        assertAllPermissionCodesResolved(
          ['workshop.roles.create'],
          [{ module: 'workshop', code: 'workshop.roles.create' }],
        ),
      ).not.toThrow();
    });

    it('lanza BadRequest con los códigos faltantes', () => {
      expect(() =>
        assertAllPermissionCodesResolved(
          ['workshop.roles.create', 'workshop.roles.delete'],
          [{ module: 'workshop', code: 'workshop.roles.create' }],
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        assertAllPermissionCodesResolved(
          ['workshop.roles.create', 'workshop.roles.delete'],
          [{ module: 'workshop', code: 'workshop.roles.create' }],
        ),
      ).toThrow('workshop.roles.delete');
    });
  });

  describe('assertTenantAssignablePermissions', () => {
    it('permite permisos de dominio tenant', () => {
      expect(() =>
        assertTenantAssignablePermissions([
          { module: 'workshop', code: 'workshop.roles.create' },
          { module: 'vehicle', code: 'vehicle.read' },
        ]),
      ).not.toThrow();
    });

    it('rechaza permisos del módulo admin', () => {
      expect(() =>
        assertTenantAssignablePermissions([
          { module: 'admin', code: 'admin.users.manage' },
        ]),
      ).toThrow(BadRequestException);
      expect(() =>
        assertTenantAssignablePermissions([
          { module: 'admin', code: 'admin.users.manage' },
        ]),
      ).toThrow('admin.users.manage');
    });

    it('permite permisos de concesionaria en roles de concesionaria', () => {
      expect(() =>
        assertTenantAssignablePermissions([
          { module: 'dealership', code: 'dealership.vehicle.sell' },
        ]),
      ).not.toThrow();
    });
  });

  describe('assertWorkshopAssignablePermissions', () => {
    it('permite permisos de dominio de taller', () => {
      expect(() =>
        assertWorkshopAssignablePermissions([
          { module: 'workshop', code: 'workshop.roles.create' },
          { module: 'member', code: 'member.list' },
        ]),
      ).not.toThrow();
    });

    it('rechaza permisos del módulo admin', () => {
      expect(() =>
        assertWorkshopAssignablePermissions([
          { module: 'admin', code: 'admin.users.manage' },
        ]),
      ).toThrow(BadRequestException);
    });

    it('rechaza permisos del módulo dealership en roles de taller', () => {
      expect(() =>
        assertWorkshopAssignablePermissions([
          { module: 'dealership', code: 'dealership.vehicle.sell' },
        ]),
      ).toThrow(BadRequestException);
      expect(() =>
        assertWorkshopAssignablePermissions([
          { module: 'dealership', code: 'dealership.vehicle.sell' },
        ]),
      ).toThrow('dealership.vehicle.sell');
    });
  });
});
