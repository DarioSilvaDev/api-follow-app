import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import { unlink } from 'node:fs/promises';
import {
  CleanupUploadsInterceptor,
  collectTempPaths,
  removeUploadedTempFiles,
  type RequestWithUploadedFiles,
} from './temp-upload';

jest.mock('node:fs/promises', () => ({ unlink: jest.fn() }));

const unlinkMock = unlink as jest.MockedFunction<typeof unlink>;

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function contextFor(req: RequestWithUploadedFiles): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('temp-upload (P-2)', () => {
  beforeEach(() => {
    unlinkMock.mockReset();
    unlinkMock.mockResolvedValue(undefined);
  });

  describe('collectTempPaths', () => {
    it('recolecta file, files[] y files{ campo: [] }', () => {
      const paths = collectTempPaths({
        file: { path: 'tmp/a' },
        files: [{ path: 'tmp/b' }, { path: 'tmp/c' }],
      });
      expect(paths).toEqual(['tmp/a', 'tmp/b', 'tmp/c']);

      const grouped = collectTempPaths({
        files: {
          files: [{ path: 'tmp/d' }, { path: 'tmp/e' }],
        },
      });
      expect(grouped).toEqual(['tmp/d', 'tmp/e']);
    });

    it('ignora archivos sin path (memoryStorage)', () => {
      expect(collectTempPaths({ file: {} as { path: string } })).toEqual([]);
    });

    it('deduplica paths repetidos', () => {
      const paths = collectTempPaths({
        file: { path: 'tmp/a' },
        files: [{ path: 'tmp/a' }, { path: 'tmp/b' }],
      });
      expect(paths).toEqual(['tmp/a', 'tmp/b']);
    });

    it('no rompe si un field de files no es un array', () => {
      const paths = collectTempPaths({
        files: { files: 'raro' },
      } as unknown as RequestWithUploadedFiles);
      expect(paths).toEqual([]);
    });
  });

  describe('removeUploadedTempFiles', () => {
    it('borra todos los temporales', async () => {
      await removeUploadedTempFiles({ file: { path: 'tmp/a' } });
      expect(unlinkMock).toHaveBeenCalledWith('tmp/a');
    });

    it('ignora ENOENT (ya borrado por el storage)', async () => {
      unlinkMock.mockRejectedValueOnce(
        Object.assign(new Error('missing'), { code: 'ENOENT' }),
      );
      await expect(
        removeUploadedTempFiles({ file: { path: 'tmp/a' } }),
      ).resolves.toBeUndefined();
    });
  });

  describe('CleanupUploadsInterceptor', () => {
    const interceptor = new CleanupUploadsInterceptor();

    it('limpia en éxito', async () => {
      const req: RequestWithUploadedFiles = { file: { path: 'tmp/a' } };
      const next: CallHandler = { handle: () => of('ok') };

      await firstValueFrom(interceptor.intercept(contextFor(req), next));
      await flush();

      expect(unlinkMock).toHaveBeenCalledWith('tmp/a');
    });

    it('limpia también cuando el handler falla', async () => {
      const req: RequestWithUploadedFiles = {
        files: [{ path: 'tmp/a' }, { path: 'tmp/b' }],
      };
      const next: CallHandler = {
        handle: () => throwError(() => new Error('handler failed')),
      };

      await firstValueFrom(interceptor.intercept(contextFor(req), next)).catch(
        () => undefined,
      );
      await flush();

      expect(unlinkMock).toHaveBeenCalledWith('tmp/a');
      expect(unlinkMock).toHaveBeenCalledWith('tmp/b');
    });
  });
});
