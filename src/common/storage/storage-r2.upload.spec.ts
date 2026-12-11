import {
  BadRequestException,
  Logger,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Readable } from 'node:stream';
import { SignedUrlCache } from '../cache/signed-url-cache';
import { StorageR2Service } from './storage-r2.service';

// Envs, AWS, sharp y fs se mockean antes de importar el servicio (hoisting).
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

const mockSend = jest.fn();
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: mockSend })),
  PutObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
  DeleteObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
  GetObjectCommand: jest.fn().mockImplementation((x: unknown) => x),
}));

const mockSharp = jest.fn();
jest.mock('sharp', () => ({
  __esModule: true,
  default: Object.assign(
    (...args: unknown[]): unknown => mockSharp(...args) as unknown,
    { concurrency: jest.fn() },
  ),
}));

const mockCreateReadStream = jest.fn();
jest.mock('node:fs', () => ({
  createReadStream: (...args: unknown[]): unknown =>
    mockCreateReadStream(...args) as unknown,
}));

const mockUnlink = jest.fn();
const mockOpen = jest.fn();
jest.mock('node:fs/promises', () => ({
  unlink: (...args: unknown[]): unknown => mockUnlink(...args) as unknown,
  open: (...args: unknown[]): unknown => mockOpen(...args) as unknown,
}));

interface PutObjectInput {
  Body: Buffer | Readable;
  ContentType: string;
  Key: string;
  ContentLength?: number;
}

interface SharpPipeline {
  resize: jest.Mock;
  webp: jest.Mock;
  toBuffer: jest.Mock;
}

function makeFile(
  overrides: Partial<Express.Multer.File> = {},
): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'photo.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: 1234,
    buffer: Buffer.from('raw'),
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  } as unknown as Express.Multer.File;
}

function lastPut(): PutObjectInput {
  const calls = mockSend.mock.calls as unknown as [PutObjectInput][];
  return calls[0][0];
}

