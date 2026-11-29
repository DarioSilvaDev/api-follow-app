import { UserSessionCache } from './user-session-cache';

describe('UserSessionCache', () => {
  let cache: UserSessionCache;

  const user = {
    id: 'u1',
    email: 'owner@example.com',
    status: 'active' as const,
  };

  beforeEach(() => {
    cache = new UserSessionCache();
  });

  it('devuelve undefined para un usuario no cacheado', () => {
    expect(cache.get('u1')).toBeUndefined();
  });

  it('guarda y devuelve el usuario por id', () => {
    cache.set(user);
    expect(cache.get('u1')).toEqual(user);
  });

  it('invalidate() fuerza el siguiente miss', () => {
    cache.set(user);
    cache.invalidate('u1');
    expect(cache.get('u1')).toBeUndefined();
  });

  it('clear() vacía toda la caché', () => {
    cache.set(user);
    cache.set({ ...user, id: 'u2' });
    cache.clear();
    expect(cache.get('u1')).toBeUndefined();
    expect(cache.get('u2')).toBeUndefined();
  });
});
