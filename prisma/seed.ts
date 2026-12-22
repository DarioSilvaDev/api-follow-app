import { PrismaClient, SystemRoleType } from '@prisma/client';
import { modelsData } from '../src/data/models.data';

const prisma = new PrismaClient();

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const permissions = [
  {
    module: 'vehicle',
    resource: 'vehicle',
    action: 'read',
    code: 'vehicle.read',
    description: 'View vehicle details',
  },
  {
    module: 'vehicle',
    resource: 'vehicle',
    action: 'update',
    code: 'vehicle.update',
    description: 'Update vehicle info',
  },
  {
    module: 'vehicle',
    resource: 'vehicle',
    action: 'transfer',
    code: 'vehicle.transfer',
    description: 'Transfer vehicle ownership',
  },
  {
    module: 'vehicle',
    resource: 'documents',
    action: 'read',
    code: 'vehicle.documents.read',
    description: 'View vehicle documents',
  },
  {
    module: 'vehicle',
    resource: 'documents',
    action: 'write',
    code: 'vehicle.documents.write',
    description: 'Add/edit vehicle documents',
  },
  {
    module: 'vehicle',
    resource: 'history',
    action: 'read',
    code: 'vehicle.history.read',
    description: 'View vehicle history',
  },
  {
    module: 'vehicle',
    resource: 'history',
    action: 'write',
    code: 'vehicle.history.write',
    description: 'Add vehicle history entries',
  },
  {
    module: 'vehicle',
    resource: 'photos',
    action: 'read',
    code: 'vehicle.photos.read',
    description: 'View vehicle photos',
  },
  {
    module: 'vehicle',
    resource: 'photos',
    action: 'write',
    code: 'vehicle.photos.write',
    description: 'Add/edit vehicle photos',
  },
  {
    module: 'vehicle',
    resource: 'share',
    action: 'create',
    code: 'vehicle.share.create',
    description: 'Create vehicle share link',
  },
  {
    module: 'vehicle',
    resource: 'share',
    action: 'revoke',
    code: 'vehicle.share.revoke',
    description: 'Revoke vehicle share link',
  },

  {
    module: 'workshop',
    resource: 'workshop',
    action: 'update',
    code: 'workshop.update',
    description: 'Update workshop settings',
  },
  {
    module: 'workshop',
    resource: 'branch',
    action: 'create',
    code: 'workshop.branch.create',
    description: 'Create workshop branch',
  },
  {
    module: 'workshop',
    resource: 'branch',
    action: 'update',
    code: 'workshop.branch.update',
    description: 'Update workshop branch data',
  },
  {
    module: 'workshop',
    resource: 'hours',
    action: 'set',
    code: 'workshop.hours.set',
    description: 'Set business hours',
  },
  {
    module: 'workshop',
    resource: 'specialties',
    action: 'manage',
    code: 'workshop.specialties.manage',
    description: 'Manage workshop specialties',
  },
  {
    module: 'workshop',
    resource: 'specialties',
    action: 'list',
    code: 'workshop.specialties.list',
    description: 'List workshop specialties',
  },
  {
    module: 'workshop',
    resource: 'roles',
    action: 'list',
    code: 'workshop.roles.list',
    description: 'List workshop roles',
  },
  {
    module: 'workshop',
    resource: 'roles',
    action: 'create',
    code: 'workshop.roles.create',
    description: 'Create custom workshop roles',
  },
  {
    module: 'workshop',
    resource: 'roles',
    action: 'update',
    code: 'workshop.roles.update',
    description: 'Update workshop role permissions',
  },
  {
    module: 'workshop',
    resource: 'roles',
    action: 'delete',
    code: 'workshop.roles.delete',
    description: 'Delete custom workshop roles',
  },

  {
    module: 'dealership',
    resource: 'dealership',
    action: 'create',
    code: 'dealership.create',
    description: 'Create dealership organizations',
  },
  {
    module: 'dealership',
    resource: 'dealership',
    action: 'update',
    code: 'dealership.update',
    description: 'Update dealership settings',
  },
  {
    module: 'dealership',
    resource: 'members',
    action: 'invite',
    code: 'dealership.members.invite',
    description: 'Invite new dealership members',
  },
  {
    module: 'dealership',
    resource: 'members',
    action: 'role.update',
    code: 'dealership.members.role.update',
    description: 'Change dealership member role',
  },
  {
    module: 'dealership',
    resource: 'members',
    action: 'remove',
    code: 'dealership.members.remove',
    description: 'Remove member from dealership',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'take',
    code: 'dealership.vehicle.take',
    description: 'Take a vehicle into consignment',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'sell',
    code: 'dealership.vehicle.sell',
    description: 'Sell a consigned vehicle',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'return',
    code: 'dealership.vehicle.return',
    description: 'Return a consigned vehicle',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'create',
    code: 'dealership.vehicle.create',
    description: 'Register a vehicle owned by the dealership',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'edit',
    code: 'dealership.vehicle.edit',
    description: 'Edit a vehicle owned by the dealership',
  },
  {
    module: 'dealership',
    resource: 'mileage',
    action: 'record',
    code: 'dealership.mileage.record',
    description: 'Record mileage on a dealership-owned vehicle',
  },
  {
    module: 'dealership',
    resource: 'vehicle',
    action: 'vin.correct',
    code: 'dealership.vehicle.vin.correct',
    description: 'Correct the VIN of a vehicle owned by the dealership',
  },

  {
    module: 'member',
    resource: 'member',
    action: 'list',
    code: 'member.list',
    description: 'List workshop members',
  },
  {
    module: 'member',
    resource: 'invitation',
    action: 'list',
    code: 'member.invitation.list',
    description: 'List workshop invitations',
  },
  {
    module: 'member',
    resource: 'member',
    action: 'invite',
    code: 'member.invite',
    description: 'Invite new members',
  },
  {
    module: 'member',
    resource: 'member',
    action: 'role.update',
    code: 'member.role.update',
    description: 'Change member role',
  },
  {
    module: 'member',
    resource: 'member',
    action: 'remove',
    code: 'member.remove',
    description: 'Remove member from workshop',
  },

  {
    module: 'appointment',
    resource: 'appointment',
    action: 'create',
    code: 'appointment.create',
    description: 'Create appointments',
  },
  {
    module: 'appointment',
    resource: 'appointment',
    action: 'update',
    code: 'appointment.update',
    description: 'Update appointments',
  },
  {
    module: 'appointment',
    resource: 'appointment',
    action: 'cancel',
    code: 'appointment.cancel',
    description: 'Cancel appointments',
  },
  {
    module: 'appointment',
    resource: 'appointment',
    action: 'list',
    code: 'appointment.list',
    description: 'List appointments',
  },
  {
    module: 'appointment',
    resource: 'appointment',
    action: 'read',
    code: 'appointment.read',
    description: 'Read appointment details',
  },

  {
    module: 'estimate',
    resource: 'estimate',
    action: 'create',
    code: 'estimate.create',
    description: 'Create estimates',
  },
  {
    // Legacy: sin asignación a roles sistémicos desde v1.1 (se conserva la
    // fila porque roles personalizados podrían seguir usándola).
    module: 'estimate',
    resource: 'estimate',
    action: 'approve',
    code: 'estimate.approve',
    description: 'Approve estimates (legacy)',
  },
  {
    module: 'estimate',
    resource: 'estimate',
    action: 'validate',
    code: 'estimate.validate',
    description: 'Validate and send estimates',
  },
  {
    module: 'estimate',
    resource: 'estimate',
    action: 'authorize',
    code: 'estimate.authorize',
    description: 'Authorize the commercial outcome of an estimate',
  },
  {
    module: 'estimate',
    resource: 'estimate',
    action: 'convert',
    code: 'estimate.convert',
    description: 'Convert an accepted estimate into a work order',
  },

  {
    module: 'service-record',
    resource: 'service-record',
    action: 'create',
    code: 'service-record.create',
    description: 'Create service records',
  },

  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'create',
    code: 'care-episode.create',
    description: 'Create care episodes (vehicle check-in)',
  },
  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'verify',
    code: 'care-episode.verify',
    description: 'Verify owner-recorded care episodes',
  },
  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'attach',
    code: 'care-episode.attach',
    description: 'Upload evidence attachments to care episodes',
  },
  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'list',
    code: 'care-episode.list',
    description: 'List care episodes of the active workshop',
  },
  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'detail.read',
    code: 'care-episode.detail.read',
    description: 'Read care episode details',
  },
  {
    module: 'care-episode',
    resource: 'care-episode',
    action: 'close',
    code: 'care-episode.close',
    description: 'Close care episodes (workshop check-out)',
  },

  {
    module: 'vehicle-claim',
    resource: 'vehicle-claim',
    action: 'create',
    code: 'vehicle-claim.create',
    description: 'Create vehicle claim invites',
  },
  {
    module: 'vehicle-claim',
    resource: 'vehicle-claim',
    action: 'list',
    code: 'vehicle-claim.list',
    description: 'List vehicle claim invites of the active workshop',
  },
  {
    module: 'vehicle-claim',
    resource: 'vehicle-claim',
    action: 'review',
    code: 'vehicle-claim.review',
    description: 'Review vehicle claim invites and disputes',
  },
  {
    module: 'vehicle-claim',
    resource: 'vehicle-claim',
    action: 'revoke',
    code: 'vehicle-claim.revoke',
    description: 'Revoke vehicle claim invites',
  },

  {
    module: 'workorder',
    resource: 'workorder',
    action: 'create',
    code: 'workorder.create',
    description: 'Create work orders',
  },
  {
    module: 'workorder',
    resource: 'workorder',
    action: 'list',
    code: 'workorder.list',
    description: 'List work orders',
  },
  {
    module: 'workorder',
    resource: 'workorder',
    action: 'read',
    code: 'workorder.read',
    description: 'Read work order details',
  },
  {
    module: 'workorder',
    resource: 'workorder',
    action: 'close',
    code: 'workorder.close',
    description: 'Close work orders',
  },
  {
    module: 'workorder',
    resource: 'item',
    action: 'add',
    code: 'workorder.item.add',
    description: 'Add items to a work order',
  },

  {
    module: 'history',
    resource: 'history',
    action: 'view',
    code: 'history.view',
    description: 'View service history',
  },
  {
    module: 'history',
    resource: 'history',
    action: 'share',
    code: 'history.share',
    description: 'Share service history',
  },

  {
    module: 'subscription',
    resource: 'subscription',
    action: 'manage',
    code: 'subscription.manage',
    description: 'Manage subscription',
  },

  {
    module: 'admin',
    resource: 'roles',
    action: 'assign',
    code: 'admin.roles.assign',
    description: 'Assign system roles to users',
  },
  {
    module: 'admin',
    resource: 'roles',
    action: 'revoke',
    code: 'admin.roles.revoke',
    description: 'Revoke system roles from users',
  },
  {
    module: 'admin',
    resource: 'roles',
    action: 'list',
    code: 'admin.roles.list',
    description: 'List system roles',
  },
  {
    module: 'admin',
    resource: 'users',
    action: 'list',
    code: 'admin.users.list',
    description: 'List users with roles',
  },
  {
    module: 'admin',
    resource: 'users',
    action: 'read',
    code: 'admin.users.read',
    description: 'View user details',
  },
  {
    module: 'admin',
    resource: 'users',
    action: 'manage',
    code: 'admin.users.manage',
    description: 'Manage user status (suspend/activate)',
  },
  {
    module: 'admin',
    resource: 'users',
    action: 'delete',
    code: 'admin.users.delete',
    description: 'Delete users',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'list',
    code: 'admin.workshops.list',
    description: 'List all workshops',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'read',
    code: 'admin.workshops.read',
    description: 'View workshop details',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'manage',
    code: 'admin.workshops.manage',
    description: 'Suspend/activate workshops',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'members',
    code: 'admin.workshops.members',
    description: 'View workshop members',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'roles',
    code: 'admin.workshops.roles',
    description: 'View and manage workshop roles',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'roles.manage',
    code: 'admin.workshops.roles.manage',
    description: 'Create, update and delete workshop roles',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'branches',
    code: 'admin.workshops.branches',
    description: 'Manage workshop branches and business hours',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'create',
    code: 'admin.workshops.create',
    description: 'Create workshops (admin onboarding)',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'update',
    code: 'admin.workshops.update',
    description: 'Edit workshops',
  },
  {
    module: 'admin',
    resource: 'workshops',
    action: 'delete',
    code: 'admin.workshops.delete',
    description: 'Delete workshops',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'create',
    code: 'admin.dealerships.create',
    description: 'Create dealerships (admin onboarding)',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'list',
    code: 'admin.dealerships.list',
    description: 'List all dealerships',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'read',
    code: 'admin.dealerships.read',
    description: 'View dealership details',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'manage',
    code: 'admin.dealerships.manage',
    description: 'Manage dealership onboarding and invitations',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'update',
    code: 'admin.dealerships.update',
    description: 'Edit dealership identity and contact fields',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'members',
    code: 'admin.dealerships.members',
    description: 'View and manage dealership members',
  },
  {
    module: 'admin',
    resource: 'dealerships',
    action: 'roles.manage',
    code: 'admin.dealerships.roles.manage',
    description: 'Create, update and delete dealership roles',
  },
  {
    module: 'admin',
    resource: 'specialties',
    action: 'list',
    code: 'admin.specialties.list',
    description: 'List all specialties',
  },
  {
    module: 'admin',
    resource: 'specialties',
    action: 'create',
    code: 'admin.specialties.create',
    description: 'Create specialties',
  },
  {
    module: 'admin',
    resource: 'specialties',
    action: 'update',
    code: 'admin.specialties.update',
    description: 'Update specialties',
  },
  {
    module: 'admin',
    resource: 'specialties',
    action: 'delete',
    code: 'admin.specialties.delete',
    description: 'Delete specialties',
  },
  // Catálogo de tipos de atención y sus vínculos M:N con especialidades.
  // Solo super_admin (recibe todos los permisos); el resto de roles los
  // obtiene por asignación explícita.
  {
    module: 'admin',
    resource: 'service-types',
    action: 'list',
    code: 'admin.service-types.list',
    description: 'List service types and their specialty links',
  },
  {
    module: 'admin',
    resource: 'service-types',
    action: 'create',
    code: 'admin.service-types.create',
    description: 'Create service types',
  },
  {
    module: 'admin',
    resource: 'service-types',
    action: 'update',
    code: 'admin.service-types.update',
    description: 'Update service types',
  },
  {
    module: 'admin',
    resource: 'service-types',
    action: 'delete',
    code: 'admin.service-types.delete',
    description: 'Delete unused service types',
  },
  {
    module: 'admin',
    resource: 'service-types',
    action: 'link',
    code: 'admin.service-types.link',
    description: 'Link and unlink specialties to service types',
  },
  {
    module: 'admin',
    resource: 'vehicles',
    action: 'list',
    code: 'admin.vehicles.list',
    description: 'List all vehicles',
  },
  {
    module: 'admin',
    resource: 'vehicles',
    action: 'read',
    code: 'admin.vehicles.read',
    description: 'View vehicle details',
  },
  {
    module: 'admin',
    resource: 'maintenance',
    action: 'list',
    code: 'admin.maintenance.list',
    description:
      'List maintenance records (appointments, work orders) across all workshops',
  },
  {
    module: 'admin',
    resource: 'emails',
    action: 'list',
    code: 'admin.emails.list',
    description: 'List email delivery records',
  },
  {
    module: 'admin',
    resource: 'emails',
    action: 'read',
    code: 'admin.emails.read',
    description: 'View email delivery details',
  },
  {
    module: 'admin',
    resource: 'vehicle-claims',
    action: 'manage',
    code: 'admin.vehicle-claims.manage',
    description: 'Manage vehicle claim invites (admin revoke)',
  },
  {
    module: 'admin',
    resource: 'permissions',
    action: 'list',
    code: 'admin.permissions.list',
    description: 'List all permissions and view role permissions',
  },
  {
    module: 'admin',
    resource: 'permissions',
    action: 'manage',
    code: 'admin.permissions.manage',
    description: 'Modify role permissions',
  },
  {
    module: 'admin',
    resource: 'permissions',
    action: 'create',
    code: 'admin.permissions.create',
    description: 'Create permissions in the catalog',
  },
  {
    module: 'admin',
    resource: 'permissions',
    action: 'update',
    code: 'admin.permissions.update',
    description: 'Update permissions in the catalog',
  },
  {
    module: 'admin',
    resource: 'permissions',
    action: 'delete',
    code: 'admin.permissions.delete',
    description: 'Delete permissions from the catalog',
  },
  {
    module: 'admin',
    resource: 'dashboard',
    action: 'view',
    code: 'admin.dashboard',
    description: 'View the platform admin dashboard',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'brands.list',
    code: 'admin.vehicle-catalog.brands.list',
    description: 'List vehicle brands',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'brands.read',
    code: 'admin.vehicle-catalog.brands.read',
    description: 'View brand details',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'brands.create',
    code: 'admin.vehicle-catalog.brands.create',
    description: 'Create vehicle brands',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'brands.update',
    code: 'admin.vehicle-catalog.brands.update',
    description: 'Update vehicle brands',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'brands.delete',
    code: 'admin.vehicle-catalog.brands.delete',
    description: 'Delete vehicle brands',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'models.list',
    code: 'admin.vehicle-catalog.models.list',
    description: 'List vehicle models',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'models.read',
    code: 'admin.vehicle-catalog.models.read',
    description: 'View model details',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'models.create',
    code: 'admin.vehicle-catalog.models.create',
    description: 'Create vehicle models',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'models.update',
    code: 'admin.vehicle-catalog.models.update',
    description: 'Update vehicle models',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'models.delete',
    code: 'admin.vehicle-catalog.models.delete',
    description: 'Delete vehicle models',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'versions.list',
    code: 'admin.vehicle-catalog.versions.list',
    description: 'List vehicle versions',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'versions.read',
    code: 'admin.vehicle-catalog.versions.read',
    description: 'View version details',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'versions.create',
    code: 'admin.vehicle-catalog.versions.create',
    description: 'Create vehicle versions',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'versions.update',
    code: 'admin.vehicle-catalog.versions.update',
    description: 'Update vehicle versions',
  },
  {
    module: 'admin',
    resource: 'vehicle-catalog',
    action: 'versions.delete',
    code: 'admin.vehicle-catalog.versions.delete',
    description: 'Delete vehicle versions',
  },
];

