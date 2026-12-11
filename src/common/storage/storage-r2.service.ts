import {
  Injectable,
  Logger,
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import type { PutObjectCommandInput } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { envs } from '../../config/envs';
import { SignedUrlCache, SignedUrlInfo } from '../cache/signed-url-cache';
import { withSharpSlot } from '../uploads/sharp-limiter';
import type { StorageService } from './storage.service';

/**
 * P-2: cota explícita de píxeles de entrada. sharp aborta antes de decodificar
 * una imagen "bomba" (10 MB comprimidos pueden ser cientos de MP en RAM/CPU).
 */
const MAX_INPUT_PIXELS = 40_000_000;
/** Lado máximo de la imagen normalizada (mismo contrato que antes: 1920). */
const MAX_IMAGE_DIMENSION = 1920;
const WEBP_QUALITY = 80;

/** Firma mínima de un PDF: un archivo que no empieza así no es un PDF. */
const PDF_MAGIC = Buffer.from('%PDF-');

/**
 * Extensión de la key derivada del MIME YA validado (nunca de
 * `originalname`, que controla el cliente): las imágenes se re-codifican a
 * webp y el PDF se conserva tal cual.
 */
const MIME_EXTENSION: Readonly<Record<string, string>> = {
  'image/jpeg': 'webp',
  'image/png': 'webp',
  'image/webp': 'webp',
  'image/avif': 'webp',
  'application/pdf': 'pdf',
};

@Injectable()
export class StorageR2Service implements StorageService {
  private readonly logger = new Logger(StorageR2Service.name);
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly isImage = (mime: string) =>
    ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mime);

  constructor(private readonly signedUrlCache: SignedUrlCache) {
    this.bucket = envs.R2_BUCKET ?? '';
    if (
      envs.R2_REGION &&
      envs.R2_ENDPOINT &&
      envs.R2_ACCESS_KEY_ID &&
      envs.R2_SECRET_ACCESS_KEY
    ) {
      this.client = new S3Client({
        region: envs.R2_REGION || 'auto',
        endpoint: envs.R2_ENDPOINT,
        credentials: {
          accessKeyId: envs.R2_ACCESS_KEY_ID,
          secretAccessKey: envs.R2_SECRET_ACCESS_KEY,
        },
      });
    } else {
      this.client = null;
      this.logger.warn('R2 not configured, storage operations will fail');
    }
  }

  async upload(
    file: Express.Multer.File,
    folder: string,
  ): Promise<{ key: string; url: string }> {
    const client = this.client;
    if (!client) {
      throw new BadRequestException('Storage not configured');
    }

    try {
      const ext = MIME_EXTENSION[file.mimetype];
      if (!ext) {
        throw new UnsupportedMediaTypeException(
          `Unsupported file type: ${file.mimetype}`,
        );
      }
      const key = `${folder}/${randomUUID()}.${ext}`;
      await this.putObject(client, key, file, file.mimetype);
      return { key, url: key };
    } finally {
      // P-2: el temporal de multer (diskStorage) se borra SIEMPRE, en éxito y
      // error. En memoria (QR sintético/tests) file.path no existe: no-op.
      await this.removeTempFile(file.path);
    }
  }

  /**
   * Sube un archivo a R2.
   *
   * - Imágenes: se normalizan con sharp (resize 1920 + webp) leyendo desde
   *   disco si existe `file.path`, con `limitInputPixels` como cota de CPU/RAM
   *   y un semáforo in-process para acotar la concurrencia total.
   *   Si sharp no puede normalizarla, se RECHAZA: nunca se suben bytes crudos
   *   etiquetados como webp (eso anularía `limitInputPixels`).
   * - PDF: se validan los magic bytes (`%PDF-`) antes de subir y se streamea
   *   desde disco con ContentLength conocido, sin cargarlo entero en memoria.
   */
  private async putObject(
    client: S3Client,
    key: string,
    file: Express.Multer.File,
    mimetype: string,
  ): Promise<void> {
    let body: Buffer | Readable;
    let contentType: string;
    let contentLength: number | undefined;

    if (this.isImage(mimetype)) {
      contentType = 'image/webp';
      body = await this.normalizeImageOrReject(file);
    } else if (mimetype === 'application/pdf') {
      await this.assertPdfMagic(file);
      contentType = 'application/pdf';
      body = this.rawBody(file);
      contentLength = file.path ? file.size : undefined;
    } else {
      // Defensivo: `upload` ya rechazó todo MIME fuera del map validado.
      throw new UnsupportedMediaTypeException(
        `Unsupported file type: ${mimetype}`,
      );
    }

    const input: PutObjectCommandInput = {
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      // S3 exige longitud conocida para cuerpos en stream (retries/firma).
      ...(contentLength !== undefined ? { ContentLength: contentLength } : {}),
    };

    try {
      await client.send(new PutObjectCommand(input));
    } catch (error) {
      if (body instanceof Readable) {
        body.destroy();
      }
      this.logger.error(
        `Failed to upload object ${file.originalname} to storage: ${String(error)}`,
      );
      throw new BadRequestException(
        'Failed to upload object' + file.originalname + ' to storage',
      );
    }
  }

  /**
   * Decodifica acotado y normaliza a webp de dimensiones máximas conocidas.
   *
   * Un fallo de sharp NO cae a subir el original: el Content-Type sería
   * `image/webp` sobre bytes arbitrarios y la cota de píxeles quedaría
   * anulada. Se rechaza con 400 (el MIME declarado pasó la allowlist, pero el
   * CONTENIDO no es una imagen válida).
   */
  private async normalizeImageOrReject(
    file: Express.Multer.File,
  ): Promise<Buffer> {
    try {
      return await this.normalizeImage(file);
    } catch (err) {
      this.logger.warn(
        `Sharp processing failed for ${file.originalname}: ${String(err)}`,
      );
      throw new BadRequestException(
        'El archivo de imagen no es válido o no se pudo procesar',
      );
    }
  }

  private normalizeImage(file: Express.Multer.File): Promise<Buffer> {
    const input: string | Buffer = file.path ? file.path : file.buffer;
    return withSharpSlot(() =>
      sharp(input, {
        limitInputPixels: MAX_INPUT_PIXELS,
        sequentialRead: true,
      })
        .resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer(),
    );
  }

  /**
   * Valida la firma `%PDF-` del contenido antes de subirlo: el mimetype del
   * header es falsificable y un "PDF" que no lo es no debe persistirse.
   */
  private async assertPdfMagic(file: Express.Multer.File): Promise<void> {
    const header = await this.readHeader(file, PDF_MAGIC.length);
    if (!header.equals(PDF_MAGIC)) {
      throw new BadRequestException('El archivo no es un PDF válido');
    }
  }

  /** Primeros `length` bytes del archivo, desde disco o desde memoria. */
  private async readHeader(
    file: Express.Multer.File,
    length: number,
  ): Promise<Buffer> {
    if (!file.path) {
      return file.buffer?.subarray(0, length) ?? Buffer.alloc(0);
    }
    const handle = await open(file.path, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, 0);
      return buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  /** Cuerpo crudo: stream desde disco si multer usó diskStorage, buffer si no. */
  private rawBody(file: Express.Multer.File): Buffer | Readable {
    if (file.path) {
      return createReadStream(file.path);
    }
    if (file.buffer) {
      return file.buffer;
    }
    throw new BadRequestException('Uploaded file has no content');
  }

  private async removeTempFile(path?: string): Promise<void> {
    if (!path) return;
    try {
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      this.logger.warn(
        `Failed to remove temp upload ${path}: ${String(error)}`,
      );
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.client) {
      throw new BadRequestException('Storage not configured');
    }
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch (error) {
      this.logger.error(
        `Failed to delete object ${key} from storage: ${String(error)}`,
      );
      throw new BadRequestException('Failed to delete object from storage');
    }

    // No seguir entregando una URL firmada para un objeto que ya no existe.
    this.signedUrlCache.invalidate(key);
  }

  /**
   * Devuelve la URL firmada y su vencimiento real. Único punto de firma:
   * `getSignedUrl` delega acá, así que todos los call sites se benefician de
   * la caché sin cambios.
   */
  async getSignedUrlInfo(
    key: string,
    expiresIn = envs.SIGNED_URL_EXPIRES_SECONDS,
  ): Promise<SignedUrlInfo> {
    const cached = this.signedUrlCache.get(key);
    if (cached) {
      return cached;
    }

    if (!this.client) {
      throw new BadRequestException('Storage not configured');
    }

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    const signedAt = Date.now();
    const url = await getSignedUrl(this.client, command, { expiresIn });
    const info: SignedUrlInfo = {
      url,
      // Calculado al firmar, no al entregar: si viene de caché este valor se
      // reutiliza y refleja el vencimiento verdadero de la firma.
      expiresAt: new Date(signedAt + expiresIn * 1000),
    };

    this.signedUrlCache.set(key, info, expiresIn * 1000);
    return info;
  }

  async getSignedUrl(
    key: string,
    expiresIn = envs.SIGNED_URL_EXPIRES_SECONDS,
  ): Promise<string> {
    return (await this.getSignedUrlInfo(key, expiresIn)).url;
  }
}
