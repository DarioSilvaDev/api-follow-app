import { ConflictException, NotFoundException } from '@nestjs/common';
import { DeleteServiceTypeHandler } from './delete-service-type.handler';
import { DeleteServiceTypeCommand } from './delete-service-type.command';

describe('DeleteServiceTypeHandler', () => {
  let prismaMock: any;
  let catalogMock: any;
  let handler: DeleteServiceTypeHandler;

  beforeEach(() => {
    prismaMock = {
      serviceType: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'st-1', _count: { links: 0 } }),
        delete: jest.fn(),
      },
    };
    catalogMock = { invalidate: jest.fn() };
    handler = new DeleteServiceTypeHandler(prismaMock, catalogMock);
  });

  it('borra cuando no está referenciado', async () => {
    await handler.execute(new DeleteServiceTypeCommand('st-1'));

    expect(prismaMock.serviceType.delete).toHaveBeenCalledWith({
      where: { id: 'st-1' },
    });
    expect(catalogMock.invalidate).toHaveBeenCalledWith(
      'catalog:service-types:',
    );
  });

  it('lanza 404 si no existe', async () => {
    prismaMock.serviceType.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new DeleteServiceTypeCommand('nope')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza el borrado si hay episodios usándolo', async () => {
    prismaMock.serviceType.findUnique.mockResolvedValue({
      id: 'st-1',
      _count: { links: 2 },
    });

    await expect(
      handler.execute(new DeleteServiceTypeCommand('st-1')),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.serviceType.delete).not.toHaveBeenCalled();
  });
});
