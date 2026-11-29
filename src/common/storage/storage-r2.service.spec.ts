import { StorageR2Service } from './storage-r2.service';
import { SignedUrlCache } from '../cache/signed-url-cache';

// Envs y AWS se mockean antes de importar el servicio (hoisting de jest).
jest.mock('../../config/envs', () => ({
  envs: {
    R2_REGION: 'us-southeast-1',
    R2_ENDPOINT: 'https://s3.us-southeast-1.idrivee2.com',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'bucket',
    SIGNED_URL_EXPIRES_SECONDS: 3600,
  },
}));

const mockSign = jest.fn();
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: (...args: unknown[]) => mockSign(...args) as Promise<string>,
}));

const mockSend = jest.fn();
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: mockSend })),
  PutObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
  DeleteObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
  GetObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
}));

describe('StorageR2Service — caché de URLs firmadas', () => {
  let cache: SignedUrlCache;
  let service: StorageR2Service;
  let nowSpy: jest.SpyInstance<number, []>;

  const KEY = 'vehicles/v1/a.webp';
  const T0 = new Date('2026-01-01T00:00:00.000Z').getTime();
  const TTL_MS = 60 * 60 * 1000;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSign.mockResolvedValue('https://signed/url-1');
    mockSend.mockResolvedValue({});
    cache = new SignedUrlCache();
    service = new StorageR2Service(cache);
    nowSpy = jest.spyOn(Date, 'now').mockReturnValue(T0);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it('firma una sola vez para la misma key', async () => {
    const first = await service.getSignedUrlInfo(KEY);
    const second = await service.getSignedUrlInfo(KEY);

    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(second.url).toBe('https://signed/url-1');
  });

  it('firma por separado dos keys distintas', async () => {
    await service.getSignedUrlInfo(KEY);
    await service.getSignedUrlInfo('vehicles/v1/b.webp');

    expect(mockSign).toHaveBeenCalledTimes(2);
  });

  it('getSignedUrl delega en getSignedUrlInfo y también se beneficia de la caché', async () => {
    const url = await service.getSignedUrl(KEY);
    const url2 = await service.getSignedUrl(KEY);

    expect(url).toBe('https://signed/url-1');
    expect(url2).toBe(url);
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it('expiresAt es el vencimiento real de la firma, no now+TTL recalculado', async () => {
    const first = await service.getSignedUrlInfo(KEY);

    // 30 min después: la URL es la misma y el vencimiento NO se mueve.
    nowSpy.mockReturnValue(T0 + 30 * 60 * 1000);
    const second = await service.getSignedUrlInfo(KEY);

    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(second.expiresAt.getTime()).toBe(T0 + TTL_MS);
    expect(second.expiresAt).toEqual(first.expiresAt);
  });

  it('vuelve a firmar cuando la URL cacheada está por vencer', async () => {
    mockSign.mockReset();
    mockSign.mockResolvedValueOnce('https://signed/url-1');
    mockSign.mockResolvedValueOnce('https://signed/url-2');

    await service.getSignedUrlInfo(KEY);

    // Quedan 5 min < margen de 10 min → hay que generar una firma nueva.
    nowSpy.mockReturnValue(T0 + 55 * 60 * 1000);
    const refreshed = await service.getSignedUrlInfo(KEY);

    expect(refreshed.url).toBe('https://signed/url-2');
    expect(refreshed.expiresAt.getTime()).toBe(T0 + 55 * 60 * 1000 + TTL_MS);
    expect(mockSign).toHaveBeenCalledTimes(2);
  });

  it('delete invalida la URL cacheada del objeto', async () => {
    await service.getSignedUrlInfo(KEY);
    expect(cache.get(KEY)).toBeDefined();

    await service.delete(KEY);
    expect(cache.get(KEY)).toBeUndefined();

    mockSign.mockResolvedValue('https://signed/url-nueva');
    const afterDelete = await service.getSignedUrlInfo(KEY);
    expect(afterDelete.url).toBe('https://signed/url-nueva');
  });
});
