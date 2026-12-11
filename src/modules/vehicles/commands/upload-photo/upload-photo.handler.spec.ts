import { Logger, NotFoundException } from '@nestjs/common';
import { UploadPhotoHandler } from './upload-photo.handler';
import { UploadPhotoCommand } from './upload-photo.command';

describe('UploadPhotoHandler (compensación de blob)', () => {
  const file = {
    originalname: 'photo.jpg',
    mimetype: 'image/jpeg',
    path: 'tmp/photo',
    size: 10,
  } as unknown as Express.Multer.File;
  const key = 'vehicles/v1/photos/a.webp';

  let prisma: {
    vehicle: { findUnique: jest.Mock };
    vehiclePhoto: { count: jest.Mock; create: jest.Mock };
  };
  let storage: { upload: jest.Mock; delete: jest.Mock };
  let handler: UploadPhotoHandler;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = {
      vehicle: { findUnique: jest.fn().mockResolvedValue({ id: 'v1' }) },
      vehiclePhoto: { count: jest.fn(), create: jest.fn() },
    };
    storage = {
      upload: jest.fn().mockResolvedValue({ key, url: key }),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    handler = new UploadPhotoHandler(prisma as never, storage as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('éxito: persiste y NO compensa', async () => {
    prisma.vehiclePhoto.count.mockResolvedValue(0);
    prisma.vehiclePhoto.create.mockResolvedValue({ id: 'p1', key });

    const result = await handler.execute(
      new UploadPhotoCommand('v1', file, 'u1'),
    );

    expect(result).toEqual({ id: 'p1', key });
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('la DB falla después del upload: borra el blob y propaga el error', async () => {
    const dbError = new Error('db down');
    prisma.vehiclePhoto.count.mockResolvedValue(0);
    prisma.vehiclePhoto.create.mockRejectedValue(dbError);

    await expect(
      handler.execute(new UploadPhotoCommand('v1', file, 'u1')),
    ).rejects.toBe(dbError);

    expect(storage.delete).toHaveBeenCalledWith(key);
  });

  it('si la compensación falla, igual propaga el error original', async () => {
    const dbError = new Error('db down');
    prisma.vehiclePhoto.count.mockResolvedValue(0);
    prisma.vehiclePhoto.create.mockRejectedValue(dbError);
    storage.delete.mockRejectedValue(new Error('storage down'));

    await expect(
      handler.execute(new UploadPhotoCommand('v1', file, 'u1')),
    ).rejects.toBe(dbError);
  });

  it('vehículo inexistente: no sube ni compensa', async () => {
    prisma.vehicle.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new UploadPhotoCommand('v1', file, 'u1')),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(storage.upload).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });
});
