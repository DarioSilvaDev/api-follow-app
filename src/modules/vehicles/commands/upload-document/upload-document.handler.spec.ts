import { Logger, NotFoundException } from '@nestjs/common';
import { UploadDocumentHandler } from './upload-document.handler';
import { UploadDocumentCommand } from './upload-document.command';
import { UploadDocumentDto } from '../../dto/upload-document.dto';

describe('UploadDocumentHandler (compensación de blob)', () => {
  const file = {
    originalname: 'doc.pdf',
    mimetype: 'application/pdf',
    path: 'tmp/doc',
    size: 10,
  } as unknown as Express.Multer.File;
  const dto: UploadDocumentDto = {
    name: 'VTV',
    documentType: 'vtv',
    expiresAt: '2027-01-01',
  };
  const key = 'vehicles/v1/documents/a.pdf';

  let prisma: {
    vehicle: { findUnique: jest.Mock };
    vehicleDocument: { create: jest.Mock };
  };
  let storage: { upload: jest.Mock; delete: jest.Mock };
  let handler: UploadDocumentHandler;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = {
      vehicle: { findUnique: jest.fn().mockResolvedValue({ id: 'v1' }) },
      vehicleDocument: { create: jest.fn() },
    };
    storage = {
      upload: jest.fn().mockResolvedValue({ key, url: key }),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    handler = new UploadDocumentHandler(prisma as never, storage as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('éxito: persiste y NO compensa', async () => {
    prisma.vehicleDocument.create.mockResolvedValue({ id: 'd1', key });

    const result = await handler.execute(
      new UploadDocumentCommand('v1', dto, file, 'u1'),
    );

    expect(result).toEqual({ id: 'd1', key });
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('la DB falla después del upload: borra el blob y propaga el error', async () => {
    const dbError = new Error('db down');
    prisma.vehicleDocument.create.mockRejectedValue(dbError);

    await expect(
      handler.execute(new UploadDocumentCommand('v1', dto, file, 'u1')),
    ).rejects.toBe(dbError);

    expect(storage.delete).toHaveBeenCalledWith(key);
  });

  it('si la compensación falla, igual propaga el error original', async () => {
    const dbError = new Error('db down');
    prisma.vehicleDocument.create.mockRejectedValue(dbError);
    storage.delete.mockRejectedValue(new Error('storage down'));

    await expect(
      handler.execute(new UploadDocumentCommand('v1', dto, file, 'u1')),
    ).rejects.toBe(dbError);
  });

  it('vehículo inexistente: no sube ni compensa', async () => {
    prisma.vehicle.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new UploadDocumentCommand('v1', dto, file, 'u1')),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(storage.upload).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });
});
