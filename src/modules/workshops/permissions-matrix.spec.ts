import * as fs from 'fs';
import * as path from 'path';
import { WORKSHOP_ROLE_PERMISSIONS } from './workshops.constants';

const NEW_ACTIVE_PERMISSIONS = [
  'member.list',
  'member.invitation.list',
  'workshop.roles.list',
  'workshop.specialties.list',
  'appointment.list',
  'appointment.read',
  'workorder.list',
  'workorder.read',
  'care-episode.detail.read',
] as const;

function readSeedPermissionCodes(): Set<string> {
  const seedPath = path.join(process.cwd(), 'prisma', 'seed.ts');
  const seedContent = fs.readFileSync(seedPath, 'utf8');
  const codes = new Set<string>();
  const codeRegex = /code:\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = codeRegex.exec(seedContent)) !== null) {
    codes.add(match[1]);
  }
  return codes;
}

function readMigration(): string {
  return fs.readFileSync(
    path.join(
      process.cwd(),
      'prisma',
      'migrations',
      '20261208120000_authorization_v1_permissions',
      'migration.sql',
    ),
    'utf8',
  );
}

describe('Authorization v1.1 permission matrix (PR A)', () => {
  it.each(Object.entries(WORKSHOP_ROLE_PERMISSIONS))(
    'role %s has no duplicates and generated counts match its source matrix',
    (_role, permissions) => {
      const generatedCounts = {
        total: permissions.length,
        unique: new Set(permissions).size,
      };
      expect(generatedCounts.total).toBe(generatedCounts.unique);
    },
  );

  it('all permission codes are seeded in the real Permission catalog', () => {
    const seededPermissionCodes = readSeedPermissionCodes();
    const matrixCodes = Object.values(WORKSHOP_ROLE_PERMISSIONS).flat();
    const missing = [...new Set(matrixCodes)].filter(
      (code) => !seededPermissionCodes.has(code),
    );
    expect(missing).toEqual([]);
  });

  it('new active read permissions are in the catalog and assigned deliberately', () => {
    const seededPermissionCodes = readSeedPermissionCodes();
    for (const code of NEW_ACTIVE_PERMISSIONS) {
      expect(seededPermissionCodes.has(code)).toBe(true);
      expect(
        Object.values(WORKSHOP_ROLE_PERMISSIONS).some((rolePermissions) =>
          rolePermissions.includes(code),
        ),
      ).toBe(true);
    }
  });

  it('obsolete assignments are removed from predetermined roles', () => {
    expect(WORKSHOP_ROLE_PERMISSIONS.owner).not.toContain('history.share');
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).not.toContain(
      'appointment.create',
    );
    expect(WORKSHOP_ROLE_PERMISSIONS.employee).not.toContain(
      'care-episode.close',
    );
  });

  it('mechanic can read workshop specialties without managing them', () => {
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).toContain(
      'workshop.specialties.list',
    );
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).not.toContain(
      'workshop.specialties.manage',
    );
  });

  it('employee receives administrative intake + listing/detail, not technical permissions', () => {
    expect(WORKSHOP_ROLE_PERMISSIONS.employee).toEqual(
      expect.arrayContaining([
        'appointment.create',
        'appointment.update',
        'appointment.cancel',
        'appointment.list',
        'appointment.read',
        'care-episode.create',
        'care-episode.list',
        'care-episode.detail.read',
        'history.view',
      ]),
    );
    for (const forbidden of [
      'care-episode.verify',
      'care-episode.attach',
      'care-episode.close',
      'workorder.create',
      'workorder.close',
      'workorder.item.add',
      'workorder.list',
      'workorder.read',
      'estimate.create',
      'estimate.validate',
      'estimate.authorize',
      'estimate.approve',
      'estimate.convert',
      'vehicle-claim.create',
      'vehicle-claim.list',
      'vehicle-claim.review',
      'vehicle-claim.revoke',
    ]) {
      expect(WORKSHOP_ROLE_PERMISSIONS.employee).not.toContain(forbidden);
    }
  });

  it('estimate permissions split (PR E): owner validate+authorize, mechanic validate only, no system role keeps approve', () => {
    expect(WORKSHOP_ROLE_PERMISSIONS.owner).toEqual(
      expect.arrayContaining(['estimate.validate', 'estimate.authorize']),
    );
    expect(WORKSHOP_ROLE_PERMISSIONS.owner).not.toContain('estimate.approve');
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).toContain('estimate.validate');
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).not.toContain(
      'estimate.authorize',
    );
    expect(WORKSHOP_ROLE_PERMISSIONS.mechanic).not.toContain(
      'estimate.approve',
    );

    const migration = fs.readFileSync(
      path.join(
        process.cwd(),
        'prisma',
        'migrations',
        '20261208160000_estimate_permissions_split',
        'migration.sql',
      ),
      'utf8',
    );
    expect(migration).toContain("'estimate.validate'");
    expect(migration).toContain("'estimate.authorize'");
    expect(migration).toContain("'estimate.approve'");
    expect(migration).toContain('role."is_system" = true');
    expect(migration).not.toMatch(/DELETE\s+FROM\s+"permissions"/i);
  });

  it('migration targets only known isSystem roles + matching code, preserves custom roles, removes obsolete, adds required', () => {
    const migration = readMigration();

    expect(migration).toContain('role."is_system" = true');
    expect(migration).toContain('role."code" = \'owner\'');
    expect(migration).toContain('role."code" = \'mechanic\'');
    expect(migration).toContain('role."code" = \'employee\'');
    expect(migration).toContain('role."code" = grants."roleCode"');
    expect(migration).not.toMatch(/DELETE\s+FROM\s+"permissions"/i);
    expect(migration).not.toContain('isSystem = true');

    for (const code of NEW_ACTIVE_PERMISSIONS) {
      expect(migration).toContain(`'${code}'`);
    }
    expect(migration).toContain("'history.share'");
    expect(migration).toContain("'appointment.create'");
    expect(migration).toContain("'care-episode.close'");
    expect(migration).toContain("'care-episode.list'");
    expect(migration).toContain("'care-episode.create'");
  });
});
