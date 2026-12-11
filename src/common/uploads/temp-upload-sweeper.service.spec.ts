import { join } from 'node:path';
import { readdir, stat, unlink } from 'node:fs/promises';
import {
  TEMP_UPLOAD_MAX_AGE_MS,
  TempUploadSweeper,
} from './temp-upload-sweeper.service';
import { TEMP_UPLOAD_DIR } from './temp-upload';

jest.mock('node:fs/promises', () => ({
  readdir: jest.fn(),
  stat: jest.fn(),
  unlink: jest.fn(),
}));

const fsMock = {
  readdir: readdir as jest.Mock,
  stat: stat as jest.Mock,
  unlink: unlink as jest.Mock,
};

describe('TempUploadSweeper (P-2)', () => {
  let service: TempUploadSweeper;
  const now = 10_000_000_000;

  beforeEach(() => {
    jest.clearAllMocks();
    fsMock.unlink.mockResolvedValue(undefined);
    service = new TempUploadSweeper();
  });

  it('borra solo archivos con mtime mayor a 1 h', async () => {
    fsMock.readdir.mockResolvedValue(['old', 'fresh', 'dir']);
    fsMock.stat.mockImplementation((path: string) => {
      if (path === join(TEMP_UPLOAD_DIR, 'old')) {
        return Promise.resolve({
          isFile: () => true,
          mtimeMs: now - TEMP_UPLOAD_MAX_AGE_MS - 1,
        });
      }
      if (path === join(TEMP_UPLOAD_DIR, 'fresh')) {
        return Promise.resolve({ isFile: () => true, mtimeMs: now - 1000 });
      }
      return Promise.resolve({
        isFile: () => false,
        mtimeMs: now - TEMP_UPLOAD_MAX_AGE_MS - 1,
      });
    });

    const result = await service.run(now);

    expect(fsMock.unlink).toHaveBeenCalledTimes(1);
    expect(fsMock.unlink).toHaveBeenCalledWith(join(TEMP_UPLOAD_DIR, 'old'));
    expect(result).toEqual({ removed: 1 });
  });

  it('ignora ENOENT (archivo ya borrado) sin frenar el resto', async () => {
    fsMock.readdir.mockResolvedValue(['gone', 'old']);
    fsMock.stat.mockResolvedValue({
      isFile: () => true,
      mtimeMs: now - TEMP_UPLOAD_MAX_AGE_MS - 1,
    });
    fsMock.unlink.mockImplementation((path: string) => {
      if (path === join(TEMP_UPLOAD_DIR, 'gone')) {
        return Promise.reject(
          Object.assign(new Error('missing'), { code: 'ENOENT' }),
        );
      }
      return Promise.resolve(undefined);
    });

    const result = await service.run(now);

    expect(result).toEqual({ removed: 1 });
  });

  it('si el directorio no existe, no falla', async () => {
    fsMock.readdir.mockRejectedValue(
      Object.assign(new Error('missing'), { code: 'ENOENT' }),
    );

    await expect(service.run(now)).resolves.toEqual({ removed: 0 });
  });

  it('no arranca el timer en NODE_ENV=test', () => {
    expect(process.env.NODE_ENV).toBe('test');
    service.onModuleInit();
    expect((service as unknown as { timer: unknown }).timer).toBeNull();
  });

  it('onModuleDestroy limpia el interval', () => {
    (service as unknown as { timer: NodeJS.Timeout }).timer = setInterval(
      () => undefined,
      60_000,
    );
    service.onModuleDestroy();
    expect((service as unknown as { timer: unknown }).timer).toBeNull();
  });
});
