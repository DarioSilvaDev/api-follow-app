import { NotFoundException } from '@nestjs/common';
import { SetBusinessHoursHandler } from './set-business-hours.handler';
import { SetBusinessHoursCommand } from './set-business-hours.command';

/**
 * SetBusinessHoursHandler (workshop): la sucursal se valida contra el taller
 * del contexto/path antes de reemplazar horarios. Una sucursal de otro taller
 * responde 404 igual que una inexistente (no se filtra su existencia).
 */
describe('SetBusinessHoursHandler (workshop)', () => {
  let handler: SetBusinessHoursHandler;
  let prisma: any;

  const dto = {
    hours: [{ weekday: 1, opensAt: '09:00', closesAt: '18:00' }],
  };

  const branches = [
    { id: 'b-1', workshopId: 'w-1' },
    { id: 'b-2', workshopId: 'w-2' },
  ];

  beforeEach(() => {
    prisma = {
      workshopBranch: { findFirst: jest.fn() },
      businessHour: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    // Emula el filtro compuesto: solo matchea id + workshopId juntos.
    prisma.workshopBranch.findFirst.mockImplementation(
      ({ where }: { where: { id: string; workshopId: string } }) =>
        Promise.resolve(
          branches.find(
            (b) => b.id === where.id && b.workshopId === where.workshopId,
          ) ?? null,
        ),
    );
    handler = new SetBusinessHoursHandler(prisma);
  });

  it('reemplaza horarios de una sucursal del taller', async () => {
    await handler.execute(new SetBusinessHoursCommand('w-1', 'b-1', dto));

    expect(prisma.workshopBranch.findFirst).toHaveBeenCalledWith({
      where: { id: 'b-1', workshopId: 'w-1' },
    });
    expect(prisma.businessHour.deleteMany).toHaveBeenCalledWith({
      where: { branchId: 'b-1' },
    });
    expect(prisma.businessHour.createMany).toHaveBeenCalled();
  });

  it('404 si la sucursal no existe y no borra horarios', async () => {
    await expect(
      handler.execute(new SetBusinessHoursCommand('w-1', 'b-x', dto)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.businessHour.deleteMany).not.toHaveBeenCalled();
  });

  it('404 si la sucursal pertenece a otro taller y no borra horarios', async () => {
    await expect(
      handler.execute(new SetBusinessHoursCommand('w-1', 'b-2', dto)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.businessHour.deleteMany).not.toHaveBeenCalled();
    expect(prisma.businessHour.createMany).not.toHaveBeenCalled();
  });
});
