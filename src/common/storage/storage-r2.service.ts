import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { envs } from '../../config/envs';
import { SignedUrlCache, SignedUrlInfo } from '../cache/signed-url-cache';
import type { StorageService } from './storage.service';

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
    if (!this.client) {
      throw new BadRequestException('Storage not configured');
    }

    const ext = file.originalname.split('.').pop()?.toLowerCase() ?? 'bin';
    const key = `${folder}/${randomUUID()}.${this.isImage(file.mimetype) ? 'webp' : ext}`;
    let buffer: Buffer = file.buffer;

    if (this.isImage(file.mimetype)) {
      try {
        buffer = await sharp(buffer)
          .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      } catch (err) {
        this.logger.warn(
          `Sharp processing failed, using raw file: ${String(err)}`,
        );
      }
    }

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: this.isImage(file.mimetype)
            ? 'image/webp'
            : file.mimetype,
        }),
      );
    } catch (error) {
      this.logger.error(
        `Failed to upload object ${file.originalname} to storage: ${String(error)}`,
      );
      throw new BadRequestException(
        'Failed to upload object' + file.originalname + ' to storage',
      );
    }

    return { key, url: key };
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
