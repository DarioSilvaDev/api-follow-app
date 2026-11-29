import { TtlLruCache } from './ttl-lru-cache';

describe('TtlLruCache', () => {
  /** Reloj manual para no depender de timers reales. */
  function setup(maxEntries: number, ttlMs: number) {
    let current = 0;
    const cache = new TtlLruCache<string>({
      maxEntries,
      ttlMs,
      now: () => current,
    });
    return {
      cache,
      advance: (ms: number) => {
        current += ms;
      },
    };
  }

  it('devuelve undefined para una clave ausente', () => {
    const { cache } = setup(2, 1000);
    expect(cache.get('nope')).toBeUndefined();
  });

  it('guarda y devuelve el valor', () => {
    const { cache } = setup(2, 1000);
    cache.set('a', 'A');
    expect(cache.get('a')).toBe('A');
    expect(cache.size).toBe(1);
  });

  it('descarta la entrada cuando vence el TTL', () => {
    const { cache, advance } = setup(2, 1000);
    cache.set('a', 'A');

    advance(999);
    expect(cache.get('a')).toBe('A');

    advance(1);
    expect(cache.get('a')).toBeUndefined();
    // Se purga al leer, no queda ocupando lugar.
    expect(cache.size).toBe(0);
  });

  it('respeta un TTL puntual distinto del default', () => {
    const { cache, advance } = setup(2, 1000);
    cache.set('corto', 'X', 10);
    cache.set('largo', 'Y');

    advance(11);
    expect(cache.get('corto')).toBeUndefined();
    expect(cache.get('largo')).toBe('Y');
  });

  it('desaloja la entrada menos usada al superar maxEntries', () => {
    const { cache } = setup(2, 1000);
    cache.set('a', 'A');
    cache.set('b', 'B');
    cache.set('c', 'C');

    expect(cache.size).toBe(2);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe('B');
    expect(cache.get('c')).toBe('C');
  });

  it('un get refresca la recencia y evita el desalojo', () => {
    const { cache } = setup(2, 1000);
    cache.set('a', 'A');
    cache.set('b', 'B');

    // 'a' pasa a ser la más reciente; el próximo alta desaloja 'b'.
    expect(cache.get('a')).toBe('A');
    cache.set('c', 'C');

    expect(cache.get('a')).toBe('A');
    expect(cache.get('b')).toBeUndefined();
  });

  it('un set sobre una clave existente actualiza valor y recencia', () => {
    const { cache } = setup(2, 1000);
    cache.set('a', 'A');
    cache.set('b', 'B');
    cache.set('a', 'A2');

    cache.set('c', 'C');

    expect(cache.get('a')).toBe('A2');
    expect(cache.get('b')).toBeUndefined();
  });

  it('deleteByPrefix borra sólo las claves con ese prefijo', () => {
    const { cache } = setup(10, 1000);
    cache.set('u1', 'sin scope');
    cache.set('u1:w1', 'scope 1');
    cache.set('u1:w2', 'scope 2');
    cache.set('u10:w1', 'otro usuario con prefijo parecido');

    expect(cache.deleteByPrefix('u1:')).toBe(2);
    expect(cache.get('u1')).toBe('sin scope');
    expect(cache.get('u1:w1')).toBeUndefined();
    expect(cache.get('u10:w1')).toBe('otro usuario con prefijo parecido');
  });

  it('delete y clear vacían lo esperado', () => {
    const { cache } = setup(10, 1000);
    cache.set('a', 'A');
    cache.set('b', 'B');

    expect(cache.delete('a')).toBe(true);
    expect(cache.delete('a')).toBe(false);
    expect(cache.size).toBe(1);

    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('rechaza una cota inválida', () => {
    expect(
      () => new TtlLruCache<string>({ maxEntries: 0, ttlMs: 1000 }),
    ).toThrow(/maxEntries/);
    expect(
      () => new TtlLruCache<string>({ maxEntries: 1.5, ttlMs: 1000 }),
    ).toThrow(/maxEntries/);
    expect(() => new TtlLruCache<string>({ maxEntries: 1, ttlMs: 0 })).toThrow(
      /ttlMs/,
    );
  });
});