const systemRoles = [
  {
    type: SystemRoleType.super_admin,
    name: 'Super Admin',
    description: 'Full system access',
    priority: 100,
  },
  {
    type: SystemRoleType.admin,
    name: 'Admin',
    description: 'System administration',
    priority: 80,
  },
  {
    type: SystemRoleType.support,
    name: 'Support',
    description: 'Read-only support access',
    priority: 60,
  },
  {
    type: SystemRoleType.user,
    name: 'User',
    description: 'Regular platform user',
    priority: 0,
  },
];

const systemRolePermissions: Record<SystemRoleType, string[]> = {
  [SystemRoleType.super_admin]: permissions.map((p) => p.code),
  [SystemRoleType.admin]: [
    'admin.roles.assign',
    'admin.roles.list',
    'admin.roles.revoke',
    'admin.users.list',
    'admin.users.read',
    'admin.users.manage',
    'admin.workshops.create',
    'admin.workshops.update',
    'admin.workshops.delete',
    'admin.workshops.list',
    'admin.workshops.read',
    'admin.workshops.manage',
    'admin.workshops.members',
    'admin.workshops.roles',
    'admin.workshops.branches',
    'admin.specialties.list',
    'admin.specialties.create',
    'admin.specialties.update',
    'admin.specialties.delete',
    'admin.dealerships.create',
    'admin.dealerships.list',
    'admin.dealerships.read',
    'admin.dealerships.manage',
    'admin.dealerships.update',
    'admin.dealerships.members',
    'admin.dashboard',
    'admin.maintenance.list',
    'admin.vehicle-catalog.brands.list',
    'admin.vehicle-catalog.brands.read',
    'admin.vehicle-catalog.models.list',
    'admin.vehicle-catalog.models.read',
    'admin.vehicle-catalog.versions.list',
    'admin.vehicle-catalog.versions.read',
    'admin.emails.list',
    'admin.emails.read',
  ],
  // A-2/TL-10: los registros de entrega son de lectura para soporte también.
  [SystemRoleType.support]: [
    'admin.users.list',
    'admin.emails.list',
    'admin.emails.read',
  ],
  [SystemRoleType.user]: [],
};