/** Handle mínimo de `open()` para leer el header de un archivo en disco. */
function openHandle(content = '%PDF-') {
  return {
    read: jest.fn((buffer: Buffer) => {
      const bytes = Buffer.from(content);
      const length = Math.min(bytes.length, buffer.length);
      bytes.copy(buffer, 0, 0, length);
      return Promise.resolve({ bytesRead: length, buffer });
    }),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

describe('StorageR2Service.upload (P-2)', () => {
  let service: StorageR2Service;
  let pipeline: SharpPipeline;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSend.mockReset();
    mockSend.mockResolvedValue({});
    mockCreateReadStream.mockReset();
    mockUnlink.mockReset();
    mockUnlink.mockResolvedValue(undefined);
    mockOpen.mockReset();
    mockOpen.mockResolvedValue(openHandle());
    mockSharp.mockReset();

    pipeline = {
      resize: jest.fn(),
      webp: jest.fn(),
      toBuffer: jest.fn(),
    };
    pipeline.resize.mockReturnValue(pipeline);
    pipeline.webp.mockReturnValue(pipeline);
    pipeline.toBuffer.mockResolvedValue(Buffer.from('webp'));
    mockSharp.mockReturnValue(pipeline);

    service = new StorageR2Service(new SignedUrlCache());
  });

  it('imagen en memoria: normaliza con cotas explícitas y sube webp acotado', async () => {
    const file = makeFile();

    const result = await service.upload(file, 'vehicles/v1/photos');

    expect(mockSharp).toHaveBeenCalledWith(file.buffer, {
      limitInputPixels: 40_000_000,
      sequentialRead: true,
    });
    expect(pipeline.resize).toHaveBeenCalledWith(1920, 1920, {
      fit: 'inside',
      withoutEnlargement: true,
    });
    expect(pipeline.webp).toHaveBeenCalledWith({ quality: 80 });

    const put = lastPut();
    expect(put.Body).toEqual(Buffer.from('webp'));
    expect(put.ContentType).toBe('image/webp');
    expect(put.Key).toMatch(/^vehicles\/v1\/photos\/.+\.webp$/);
    expect(put.ContentLength).toBeUndefined();
    expect(result.key).toBe(put.Key);
    expect(result.url).toBe(put.Key);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it('imagen desde disco: sharp lee el path y el temporal se borra siempre', async () => {
    const file = makeFile({ path: 'C:/tmp/upload-1', buffer: undefined });

    await service.upload(file, 'vehicles/v1/photos');

    expect(mockSharp).toHaveBeenCalledWith('C:/tmp/upload-1', {
      limitInputPixels: 40_000_000,
      sequentialRead: true,
    });
    expect(mockUnlink).toHaveBeenCalledWith('C:/tmp/upload-1');
  });

  it('PDF desde disco: valida magic bytes, stream con ContentLength, sin sharp', async () => {
    const handle = openHandle('%PDF-');
    mockOpen.mockResolvedValue(handle);
    const stream = Readable.from([Buffer.from('pdf')]);
    mockCreateReadStream.mockReturnValue(stream);
    const file = makeFile({
      originalname: 'doc.pdf',
      mimetype: 'application/pdf',
      path: 'C:/tmp/upload-2',
      buffer: undefined,
      size: 999,
    });

    await service.upload(file, 'vehicles/v1/documents');

    expect(mockOpen).toHaveBeenCalledWith('C:/tmp/upload-2', 'r');
    expect(handle.close).toHaveBeenCalled();
    expect(mockSharp).not.toHaveBeenCalled();
    expect(mockCreateReadStream).toHaveBeenCalledWith('C:/tmp/upload-2');

    const put = lastPut();
    expect(put.Body).toBe(stream);
    expect(put.ContentType).toBe('application/pdf');
    expect(put.ContentLength).toBe(999);
    expect(put.Key).toMatch(/\.pdf$/);
    expect(mockUnlink).toHaveBeenCalledWith('C:/tmp/upload-2');
  });

  it('PDF en memoria: valida magic bytes del buffer y no abre el disco', async () => {
    const file = makeFile({
      originalname: 'doc.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 contenido'),
      path: '',
    });

    await service.upload(file, 'vehicles/v1/documents');

    expect(mockOpen).not.toHaveBeenCalled();
    const put = lastPut();
    expect(put.ContentType).toBe('application/pdf');
    expect(put.Key).toMatch(/\.pdf$/);
  });

  it('PDF sin magic bytes: rechaza 400, no sube y borra el temporal', async () => {
    mockOpen.mockResolvedValue(openHandle('PK\u0003\u0004'));
    const file = makeFile({
      originalname: 'fake.pdf',
      mimetype: 'application/pdf',
      path: 'C:/tmp/upload-5',
      buffer: undefined,
      size: 10,
    });

    await expect(
      service.upload(file, 'vehicles/v1/documents'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockSend).not.toHaveBeenCalled();
    expect(mockUnlink).toHaveBeenCalledWith('C:/tmp/upload-5');
  });

  it('sharp falla: rechaza 400, NO sube bytes crudos y borra el temporal', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    pipeline.toBuffer.mockRejectedValue(new Error('corrupt image'));
    const file = makeFile({
      path: 'C:/tmp/upload-3',
      buffer: undefined,
      size: 42,
    });

    await expect(
      service.upload(file, 'vehicles/v1/photos'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Nunca etiquetar bytes no normalizados como webp.
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockCreateReadStream).not.toHaveBeenCalled();
    expect(mockUnlink).toHaveBeenCalledWith('C:/tmp/upload-3');
  });

  it('MIME fuera del map validado: 415 y no sube', async () => {
    const file = makeFile({ mimetype: 'text/plain' });

    await expect(service.upload(file, 'misc')).rejects.toBeInstanceOf(
      UnsupportedMediaTypeException,
    );

    expect(mockSend).not.toHaveBeenCalled();
  });

  it('la extensión de la key sale del MIME validado, no de originalname', async () => {
    const file = makeFile({ originalname: 'evil.exe', mimetype: 'image/png' });

    const { key } = await service.upload(file, 'vehicles/v1/photos');

    expect(key).toMatch(/\.webp$/);
  });

  it('fallo de S3: BadRequestException y el temporal igual se borra', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    mockSend.mockRejectedValue(new Error('network down'));
    const file = makeFile({ path: 'C:/tmp/upload-4', buffer: undefined });

    await expect(
      service.upload(file, 'vehicles/v1/photos'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockUnlink).toHaveBeenCalledWith('C:/tmp/upload-4');
  });
});
