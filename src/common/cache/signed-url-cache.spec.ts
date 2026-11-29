import {
  SignedUrlCache,
  SignedUrlInfo,
  signedUrlReuseMarginMs,
} from './signed-url-cache';

describe('SignedUrlCache', () => {
  let cache: SignedUrlCache;
  const T0 = new Date('2026-01-01T00:00:00.000Z').getTime();
  const TTL = 60 * 60 * 1000; // 1 h

  let nowSpy: jest.SpyInstance<number, []>;

  const info = (url: string): SignedUrlInfo => ({
    url,
    expiresAt: new Date(T0 + TTL),
  });

  beforeEach(() => {
    cache = new SignedUrlCache();
    nowSpy = jest.spyOn(Date, 'now').mockReturnValue(T0);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it('devuelve undefined para una key no cacheada', () => {
    expect(cache.get('vehicles/x/a.webp')).toBeUndefined();
  });

  it('guarda y devuelve la MISMA instancia (misma string de URL)', () => {
    const value = info('https://signed/url-1');
    cache.set('vehicles/x/a.webp', value, TTL);

    expect(cache.get('vehicles/x/a.webp')).toBe(value);
  });

  it('reutiliza la firma mientras quede suficiente vida', () => {
    cache.set('k', info('https://signed/url-1'), TTL);

    // 40 min después: quedan 20 min > 10 min de margen → sigue sirviendo.
    nowSpy.mockReturnValue(T0 + 40 * 60 * 1000);
    expect(cache.get('k')?.url).toBe('https://signed/url-1');
  });

  it('descarta la firma cuando le quedan menos del margen', () => {
    cache.set('k', info('https://signed/url-1'), TTL);

    // Quedan 5 min < 10 min de margen → hay que firmar de nuevo.
    nowSpy.mockReturnValue(T0 + 55 * 60 * 1000);
    expect(cache.get('k')).toBeUndefined();
  });

  it('no devuelve una firma vencida', () => {
    cache.set('k', info('https://signed/url-1'), TTL);

    nowSpy.mockReturnValue(T0 + TTL);
    expect(cache.get('k')).toBeUndefined();
  });

  it('invalidate() y clear() fuerzan una nueva firma', () => {
    const key = 'vehicles/x/a.webp';
    cache.set(key, info('https://signed/url-1'), TTL);

    cache.invalidate(key);
    expect(cache.get(key)).toBeUndefined();

    cache.set('otro', info('https://signed/url-2'), TTL);
    cache.clear();
    expect(cache.get('otro')).toBeUndefined();
  });

  it('el margen escala con el TTL y tiene tope de 10 min', () => {
    expect(signedUrlReuseMarginMs(60 * 1000)).toBe(10 * 1000);
    expect(signedUrlReuseMarginMs(TTL)).toBe(10 * 60 * 1000);
    expect(signedUrlReuseMarginMs(24 * TTL)).toBe(10 * 60 * 1000);
  });

  it('acota el tamaño con evicción LRU', () => {
    // Cota real de la clase: 10.000 entradas. Verificamos el mecanismo sin
    // llenar 10k objetos: la cota es independiente del valor de TTL.
    for (let i = 0; i < 10_001; i++) {
      cache.set(`k${i}`, info(`url-${i}`), TTL);
    }
    expect(cache.get('k0')).toBeUndefined();
    expect(cache.get('k10000')?.url).toBe('url-10000');
  });
});
