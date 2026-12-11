import { CatalogCache } from './catalog-cache';

describe('CatalogCache', () => {
  it('cachea el resultado del loader por clave', async () => {
    const cache = new CatalogCache();
    const loader = jest.fn().mockResolvedValue(['a']);

    expect(await cache.getOrSet('k', loader)).toEqual(['a']);
    expect(await cache.getOrSet('k', loader)).toEqual(['a']);

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('invalidate borra todas las claves del prefijo', async () => {
    const cache = new CatalogCache();
    await cache.getOrSet('catalog:vehicle:brands:active', () =>
      Promise.resolve(['b']),
    );
    await cache.getOrSet('catalog:vehicle:models:*:active', () =>
      Promise.resolve(['m']),
    );
    await cache.getOrSet('catalog:specialties:public', () =>
      Promise.resolve(['s']),
    );

    expect(cache.invalidate('catalog:vehicle:')).toBe(2);
    expect(cache.size).toBe(1);

    const loader = jest.fn().mockResolvedValue(['b2']);
    expect(
      await cache.getOrSet('catalog:vehicle:brands:active', loader),
    ).toEqual(['b2']);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('clear vacía todas las entradas', async () => {
    const cache = new CatalogCache();
    await cache.getOrSet('a', () => Promise.resolve(1));
    await cache.getOrSet('b', () => Promise.resolve(2));

    cache.clear();

    expect(cache.size).toBe(0);
  });
});