/**
 * Workshop role → permission matrix for the system workshop roles
 * (owner / mechanic / employee) created when a workshop is onboarded.
 *
 * This links the system workshop roles to the permission codes they are allowed
 * to exercise within a WORKSHOP context. It covers the operational permission
 * domain enforced by `PermissionsGuard` on maintenance / workshop / member
 * endpoints (D-024 A1 + Security Review items 1 & 8).
 *
 * Hierarchy (for update-member-role): owner (100) > mechanic (50) > employee (30).
 *
 * NOTE: Roles can be extended per-workshop with custom roles via
 * `create-role` / `update-role`; this matrix only establishes the system roles.
 */
const systemWorkshopRolePermissions: Record<string, string[]> = {
  owner: [
    // members
    'member.invite',
    'member.role.update',
    'member.remove',
    'member.list',
    'member.invitation.list',
    // workshop
    'workshop.update',
    'workshop.branch.create',
    'workshop.branch.update',
    'workshop.hours.set',
    'workshop.specialties.manage',
    'workshop.specialties.list',
    'workshop.roles.create',
    'workshop.roles.update',
    'workshop.roles.delete',
    'workshop.roles.list',
    // appointments
    'appointment.create',
    'appointment.update',
    'appointment.cancel',
    'appointment.list',
    'appointment.read',
    // work orders
    'workorder.create',
    'workorder.close',
    'workorder.item.add',
    'workorder.list',
    'workorder.read',
    // estimates
    'estimate.create',
    'estimate.validate',
    'estimate.authorize',
    'estimate.convert',
    // service records
    'service-record.create',
    // care episodes (vehicle check-in)
    'care-episode.create',
    // care episodes (verify owner-recorded records)
    'care-episode.verify',
    // care episodes (evidence attachments)
    'care-episode.attach',
    // care episodes (workshop listing — F-023)
    'care-episode.list',
    'care-episode.detail.read',
    // care episodes (check-out / close)
    'care-episode.close',
    // history
    'history.view',
    // vehicle claim (reclamo del propietario)
    'vehicle-claim.create',
    'vehicle-claim.list',
    'vehicle-claim.review',
    'vehicle-claim.revoke',
  ],
  mechanic: [
    'workshop.specialties.list',
    'appointment.list',
    'appointment.read',
    'workorder.create',
    'workorder.close',
    'workorder.item.add',
    'workorder.list',
    'workorder.read',
    'estimate.create',
    'estimate.validate',
    'estimate.convert',
    'service-record.create',
    'care-episode.create',
    'care-episode.verify',
    'care-episode.attach',
    // care episodes (workshop listing — F-023; NO employee, fuera de alcance MVP)
    'care-episode.list',
    'care-episode.detail.read',
    // care episodes (check-out / close)
    'care-episode.close',
    'history.view',
    // vehicle claim (reclamo del propietario: sin review/revoke)
    'vehicle-claim.create',
    'vehicle-claim.list',
  ],
  employee: [
    'appointment.create',
    'appointment.update',
    'appointment.cancel',
    'appointment.list',
    'appointment.read',
    'history.view',
    'care-episode.create',
    'care-episode.list',
    'care-episode.detail.read',
  ],
};

