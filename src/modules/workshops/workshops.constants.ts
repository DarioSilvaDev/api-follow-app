/**
 * Constantes compartidas del módulo Workshop (D-106 admin onboarding).
 *
 * Extraídas de la matriz del seed `systemWorkshopRolePermissions`
 * (owner 100 > mechanic 50 > employee 30). El onboarding admin y el seed
 * deben usar EXACTAMENTE los mismos roles/permisos por defecto de un taller.
 *
 * NOTA: el repository del alta rápida legacy (`PrismaWorkshopRepository.create`)
 * usa códigos divergentes (admin/mechanic/receptionist/viewer). Ese flujo se
 * retira con D-106 (alta self-service fuera); el onboarding admin NO reutiliza
 * esos códigos para no duplicar la divergencia documentada en el seed.
 */
export const WORKSHOP_DEFAULT_ROLES = [
  { code: 'owner', name: 'Owner', priority: 100 },
  { code: 'mechanic', name: 'Mechanic', priority: 50 },
  { code: 'employee', name: 'Employee', priority: 30 },
];

// D-8 / Fase D: set operativo de recuperación. El rol sistémico `owner` no
// puede perder ninguno de estos permisos (409), porque sin ellos nadie del
// taller podría volver a administrarlo desde la app. `member.remove` permite
// dar de baja a un miembro comprometido (R1 sigue impidiendo quitar al último
// Owner); `member.invite` permite sumar otra persona si el único Owner pierde
// su cuenta. `workshop.roles.delete` queda fuera a propósito: es destructivo,
// no recupera nada.
export const OWNER_RECOVERY_PERMISSIONS = [
  'member.role.update',
  'member.remove',
  'member.invite',
  'member.list',
  'workshop.roles.update',
  'workshop.roles.list',
] as const;

// D-024 A1 + Security Review items 1 & 8: matriz de permisos de los roles
// sistémicos de taller (espejo del seed `systemWorkshopRolePermissions`).
// No incluye `admin.workshops.*` (permisos a nivel platform, son de sistema).
export const WORKSHOP_ROLE_PERMISSIONS: Record<string, string[]> = {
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
    // care episodes (vehicle check-in / verify owner-recorded records)
    'care-episode.create',
    'care-episode.verify',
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
    // workshop (lectura de especialidades; alta/baja siguen en
    // workshop.specialties.manage, exclusivo de owner)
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
  // D-TL-7 / AC-10: la matriz `employee` es el label UI "Recepcionista" (el
  // label es mapeo frontend; el `name` del rol en BD no cambia). Los permisos
  // appointment.update/cancel ya existen como filas de permission (seed §216/223);
  // el seed `systemWorkshopRolePermissions` es el espejo y usa `upsert`.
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
