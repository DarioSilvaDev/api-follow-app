import { NotFoundException } from '@nestjs/common';
import { SetServiceTypeSpecialtiesHandler } from './set-service-type-specialties.handler';
import { SetServiceTypeSpecialtiesCommand } from './set-service-type-specialties.command';

describe('SetServiceTypeSpecialtiesHandler', () => {
  let prismaMock: any;
  let catalogMock: any;
  let handler: SetServiceTypeSpecialtiesHandler;

  beforeEach(() => {
    prismaMock = {
      serviceType: {
        findUnique: jest.fn().mockResolvedValue({ id: 'st-1' }),
        update: jest.fn().mockImplementation(({ include }) => ({
          id: 'st-1',
          specialties: [],
          _count: { links: 0 },
          include,
        })),
      },
      specialty: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(where.id.in.map((id: string) => ({ id }))),
          ),
      },
    };
    catalogMock = { invalidate: jest.fn() };
    handler = new SetServiceTypeSpecialtiesHandler(prismaMock, catalogMock);
  });

  it('reemplaza el set y deduplica ids', async () => {
    await handler.execute(
      new SetServiceTypeSpecialtiesCommand('st-1', {
        specialtyIds: ['sp-1', 'sp-1', 'sp-2'],
      }),
    );

    expect(prismaMock.serviceType.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'st-1' },
        data: {
          specialties: {
            deleteMany: {},
            create: [{ specialtyId: 'sp-1' }, { specialtyId: 'sp-2' }],
          },
        },
      }),
    );
    expect(catalogMock.invalidate).toHaveBeenCalledWith(
      'catalog:service-types:',
    );
  });

  it('un array vacío desvincula todas', async () => {
    await handler.execute(
      new SetServiceTypeSpecialtiesCommand('st-1', { specialtyIds: [] }),
    );

    expect(prismaMock.specialty.findMany).not.toHaveBeenCalled();
    expect(prismaMock.serviceType.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { specialties: { deleteMany: {}, create: [] } },
      }),
    );
  });

  it('lanza 404 si el service type no existe', async () => {
    prismaMock.serviceType.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(
        new SetServiceTypeSpecialtiesCommand('nope', { specialtyIds: [] }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lanza 404 si alguna especialidad no existe', async () => {
    prismaMock.specialty.findMany.mockResolvedValue([{ id: 'sp-1' }]);

    await expect(
      handler.execute(
        new SetServiceTypeSpecialtiesCommand('st-1', {
          specialtyIds: ['sp-1', 'sp-missing'],
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.serviceType.update).not.toHaveBeenCalled();
  });
});