/**
 * Dealership role → permission matrix for the system dealership roles
 * (owner / admin / seller) created when a dealership is onboarded — RB-10.
 *
 * Links the system dealership roles to the permission codes they can exercise
 * within a DEALERSHIP context (consignment chain: take → sell / return).
 *
 * Hierarchy (for member-role changes): owner (100) > admin (60) > seller (40).
 *
 * NOTE: `dealership.create` is intentionally NOT assigned to any dealership
 * role: creating a dealership is a platform-level action (system roles only).
 */
const systemDealershipRolePermissions: Record<string, string[]> = {
  owner: [
    // dealership
    'dealership.update',
    // members
    'dealership.members.invite',
    'dealership.members.role.update',
    'dealership.members.remove',
    // consignment chain
    'dealership.vehicle.take',
    'dealership.vehicle.sell',
    'dealership.vehicle.return',
    // Gap 1 (D-128 / §4.1): alta de stock propio y kilometraje inicial
    'dealership.vehicle.create',
    'dealership.vehicle.edit',
    'dealership.mileage.record',
    // D-144 (revisada 2026-12-22): corrección de VIN por permiso dedicado.
    'dealership.vehicle.vin.correct',
    // care episodes / vehicle history
    'care-episode.create',
    'history.view',
  ],
  admin: [
    'dealership.update',
    'dealership.members.invite',
    'dealership.vehicle.take',
    // Gap 1 (D-128 / §4.1)
    'dealership.vehicle.create',
    'dealership.vehicle.edit',
    'dealership.mileage.record',
    // D-144 (revisada 2026-12-22): corrección de VIN por permiso dedicado.
    'dealership.vehicle.vin.correct',
    'care-episode.create',
    'history.view',
  ],
  seller: [
    // D-TL-19: el vendedor también acepta QRs de TOMA (owner/admin/seller).
    'dealership.vehicle.take',
    'dealership.vehicle.sell',
    'dealership.vehicle.return',
    // Gap 1 (D-128 / §4.1)
    'dealership.vehicle.create',
    'dealership.vehicle.edit',
    'dealership.mileage.record',
    'care-episode.create',
    'history.view',
  ],
};

async function seedPermissions() {
  const duplicateCodes = permissions
    .map((p) => p.code)
    .filter((code, index, codes) => codes.indexOf(code) !== index);
  if (duplicateCodes.length > 0) {
    throw new Error(
      `Códigos de permiso duplicados en el catálogo: ${[
        ...new Set(duplicateCodes),
      ].join(', ')}`,
    );
  }

  await prisma.permission.createMany({
    data: permissions,
    skipDuplicates: true,
  });
  console.log(`  ✓ ${permissions.length} permissions seeded`);
}

async function seedSystemRoles() {
  const catalogCodes = new Set(permissions.map((p) => p.code));
  const unknownCodes = Object.values(systemRolePermissions)
    .flat()
    .filter((code) => !catalogCodes.has(code));
  if (unknownCodes.length > 0) {
    throw new Error(
      `systemRolePermissions referencia permisos fuera del catálogo: ${[
        ...new Set(unknownCodes),
      ].join(', ')}`,
    );
  }

  for (const role of systemRoles) {
    await prisma.systemRole.upsert({
      where: { type: role.type },
      update: {},
      create: role,
    });
  }
  console.log(`  ✓ ${systemRoles.length} system roles seeded`);

  const rolesByType = new Map(
    (await prisma.systemRole.findMany()).map((role) => [role.type, role]),
  );
  const permissionIdByCode = new Map(
    (await prisma.permission.findMany({ select: { id: true, code: true } })).map(
      (perm) => [perm.code, perm.id],
    ),
  );

  for (const [roleType, permissionCodes] of Object.entries(
    systemRolePermissions,
  )) {
    const role = rolesByType.get(roleType as SystemRoleType);
    if (!role) continue;

    const data = permissionCodes
      .map((code) => permissionIdByCode.get(code))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: role.id, permissionId }));

    await prisma.systemRolePermission.createMany({
      data,
      skipDuplicates: true,
    });
    console.log(`  ✓ ${data.length} permissions linked to ${roleType}`);
  }
}

/**
 * Catálogo de marcas y modelos de vehículos.
 *
 * Las marcas se derivan de `modelsData` (única fuente de verdad) y los modelos
 * se upsertean por su clave natural (brandId, slug). Idempotente.
 * Las versiones quedan fuera por ahora (pendiente de completar el catálogo).
 */
