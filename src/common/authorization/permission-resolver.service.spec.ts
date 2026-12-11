import { PermissionResolver } from './permission-resolver.service';

/**
 * PermissionResolver — fuente única de permisos efectivos de PermissionsGuard
 * y ConditionalPermissionsGuard. Un miembro inactivo NO aporta permisos.
 */
describe('PermissionResolver', () => {
  let resolver: PermissionResolver;
  let cache: { get: jest.Mock; set: jest.Mock };
  let prisma: {
    systemRoleAssignment: { findMany: jest.Mock };
    workshopMember: { findUnique: jest.Mock };
    dealershipMember: { findUnique: jest.Mock };
  };

  const systemAssignment = (type: string, code: string) => ({
    role: {
      type,
      permissions: [{ permission: { code } }],
    },
  });

  const workshopMember = (status: string, codes: string[]) => ({
    status,
    role: { permissions: codes.map((code) => ({ permission: { code } })) },
  });

  beforeEach(() => {
    cache = { get: jest.fn().mockReturnValue(undefined), set: jest.fn() };
    prisma = {
      systemRoleAssignment: { findMany: jest.fn().mockResolvedValue([]) },
      workshopMember: { findUnique: jest.fn().mockResolvedValue(null) },
      dealershipMember: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    resolver = new PermissionResolver(prisma as any, cache as any);
  });

  it('usa las mismas claves de caché que PermissionsGuard', () => {
    expect(resolver.cacheKey('u-1', {})).toBe('u-1');
    expect(resolver.cacheKey('u-1', { workshopId: 'w-1' })).toBe('u-1:w-1');
    expect(resolver.cacheKey('u-1', { dealershipId: 'd-1' })).toBe(
      'u-1:dealership:d-1',
    );
  });

  it('cache hit → no consulta la base', async () => {
    const cached = { systemRoles: [], permissions: new Set(['member.list']) };
    cache.get.mockReturnValue(cached);

    await expect(
      resolver.resolve('u-1', { workshopId: 'w-1' }),
    ).resolves.toBe(cached);
    expect(prisma.systemRoleAssignment.findMany).not.toHaveBeenCalled();
  });

  it('miembro activo de taller aporta permisos y guarda en caché', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      workshopMember('active', ['care-episode.list']),
    );
    prisma.systemRoleAssignment.findMany.mockResolvedValue([
      systemAssignment('user', 'admin.workshops.list'),
    ]);

    const result = await resolver.resolve('u-1', { workshopId: 'w-1' });

    expect(result.systemRoles).toEqual(['user']);
    expect([...result.permissions].sort()).toEqual([
      'admin.workshops.list',
      'care-episode.list',
    ]);
    expect(cache.set).toHaveBeenCalledWith('u-1:w-1', result);
  });

  it('miembro inactivo de taller NO aporta permisos (fail-closed)', async () => {
    prisma.workshopMember.findUnique.mockResolvedValue(
      workshopMember('inactive', ['care-episode.list']),
    );

    const result = await resolver.resolve('u-1', { workshopId: 'w-1' });

    expect([...result.permissions]).toEqual([]);
  });

  it('miembro activo de concesionaria aporta permisos con clave dealership', async () => {
    prisma.dealershipMember.findUnique.mockResolvedValue(
      workshopMember('active', ['dealership.vehicle.sell']),
    );

    const result = await resolver.resolve('u-1', { dealershipId: 'd-1' });

    expect([...result.permissions]).toEqual(['dealership.vehicle.sell']);
    expect(prisma.workshopMember.findUnique).not.toHaveBeenCalled();
  });
});
