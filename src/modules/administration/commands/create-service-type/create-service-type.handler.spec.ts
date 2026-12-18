import { ConflictException } from '@nestjs/common';
import { CreateServiceTypeHandler } from './create-service-type.handler';
import { CreateServiceTypeCommand } from './create-service-type.command';
import { CreateServiceTypeDto } from '../../dto/create-service-type.dto';

describe('CreateServiceTypeHandler', () => {
  let prismaMock: any;
  let catalogMock: any;
  let handler: CreateServiceTypeHandler;

  const dto: CreateServiceTypeDto = {
    code: 'alineacion',
    name: 'Alineación',
    description: 'Alineación y balanceo',
  };

  beforeEach(() => {
    prismaMock = {
      serviceType: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'st-1', ...data })),
      },
    };
    catalogMock = { invalidate: jest.fn() };
    handler = new CreateServiceTypeHandler(prismaMock, catalogMock);
  });

  it('crea el service type e invalida las cachés del catálogo', async () => {
    const result = await handler.execute(new CreateServiceTypeCommand(dto));

    expect(prismaMock.serviceType.create).toHaveBeenCalledWith({
      data: {
        code: 'alineacion',
        name: 'Alineación',
        description: 'Alineación y balanceo',
      },
    });
    expect(result.code).toBe('alineacion');
    expect(catalogMock.invalidate).toHaveBeenCalledWith(
      'catalog:service-types:',
    );
    expect(catalogMock.invalidate).toHaveBeenCalledWith('catalog:specialties:');
  });

  it('respeta isActive cuando se envía', async () => {
    await handler.execute(
      new CreateServiceTypeCommand({ ...dto, isActive: false }),
    );

    expect(prismaMock.serviceType.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ isActive: false }),
    });
  });

  it('rechaza un code duplicado', async () => {
    prismaMock.serviceType.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      handler.execute(new CreateServiceTypeCommand(dto)),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.serviceType.create).not.toHaveBeenCalled();
  });
});
