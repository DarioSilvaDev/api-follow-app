import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { TEMP_UPLOAD_DIR } from './temp-upload';

/** Un temporal con más de 1 h es un huérfano (request muerto o kill -9). */
export const TEMP_UPLOAD_MAX_AGE_MS = 60 * 60 * 1000;
/** Barrido cada 15 min. */
export const TEMP_UPLOAD_SWEEP_INTERVAL_MS = 15 * 60 * 1000;

/**
 * P-2: los temporales de multer (diskStorage) se borran en el `finally` del
 * request, pero un proceso terminado con SIGKILL no ejecuta cleanup. Este
 * sweeper in-process recorre `TEMP_UPLOAD_DIR` y borra los archivos viejos.
 *
 * - `setInterval` manual con `unref()` (precedente: QrExpirySweeperService):
 *   el timer no mantiene vivo el proceso.
 * - No arranca en NODE_ENV=test: los tests invocan `run()` directo.
 */
@Injectable()
export class TempUploadSweeper implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TempUploadSweeper.name);
  private timer: NodeJS.Timeout | null = null;

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => {
      void this.run();
    }, TEMP_UPLOAD_SWEEP_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Borra los archivos de staging con mtime mayor a `TEMP_UPLOAD_MAX_AGE_MS`.
   * ENOENT se ignora (otra limpieza pudo borrarlo antes). Devuelve cuántos
   * archivos eliminó.
   */
  async run(now = Date.now()): Promise<{ removed: number }> {
    let entries: string[];
    try {
      entries = await readdir(TEMP_UPLOAD_DIR);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { removed: 0 };
      }
      this.logger.warn(`No se pudo leer ${TEMP_UPLOAD_DIR}: ${String(error)}`);
      return { removed: 0 };
    }

    let removed = 0;
    for (const entry of entries) {
      const path = join(TEMP_UPLOAD_DIR, entry);
      try {
        const info = await stat(path);
        if (!info.isFile()) continue;
        if (now - info.mtimeMs <= TEMP_UPLOAD_MAX_AGE_MS) continue;
        await unlink(path);
        removed += 1;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        this.logger.warn(
          `No se pudo borrar el temporal huérfano ${path}: ${String(error)}`,
        );
      }
    }

    if (removed > 0) {
      this.logger.log(
        `Se eliminaron ${removed} temporales huérfanos de ${TEMP_UPLOAD_DIR}`,
      );
    }
    return { removed };
  }
}
