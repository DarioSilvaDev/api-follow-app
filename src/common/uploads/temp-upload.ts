import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { chmodSync, mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';

const logger = new Logger('TempUploads');

/**
 * Directorio de staging para uploads multipart.
 *
 * P-2: multer escribe cada parte a disco mientras llega el request, en lugar
 * de acumular el archivo completo en memoria. El directorio vive en el tmp del
 * sistema operativo y se crea automáticamente (multer lo hace cuando `dest` es
 * un string).
 */
export const TEMP_UPLOAD_DIR = join(tmpdir(), 'hcdv-uploads');

// Se crea con permisos restrictivos ANTES de que multer construya su
// DiskStorage (que hace mkdirSync con el modo por defecto): los uploads pueden
// contener documentos del vehículo y evidencia con datos personales.
mkdirSync(TEMP_UPLOAD_DIR, { recursive: true, mode: 0o700 });
// `mode` solo aplica al CREAR: si el directorio ya existía con permisos más
// abiertos no se corrigen. chmod explícito (best-effort: en Windows o en un
// filesystem sin permisos POSIX puede fallar, y no debe tumbar el arranque).
try {
  chmodSync(TEMP_UPLOAD_DIR, 0o700);
} catch (error) {
  logger.warn(
    `No se pudo asegurar 0700 en ${TEMP_UPLOAD_DIR}: ${String(error)}`,
  );
}

type UploadedFile = Pick<Express.Multer.File, 'path'>;

export interface RequestWithUploadedFiles {
  file?: UploadedFile;
  files?: UploadedFile[] | Record<string, UploadedFile[]>;
}

/**
 * Borra un temporal. ENOENT se ignora a propósito: el storage puede haberlo
 * borrado antes (limpieza defensiva) o el archivo nunca se escribió.
 */
export async function removeTempFile(path?: string): Promise<void> {
  if (!path) return;
  try {
    await unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    logger.warn(`No se pudo borrar el temporal ${path}: ${String(error)}`);
  }
}

/** Recolecta los paths escritos por multer (`file` y `files`, array u objeto). */
export function collectTempPaths(req: RequestWithUploadedFiles): string[] {
  // Set: un mismo path referenciado dos veces se borraría dos veces (el segundo
  // unlink da ENOENT, pero es ruido y trabajo inútil).
  const paths = new Set<string>();
  const push = (file?: UploadedFile) => {
    if (file?.path) paths.add(file.path);
  };

  push(req.file);
  const files = req.files;
  if (Array.isArray(files)) {
    files.forEach(push);
  } else if (files && typeof files === 'object') {
    Object.values(files).forEach((group) => {
      // Multer arma siempre arrays en `fields`, pero un middleware intermedio
      // podría dejar otra cosa: no romper el cleanup por eso.
      if (Array.isArray(group)) group.forEach(push);
    });
  }
  return [...paths];
}

/** Limpieza idempotente de todos los temporales de un request. */
export async function removeUploadedTempFiles(
  req: RequestWithUploadedFiles,
): Promise<void> {
  await Promise.all(collectTempPaths(req).map((path) => removeTempFile(path)));
}

/**
 * Garantiza la limpieza de los temporales en éxito Y error.
 *
 * Se registra DESPUÉS del FileInterceptor/FilesInterceptor: cuando corre,
 * multer ya pobló `req.file`/`req.files`, y `finalize` se ejecuta al completar,
 * fallar o cancelarse el observable del handler (incluye rechazos de pipes).
 * Los errores de guards previos no dejan archivos porque multer corre recién
 * en el interceptor.
 */
@Injectable()
export class CleanupUploadsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithUploadedFiles>();
    return next.handle().pipe(
      finalize(() => {
        void removeUploadedTempFiles(req);
      }),
    );
  }
}