async function seedVehicleBrandsAndModels() {
  const brandSlugs = Array.from(new Set(modelsData.map((m) => m.brandSlug)));

  await prisma.vehicleBrand.createMany({
    data: brandSlugs.map((slug) => ({ name: slug.toUpperCase(), slug })),
    skipDuplicates: true,
  });
  const brandIdBySlug = new Map(
    (
      await prisma.vehicleBrand.findMany({
        where: { slug: { in: brandSlugs } },
        select: { id: true, slug: true },
      })
    ).map((brand) => [brand.slug, brand.id]),
  );

  const modelRows = modelsData
    .map((model) => {
      const brandId = brandIdBySlug.get(model.brandSlug);
      return brandId
        ? { brandId, name: model.name, slug: slugify(model.name) }
        : null;
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  await prisma.vehicleModel.createMany({
    data: modelRows,
    skipDuplicates: true,
  });

  // `modelsData` puede cambiar un nombre: sincronizamos solo las diferencias.
  const existingNames = new Map(
    (
      await prisma.vehicleModel.findMany({
        where: { brandId: { in: [...brandIdBySlug.values()] } },
        select: { brandId: true, slug: true, name: true },
      })
    ).map((model) => [`${model.brandId}:${model.slug}`, model.name]),
  );
  let updated = 0;
  for (const row of modelRows) {
    if (existingNames.get(`${row.brandId}:${row.slug}`) === row.name) continue;
    await prisma.vehicleModel.update({
      where: { brandId_slug: { brandId: row.brandId, slug: row.slug } },
      data: { name: row.name },
    });
    updated++;
  }

  console.log(
    `  ✓ ${brandSlugs.length} vehicle brands / ${modelRows.length} models seeded (${updated} updated)`,
  );
}

/**
 * Catálogo de especialidades (30). Natural key: `code` (único).
 * Idempotente: upsert por code.
 *
 * Nota: `code` es estable (identity de la fila) y NO debe renombrarse: talleres
 * y tipos de servicio se vinculan por code. Para sumar cobertura se agregan
 * nuevas entradas al final.
 */
async function seedSpecialties() {
  const specialtiesData = [
    {
      code: 'chapa_pintura',
      name: 'Chapa y Pintura',
      description: 'Reparación de carrocería y repintado',
    },
    {
      code: 'mecanica_general',
      name: 'Mecánica General',
      description: 'Mantenimiento y reparación mecánica integral',
    },
    {
      code: 'frenos',
      name: 'Frenos',
      description: 'Servicio de sistema de frenos',
    },
    {
      code: 'tren_delantero',
      name: 'Tren Delantero',
      description: 'Suspensión, dirección y alineación delantera',
    },
    {
      code: 'suspension',
      name: 'Suspensión',
      description: 'Reparación de amortiguadores y suspensiones',
    },
    {
      code: 'electricidad',
      name: 'Electricidad',
      description: 'Sistema eléctrico del vehículo',
    },
    {
      code: 'diagnostico',
      name: 'Diagnóstico',
      description: 'Escaneo y diagnóstico computarizado',
    },
    {
      code: 'diesel',
      name: 'Diésel',
      description: 'Servicio especializado en motores diésel',
    },
    {
      code: 'inyeccion',
      name: 'Inyección',
      description: 'Sistema de inyección electrónica',
    },
    {
      code: 'transmision',
      name: 'Transmisión',
      description: 'Caja y transmisión',
    },
    {
      code: 'aire_acondicionado',
      name: 'Aire Acondicionado',
      description: 'Climatización y aire acondicionado',
    },
    {
      code: 'llantas_balanceo',
      name: 'Llantas y Balanceo',
      description: 'Alineación, balanceo y rotación de llantas',
    },
    // ── Motriz / mecánica especializada ──
    {
      code: 'motor',
      name: 'Motor',
      description: 'Reparación y rectificación de motor',
    },
    {
      code: 'embrague',
      name: 'Embrague',
      description: 'Kit de embrague, collarín y volante',
    },
    {
      code: 'distribucion',
      name: 'Distribución',
      description: 'Correa, cadena y tensores de distribución',
    },
    {
      code: 'refrigeracion',
      name: 'Refrigeración',
      description: 'Radiador, bomba de agua, termostato y refrigerante',
    },
    {
      code: 'escape',
      name: 'Escape',
      description: 'Caño de escape, silenciador y catalizador',
    },
    {
      code: 'turbo',
      name: 'Turbo',
      description: 'Turbo, intercooler y sobrealimentación',
    },
    {
      code: 'direccion',
      name: 'Dirección',
      description: 'Cremallera, bomba y sistema de dirección',
    },
    // ── Energías y alimentación ──
    {
      code: 'gnc',
      name: 'GNC',
      description: 'Instalación, calibración y mantenimiento de gas',
    },
    {
      code: 'hibridos_electricos',
      name: 'Híbridos y Eléctricos',
      description: 'Vehículos híbridos y eléctricos, alta tensión',
    },
    // ── Carrocería, Interiores y accesorios ──
    {
      code: 'vidrios',
      name: 'Vidrios y Cristales',
      description: 'Parabrisas, cristales y polarizado',
    },
    {
      code: 'tapiceria',
      name: 'Tapicería',
      description: 'Tapizado de asientos, techo y alfombras',
    },
    {
      code: 'cerrajeria',
      name: 'Cerrajería',
      description: 'Apertura, llaves codificadas y cerraduras',
    },
    {
      code: 'audio_multimedia',
      name: 'Audio y Multimedia',
      description: 'Audio, multimedia, cámaras y sensores',
    },
    {
      code: 'detailing',
      name: 'Detailing',
      description: 'Lavado, pulido, polarizado y tratamiento cerámico',
    },
    {
      code: 'preparacion',
      name: 'Preparación de Venta',
      description: 'Acondicionamiento integral para venta',
    },
    {
      code: 'peritaje',
      name: 'Peritaje',
      description: 'Inspección y peritaje pre-compra',
    },
    // ── Especialidades por tipo de uso ──
    {
      code: 'vehiculos_comerciales',
      name: 'Vehículos Comerciales',
      description: 'Utilitarios, camionetas de trabajo y flotas',
    },
    {
      code: '4x4',
      name: '4x4 / Todo Terreno',
      description: 'Transmisión 4x4, diferenciales y preparación off-road',
    },
  ];

  const duplicateCodes = specialtiesData
    .map((s) => s.code)
    .filter((code, index, codes) => codes.indexOf(code) !== index);
  if (duplicateCodes.length > 0) {
    throw new Error(
      `Códigos de especialidad duplicados en el catálogo: ${[
        ...new Set(duplicateCodes),
      ].join(', ')}`,
    );
  }

  await prisma.specialty.createMany({
    data: specialtiesData,
    skipDuplicates: true,
  });

  const count = await prisma.specialty.count();
  console.log(
    `  ✓ ${count} specialties seeded (${specialtiesData.length} in catalog)`,
  );
}

/**
 * Catálogo de tipos de atención aprobado el 2026-11-01 (D-174, §7.3.4 del spec).
 * `specialties` son códigos de `Specialty`, no ids: el seed los resuelve por code.
 */
const serviceTypesCatalog: Array<{
  code: string;
  name: string;
  description: string;
  specialties: string[];
}> = [
  {
    code: 'cambio_aceite_filtros',
    name: 'Cambio de aceite y filtros',
    description: 'Service de aceite, filtro de aceite, aire y combustible',
    specialties: ['mecanica_general', 'motor'],
  },
  {
    code: 'frenos',
    name: 'Frenos (pastillas/discos)',
    description: 'Pastillas, discos, líquido y purgado de frenos',
    specialties: ['mecanica_general', 'frenos'],
  },
  {
    code: 'tren_delantero_suspension',
    name: 'Tren delantero y suspensión',
    description: 'Amortiguadores, bujes, rótulas y alineación',
    specialties: ['mecanica_general', 'tren_delantero', 'suspension'],
  },
  {
    code: 'distribucion_correa',
    name: 'Distribución / correa',
    description: 'Cambio de correa de distribución y tensores',
    specialties: ['mecanica_general', 'distribucion', 'motor'],
  },
  {
    code: 'aire_acondicionado',
    name: 'Aire acondicionado',
    description: 'Carga de gas, compresor y climatización',
    specialties: ['mecanica_general', 'aire_acondicionado'],
  },
  {
    code: 'embrague',
    name: 'Embrague',
    description: 'Kit de embrague, collarín y volante',
    specialties: ['mecanica_general', 'embrague', 'transmision'],
  },
  {
    code: 'reparacion_abolladuras',
    name: 'Reparación de abolladuras',
    description: 'Desabollado y reparación de paneles',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'pintura_panel',
    name: 'Pintura de panel',
    description: 'Pintura, igualación de color y pulido',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'reparacion_paragolpes',
    name: 'Reparación de paragolpes',
    description: 'Reparación, reemplazo y pintura de paragolpes',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'enderezado_chasis',
    name: 'Enderezado de chasis',
    description: 'Enderezado y alineación estructural',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'diagnostico_escanner',
    name: 'Diagnóstico por escáner',
    description: 'Lectura de códigos y diagnóstico electrónico',
    specialties: ['mecanica_general', 'electricidad', 'diagnostico'],
  },
  {
    code: 'bateria_alternador',
    name: 'Batería / alternador',
    description: 'Batería, alternador y sistema de carga',
    specialties: ['mecanica_general', 'electricidad'],
  },
  {
    code: 'luces_opticas',
    name: 'Luces y ópticas',
    description: 'Faros, lámparas, ópticas y señalización',
    specialties: ['electricidad'],
  },
  {
    code: 'cierre_centralizado_alarma',
    name: 'Cierre centralizado / alarma',
    description: 'Cierre centralizado, alarma y llave codificada',
    specialties: ['electricidad', 'cerrajeria'],
  },

  // ── Mantenimiento general / motor / distribución ──
  {
    code: 'service_inspeccion_10_puntos',
    name: 'Service e inspección de 10 puntos',
    description: 'Chequeo general de niveles, correas, luces y estado',
    specialties: ['mecanica_general'],
  },
  {
    code: 'cambio_bujias',
    name: 'Cambio de bujías',
    description: 'Bujías y cables de encendido',
    specialties: ['mecanica_general', 'inyeccion'],
  },
  {
    code: 'cambio_filtro_aire',
    name: 'Cambio de filtro de aire',
    description: 'Reemplazo del filtro de aire del motor',
    specialties: ['mecanica_general'],
  },
  {
    code: 'cambio_filtro_combustible',
    name: 'Cambio de filtro de combustible',
    description: 'Filtro de nafta o diésel',
    specialties: ['mecanica_general', 'inyeccion'],
  },
  {
    code: 'correa_accesorios',
    name: 'Correa de accesorios',
    description: 'Correa poly-V y tensor de accesorios',
    specialties: ['mecanica_general', 'distribucion'],
  },
  {
    code: 'mangueras_radiador',
    name: 'Mangueras de radiador',
    description: 'Mangueras, abrazaderas y purga del circuito',
    specialties: ['mecanica_general', 'refrigeracion'],
  },
  {
    code: 'soportes_motor',
    name: 'Soportes de motor',
    description: 'Reemplazo de tacos y soportes',
    specialties: ['mecanica_general', 'motor'],
  },
  {
    code: 'junta_tapa',
    name: 'Junta de tapa',
    description: 'Junta de tapa de cilindros y ajuste',
    specialties: ['motor'],
  },
  {
    code: 'rectificacion_motor',
    name: 'Rectificación de motor',
    description: 'Rectificado de block y tapa',
    specialties: ['motor'],
  },
  {
    code: 'cambio_pistones',
    name: 'Cambio de pistones y aros',
    description: 'Pistones, aros y camisas',
    specialties: ['motor'],
  },
  {
    code: 'reparacion_valvulas',
    name: 'Reparación de válvulas',
    description: 'Asientos, guías y regulación de válvulas',
    specialties: ['motor'],
  },
  {
    code: 'cadena_tensores',
    name: 'Cadena y tensores',
    description: 'Cadena de distribución y tensores',
    specialties: ['distribucion', 'motor'],
  },
  {
    code: 'cambio_bomba_agua',
    name: 'Cambio de bomba de agua',
    description: 'Bomba de agua y refrigerante',
    specialties: ['refrigeracion', 'distribucion'],
  },

  // ── Frenos ──
  {
    code: 'cambio_pastillas_discos',
    name: 'Cambio de pastillas y discos',
    description: 'Pastillas, discos y rectificación',
    specialties: ['frenos'],
  },
  {
    code: 'purgado_liquido_frenos',
    name: 'Purgado y líquido de frenos',
    description: 'Sangrado del circuito y cambio de líquido',
    specialties: ['frenos'],
  },
  {
    code: 'reparacion_calipers',
    name: 'Reparación de cáliper',
    description: 'Cáliper, pistones y sellos',
    specialties: ['frenos'],
  },
  {
    code: 'cambio_bomba_frenos',
    name: 'Cambio de bomba de frenos',
    description: 'Bomba y cilindro maestro',
    specialties: ['frenos'],
  },
  {
    code: 'freno_mano',
    name: 'Freno de mano',
    description: 'Ajuste y reparación del freno de estacionamiento',
    specialties: ['frenos'],
  },
  {
    code: 'reparacion_abs',
    name: 'Reparación de ABS',
    description: 'Módulo, sensores y diagnóstico del ABS',
    specialties: ['frenos', 'diagnostico', 'electricidad'],
  },

  // ── Tren delantero / suspensión / dirección / llantas ──
  {
    code: 'cambio_amortiguadores',
    name: 'Cambio de amortiguadores',
    description: 'Amortiguadores y kits de montaje',
    specialties: ['suspension', 'tren_delantero'],
  },
  {
    code: 'bujes_rotulas',
    name: 'Bujes y rótulas',
    description: 'Bujes, rótulas y parrillas',
    specialties: ['tren_delantero', 'suspension'],
  },
  {
    code: 'alineacion',
    name: 'Alineación',
    description: 'Alineación de dirección y convergencia',
    specialties: ['llantas_balanceo', 'tren_delantero'],
  },
  {
    code: 'balanceo',
    name: 'Balanceo',
    description: 'Balanceo de ruedas y contrapesos',
    specialties: ['llantas_balanceo'],
  },
  {
    code: 'rotacion_llantas',
    name: 'Rotación de llantas',
    description: 'Rotación y control de desgaste',
    specialties: ['llantas_balanceo'],
  },
  {
    code: 'cambio_neumaticos',
    name: 'Cambio de neumáticos',
    description: 'Desmontaje, montaje y válvulas',
    specialties: ['llantas_balanceo'],
  },
  {
    code: 'reparacion_direccion',
    name: 'Reparación de dirección',
    description: 'Cremallera y componentes de dirección',
    specialties: ['direccion', 'tren_delantero'],
  },
  {
    code: 'cambio_bomba_direccion',
    name: 'Cambio de bomba de dirección',
    description: 'Bomba hidráulica o eléctrica',
    specialties: ['direccion'],
  },
  {
    code: 'espirales_resortes',
    name: 'Espirales y resortes',
    description: 'Espirales, resortes y asientos',
    specialties: ['suspension'],
  },

  // ── Electricidad / diagnóstico ──
  {
    code: 'reparacion_arranque',
    name: 'Reparación de arranque',
    description: 'Burro de arranque y solenoide',
    specialties: ['electricidad'],
  },
  {
    code: 'motor_limpiaparabrisas',
    name: 'Motor de limpiaparabrisas',
    description: 'Motor, brazo y plumillas',
    specialties: ['electricidad'],
  },
  {
    code: 'fusibles_relays',
    name: 'Fusibles y relays',
    description: 'Revisión de fusibles, relays y continuidad',
    specialties: ['electricidad'],
  },
  {
    code: 'diagnostico_inyeccion',
    name: 'Diagnóstico de inyección',
    description: 'Fallas de inyección y encendido',
    specialties: ['diagnostico', 'inyeccion'],
  },
  {
    code: 'calibracion_sensores',
    name: 'Calibración de sensores',
    description: 'Sensores de motor y calibración',
    specialties: ['diagnostico', 'electricidad'],
  },
  {
    code: 'programacion_modulos',
    name: 'Programación de módulos',
    description: 'Codificación y programación de ECU/módulos',
    specialties: ['diagnostico', 'electricidad'],
  },

  // ── Diésel / inyección / turbo ──
  {
    code: 'inyeccion_diesel',
    name: 'Inyección diésel',
    description: 'Sistema de inyección diésel',
    specialties: ['diesel', 'inyeccion'],
  },
  {
    code: 'bombas_inyectoras',
    name: 'Bombas e inyectores',
    description: 'Bomba inyectora e inyectores',
    specialties: ['diesel', 'inyeccion'],
  },
  {
    code: 'limpieza_toberas',
    name: 'Limpieza de toberas',
    description: 'Limpieza y calibración de toberas',
    specialties: ['diesel', 'inyeccion'],
  },
  {
    code: 'reparacion_turbo',
    name: 'Reparación de turbo',
    description: 'Turbo, wastegate y actuador',
    specialties: ['turbo', 'diesel', 'motor'],
  },
  {
    code: 'intercooler',
    name: 'Intercooler',
    description: 'Intercooler y conductos de admisión',
    specialties: ['turbo', 'refrigeracion'],
  },

  // ── Transmisión / embrague ──
  {
    code: 'reparacion_caja_manual',
    name: 'Reparación de caja manual',
    description: 'Caja manual, sincronizados y rulemanes',
    specialties: ['transmision'],
  },
  {
    code: 'reparacion_caja_automatica',
    name: 'Reparación de caja automática',
    description: 'Caja automática, mecatrónica y diagnóstico',
    specialties: ['transmision', 'diagnostico'],
  },
  {
    code: 'cambio_aceite_caja',
    name: 'Cambio de aceite de caja',
    description: 'Aceite y filtro de caja manual o automática',
    specialties: ['transmision'],
  },
  {
    code: 'homocineticas',
    name: 'Homocinéticas',
    description: 'Juntas homocinéticas y semiejes',
    specialties: ['transmision', 'tren_delantero'],
  },
  {
    code: 'purga_hidraulica_embrague',
    name: 'Purga hidráulica de embrague',
    description: 'Bomba y purga del circuito de embrague',
    specialties: ['embrague', 'transmision'],
  },
  {
    code: 'reparacion_diferencial',
    name: 'Reparación de diferencial',
    description: 'Diferencial, corona y piñón',
    specialties: ['transmision', '4x4'],
  },

  // ── Chapa y pintura / vidrios ──
  {
    code: 'pulido_abrillantado',
    name: 'Pulido y abrillantado',
    description: 'Pulido de pintura y abrillantado',
    specialties: ['chapa_pintura', 'detailing'],
  },
  {
    code: 'reparacion_puerta',
    name: 'Reparación de puerta',
    description: 'Desabollado y ajuste de puerta',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'soldadura_estructural',
    name: 'Soldadura estructural',
    description: 'Soldadura de chasis y estructura',
    specialties: ['chapa_pintura'],
  },
  {
    code: 'cambio_cristales',
    name: 'Cambio de cristales',
    description: 'Cristales laterales y traseros',
    specialties: ['vidrios', 'chapa_pintura'],
  },
  {
    code: 'cambio_parabrisas',
    name: 'Cambio de parabrisas',
    description: 'Parabrisas y sellado',
    specialties: ['vidrios'],
  },
  {
    code: 'reparacion_parabrisas',
    name: 'Reparación de parabrisas',
    description: 'Reparación de fisuras y picaduras',
    specialties: ['vidrios'],
  },
  {
    code: 'polarizado',
    name: 'Polarizado',
    description: 'Polarizado de vidrios',
    specialties: ['vidrios', 'detailing'],
  },

  // ── Tapicería / cerrajería / audio / detailing ──
  {
    code: 'tapizado_asientos',
    name: 'Tapizado de asientos',
    description: 'Tapizado y reparación de asientos',
    specialties: ['tapiceria'],
  },
  {
    code: 'techo_interior',
    name: 'Techo interior',
    description: 'Tapizado de techo interior',
    specialties: ['tapiceria'],
  },
  {
    code: 'alfombras',
    name: 'Alfombras',
    description: 'Alfombras y aislación interior',
    specialties: ['tapiceria'],
  },
  {
    code: 'apertura_vehiculo',
    name: 'Apertura de vehículo',
    description: 'Apertura sin daño ante llave perdida',
    specialties: ['cerrajeria'],
  },
  {
    code: 'copia_llaves_codificadas',
    name: 'Copia de llaves codificadas',
    description: 'Copia y codificación de llaves',
    specialties: ['cerrajeria', 'electricidad'],
  },
  {
    code: 'cambio_cerradura',
    name: 'Cambio de cerradura',
    description: 'Cerraduras y cilindros',
    specialties: ['cerrajeria'],
  },
  {
    code: 'instalacion_audio',
    name: 'Instalación de audio',
    description: 'Parlantes, amplificadores y subwoofer',
    specialties: ['audio_multimedia', 'electricidad'],
  },
  {
    code: 'instalacion_multimedia',
    name: 'Instalación de multimedia',
    description: 'Pantalla, Android Auto/CarPlay',
    specialties: ['audio_multimedia', 'electricidad'],
  },
  {
    code: 'camaras_sensores',
    name: 'Cámaras y sensores de estacionamiento',
    description: 'Cámara de retroceso y sensores',
    specialties: ['audio_multimedia', 'electricidad'],
  },
  {
    code: 'lavado_completo',
    name: 'Lavado completo',
    description: 'Lavado exterior e interior',
    specialties: ['detailing'],
  },
  {
    code: 'encerado_pulido',
    name: 'Encerado y pulido',
    description: 'Encerado y corrección de pintura',
    specialties: ['detailing'],
  },
  {
    code: 'limpieza_interior',
    name: 'Limpieza interior',
    description: 'Limpieza profunda de interiores',
    specialties: ['detailing', 'tapiceria'],
  },
  {
    code: 'tratamiento_ceramico',
    name: 'Tratamiento cerámico',
    description: 'Recubrimiento cerámico de pintura',
    specialties: ['detailing', 'chapa_pintura'],
  },

  // ── Preparación / peritaje / 4x4 / comerciales ──
  {
    code: 'preparacion_venta',
    name: 'Preparación para venta',
    description: 'Acondicionamiento mecánico y estético para venta',
    specialties: ['preparacion', 'detailing'],
  },
  {
    code: 'acondicionamiento_venta',
    name: 'Acondicionamiento integral para venta',
    description: 'Interior, exterior y mecánica para venta',
    specialties: ['preparacion', 'detailing', 'tapiceria'],
  },
  {
    code: 'peritaje_precompra',
    name: 'Peritaje pre-compra',
    description: 'Inspección mecánica, estructural y electrónica',
    specialties: ['peritaje', 'diagnostico'],
  },
  {
    code: 'verificacion_tecnica',
    name: 'Verificación técnica',
    description: 'Revisión previa a la verificación técnica',
    specialties: ['peritaje'],
  },
  {
    code: 'revision_4x4',
    name: 'Revisión 4x4',
    description: 'Transferencia, diferenciales y tren delantero',
    specialties: ['4x4', 'tren_delantero', 'transmision'],
  },
  {
    code: 'preparacion_offroad',
    name: 'Preparación off-road',
    description: 'Suspensión, accesorios y protecciones 4x4',
    specialties: ['4x4', 'suspension'],
  },
  {
    code: 'mantenimiento_comercial',
    name: 'Mantenimiento de vehículo comercial',
    description: 'Service para utilitarios y flotas',
    specialties: ['vehiculos_comerciales', 'mecanica_general'],
  },
  {
    code: 'frenos_comercial',
    name: 'Frenos de vehículo comercial',
    description: 'Frenos y aire para utilitarios/camiones',
    specialties: ['vehiculos_comerciales', 'frenos'],
  },

  // ── GNC / híbridos / clima / escape / refrigeración ──
  {
    code: 'instalacion_gnc',
    name: 'Instalación de GNC',
    description: 'Equipo de gas y habilitación',
    specialties: ['gnc'],
  },
  {
    code: 'calibracion_gnc',
    name: 'Calibración de GNC',
    description: 'Calibración de equipo de gas',
    specialties: ['gnc', 'inyeccion'],
  },
  {
    code: 'mantenimiento_hibrido',
    name: 'Mantenimiento híbrido',
    description: 'Service de vehículos híbridos',
    specialties: ['hibridos_electricos', 'diagnostico', 'electricidad'],
  },
  {
    code: 'bateria_alta_tension',
    name: 'Batería de alta tensión',
    description: 'Diagnóstico y servicio de batería HV',
    specialties: ['hibridos_electricos', 'electricidad'],
  },
  {
    code: 'carga_gas_ac',
    name: 'Carga de gas A/C',
    description: 'Carga y control de fugas de aire acondicionado',
    specialties: ['aire_acondicionado'],
  },
  {
    code: 'reparacion_compresor_ac',
    name: 'Reparación de compresor A/C',
    description: 'Compresor, embrague y condensador',
    specialties: ['aire_acondicionado'],
  },
  {
    code: 'filtro_habitaculo',
    name: 'Filtro de habitáculo',
    description: 'Filtro de aire del habitáculo',
    specialties: ['aire_acondicionado', 'mecanica_general'],
  },
  {
    code: 'reparacion_escape',
    name: 'Reparación de escape',
    description: 'Cañerías y uniones de escape',
    specialties: ['escape'],
  },
  {
    code: 'cambio_catalizador',
    name: 'Cambio de catalizador',
    description: 'Catalizador y sensor de oxígeno',
    specialties: ['escape', 'inyeccion'],
  },
  {
    code: 'silenciador',
    name: 'Silenciador',
    description: 'Silenciador y resonador',
    specialties: ['escape'],
  },
  {
    code: 'reparacion_radiador',
    name: 'Reparación de radiador',
    description: 'Radiador, limpieza y estanqueidad',
    specialties: ['refrigeracion'],
  },
  {
    code: 'termostato',
    name: 'Termostato',
    description: 'Termostato y circuito de refrigeración',
    specialties: ['refrigeracion', 'motor'],
  },
  {
    code: 'limpieza_inyectores',
    name: 'Limpieza de inyectores',
    description: 'Limpieza y calibración de inyectores nafta',
    specialties: ['inyeccion', 'mecanica_general'],
  },
];

/**
 * Siembra el catálogo de tipos de atención y sus vínculos M:N con `Specialty`.
 * Idempotente: upsert por `code` y por el par (serviceTypeId, specialtyId).
 * No crea especialidades: falla con mensaje claro si falta alguna.
 */
async function seedServiceTypes() {
  const duplicateCodes = serviceTypesCatalog
    .map((item) => item.code)
    .filter((code, index, codes) => codes.indexOf(code) !== index);
  if (duplicateCodes.length > 0) {
    throw new Error(
      `Códigos de tipo de atención duplicados en el catálogo: ${[
        ...new Set(duplicateCodes),
      ].join(', ')}`,
    );
  }

  const specialtyCodes = Array.from(
    new Set(serviceTypesCatalog.flatMap((item) => item.specialties)),
  );
  const specialties = await prisma.specialty.findMany({
    where: { code: { in: specialtyCodes } },
  });
  const specialtiesByCode = new Map(specialties.map((s) => [s.code, s]));

  const missing = specialtyCodes.filter((code) => !specialtiesByCode.has(code));
  if (missing.length > 0) {
    throw new Error(
      `Faltan especialidades requeridas por el catálogo de tipos de atención: ${missing.join(
        ', ',
      )}. Corré seedSpecialties() antes de seedServiceTypes().`,
    );
  }

  await prisma.serviceType.createMany({
    data: serviceTypesCatalog.map(({ code, name, description }) => ({
      code,
      name,
      description,
    })),
    skipDuplicates: true,
  });
  const serviceTypeIdByCode = new Map(
    (
      await prisma.serviceType.findMany({
        where: { code: { in: serviceTypesCatalog.map((item) => item.code) } },
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          isActive: true,
        },
      })
    ).map((serviceType) => [serviceType.code, serviceType]),
  );

  // El catálogo en código es la fuente de verdad: sincronizamos diferencias.
  for (const item of serviceTypesCatalog) {
    const current = serviceTypeIdByCode.get(item.code);
    if (
      !current ||
      (current.name === item.name &&
        current.description === item.description &&
        current.isActive)
    ) {
      continue;
    }
    await prisma.serviceType.update({
      where: { code: item.code },
      data: {
        name: item.name,
        description: item.description,
        isActive: true,
      },
    });
  }

  const linkRows = serviceTypesCatalog.flatMap((item) => {
    const serviceType = serviceTypeIdByCode.get(item.code);
    if (!serviceType) return [];
    return item.specialties
      .map((code) => specialtiesByCode.get(code))
      .filter((specialty): specialty is NonNullable<typeof specialty> =>
        Boolean(specialty),
      )
      .map((specialty) => ({
        serviceTypeId: serviceType.id,
        specialtyId: specialty.id,
      }));
  });
  await prisma.serviceTypeSpecialty.createMany({
    data: linkRows,
    skipDuplicates: true,
  });
  const links = linkRows.length;

  console.log(
    `  ✓ ${serviceTypesCatalog.length} service types / ${links} specialty links seeded`,
  );

  // Cobertura: cada especialidad del catálogo debería ofrecer al menos un tipo.
  const coverage = new Map<string, number>();
  for (const item of serviceTypesCatalog) {
    for (const specialtyCode of item.specialties) {
      coverage.set(specialtyCode, (coverage.get(specialtyCode) ?? 0) + 1);
    }
  }
  const allSpecialties = await prisma.specialty.findMany({
    select: { code: true },
  });
  const uncovered = allSpecialties
    .map((s) => s.code)
    .filter((code) => !coverage.has(code));
  if (uncovered.length > 0) {
    console.warn(
      `  ! Especialidades sin tipos de atención asociados: ${uncovered.join(
        ', ',
      )}`,
    );
  } else {
    console.log(
      `  ✓ All ${allSpecialties.length} specialties have at least 1 service type`,
    );
  }
}

async function seedSystemWorkshopRolePermissions() {
  const roles = await prisma.workshopRole.findMany({
    where: { isSystem: true },
  });

  const permissionCodes = Array.from(
    new Set(Object.values(systemWorkshopRolePermissions).flat()),
  );
  const catalogCodes = new Set(permissions.map((p) => p.code));
  const missing = permissionCodes.filter((code) => !catalogCodes.has(code));
  if (missing.length > 0) {
    throw new Error(
      `systemWorkshopRolePermissions referencia permisos fuera del catálogo: ${missing.join(
        ', ',
      )}`,
    );
  }
  const permissionsByCode = new Map(
    (
      await prisma.permission.findMany({
        where: { code: { in: permissionCodes } },
      })
    ).map((p) => [p.code, p]),
  );

  let linked = 0;
  for (const role of roles) {
    const data = (systemWorkshopRolePermissions[role.code] ?? [])
      .map((code) => permissionsByCode.get(code))
      .filter((permission): permission is NonNullable<typeof permission> =>
        Boolean(permission),
      )
      .map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      }));
    if (data.length === 0) continue;

    await prisma.workshopRolePermission.createMany({
      data,
      skipDuplicates: true,
    });
    linked += data.length;
  }

  console.log(`  ✓ ${linked} system workshop role → permission links seeded`);
}

