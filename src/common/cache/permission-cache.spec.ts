import { PermissionCache } from './permission-cache';
import { ResolvedPermissions } from '../types/auth.types';

/**
 * Contrato de invalidación del `PermissionCache`. Hay ~20 call sites que
 * dependen de estas semánticas (revocar rol, sacar miembro, reasignar rol…):
 * si `invalidateUser` dejara una clave con scope viva, un permiso revocado
 * seguiría vigente hasta el TTL.
 */
describe('PermissionCache', () => {
  let cache: PermissionCache;

  const resolved = (role: string): ResolvedPermissions => ({
    systemRoles: [role],
    permissions: new Set<string>([`${role}:read`]),
  });

  beforeEach(() => {
    cache = new PermissionCache();
  });

  it('guarda y devuelve por clave', () => {
    const perms = resolved('owner');
    cache.set('u1', perms);
    expect(cache.get('u1')).toBe(perms);
  });

  it('invalidateUser borra la clave sin scope y todas las de scope', () => {
    cache.set('u1', resolved('user'));
    cache.set('u1:w1', resolved('owner'));
    cache.set('u1:w2', resolved('mechanic'));
    cache.set('u1:dealership:d1', resolved('admin'));

    cache.invalidateUser('u1');

    expect(cache.get('u1')).toBeUndefined();
    expect(cache.get('u1:w1')).toBeUndefined();
    expect(cache.get('u1:w2')).toBeUndefined();
    expect(cache.get('u1:dealership:d1')).toBeUndefined();
  });

  it('invalidateUser no toca a otros usuarios', () => {
    cache.set('u1:w1', resolved('owner'));
    cache.set('u2:w1', resolved('mechanic'));
    cache.set('u10:w1', resolved('admin'));

    cache.invalidateUser('u1');

    expect(cache.get('u2:w1')).toEqual(resolved('mechanic'));
    expect(cache.get('u10:w1')).toEqual(resolved('admin'));
  });

  it('invalidate borra una única clave', () => {
    cache.set('u1:w1', resolved('owner'));
    cache.set('u1:w2', resolved('mechanic'));

    cache.invalidate('u1:w1');

    expect(cache.get('u1:w1')).toBeUndefined();
    expect(cache.get('u1:w2')).toEqual(resolved('mechanic'));
  });

  it('clear vacía todo (revocación de permisos de rol)', () => {
    cache.set('u1:w1', resolved('owner'));
    cache.set('u2', resolved('user'));

    cache.clear();

    expect(cache.get('u1:w1')).toBeUndefined();
    expect(cache.get('u2')).toBeUndefined();
  });
});
