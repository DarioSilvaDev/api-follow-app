import { ConflictException, NotFoundException } from '@nestjs/common';
import { UpdateServiceTypeHandler } from './update-service-type.handler';
import { UpdateServiceTypeCommand } from './update-service-type.command';

describe('UpdateServiceTypeHandler', () => {
  let prismaMock: any;
  let catalogMock: any;
  let handler: UpdateServiceTypeHandler;

  const existing = {
    id: 'st-1',
    code: 'alineacion',
    name: 'Alineación',
    description: null,
    isActive: true,
  };

  beforeEach(() => {
    prismaMock = {
      serviceType: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update: jest
          .fn()
          .mockImplementation(({ data }) => ({ ...existing, ...data })),
      },
    };
    catalogMock = { invalidate: jest.fn() };
    handler = new UpdateServiceTypeHandler(prismaMock, catalogMock);
  });

  it('actualiza y invalida cachés', async () => {
    const result = await handler.execute(
      new UpdateServiceTypeCommand('st-1', { name: 'Alineado' }),
    );

    expect(prismaMock.serviceType.update).toHaveBeenCalledWith({
      where: { id: 'st-1' },
      data: { name: 'Alineado' },
    });
    expect(result.name).toBe('Alineado');
    expect(catalogMock.invalidate).toHaveBeenCalledWith(
      'catalog:service-types:',
    );
  });

  it('lanza 404 si no existe', async () => {
    prismaMock.serviceType.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new UpdateServiceTypeCommand('nope', { name: 'x' })),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza un code que ya usa otro service type', async () => {
    prismaMock.serviceType.findUnique
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce({ id: 'other' });

    await expect(
      handler.execute(new UpdateServiceTypeCommand('st-1', { code: 'frenos' })),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.serviceType.update).not.toHaveBeenCalled();
  });

  it('no valida unicidad si el code no cambia', async () => {
    await handler.execute(
      new UpdateServiceTypeCommand('st-1', { code: 'alineacion' }),
    );

    expect(prismaMock.serviceType.findUnique).toHaveBeenCalledTimes(1);
  });
});