async function seedSystemDealershipRolePermissions() {
  const roles = await prisma.dealershipRole.findMany({
    where: { isSystem: true },
  });

  const permissionCodes = Array.from(
    new Set(Object.values(systemDealershipRolePermissions).flat()),
  );
  const catalogCodes = new Set(permissions.map((p) => p.code));
  const missing = permissionCodes.filter((code) => !catalogCodes.has(code));
  if (missing.length > 0) {
    throw new Error(
      `systemDealershipRolePermissions referencia permisos fuera del catálogo: ${missing.join(
        ', ',
      )}`,
    );
  }
  const permissionsByCode = new Map(
    (
      await prisma.permission.findMany({
        where: { code: { in: permissionCodes } },
      })
    ).map((p) => [p.code, p]),
  );

  let linked = 0;
  for (const role of roles) {
    const data = (systemDealershipRolePermissions[role.code] ?? [])
      .map((code) => permissionsByCode.get(code))
      .filter((permission): permission is NonNullable<typeof permission> =>
        Boolean(permission),
      )
      .map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      }));
    if (data.length === 0) continue;

    await prisma.dealershipRolePermission.createMany({
      data,
      skipDuplicates: true,
    });
    linked += data.length;
  }

  console.log(`  ✓ ${linked} system dealership role → permission links seeded`);
}

async function main() {
  console.log('\n🌱 Seeding database...\n');

  // RBAC de plataforma: catálogo completo de permisos + 4 roles de sistema.
  await seedPermissions();
  await seedSystemRoles();

  // Matrices de roles de taller/concesionaria. Se aplican a los roles
  // `isSystem` existentes; si todavía no hay organizaciones, no hacen nada.
  await seedSystemWorkshopRolePermissions();
  await seedSystemDealershipRolePermissions();

  // Catálogos base.
  await seedVehicleBrandsAndModels();
  await seedSpecialties();
  await seedServiceTypes();

  console.log('\n✅ Seed completed successfully\n');
}

main()
  .catch((e) => {
    console.error('\n❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
