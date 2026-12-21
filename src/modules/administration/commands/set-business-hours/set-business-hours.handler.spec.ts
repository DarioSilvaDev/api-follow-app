import { NotFoundException } from '@nestjs/common';
import { SetBusinessHoursHandler } from './set-business-hours.handler';
import { SetBusinessHoursCommand } from './set-business-hours.command';

/**
 * SetBusinessHoursHandler (admin de plataforma): `:id` de la ruta fija el
 * taller; una sucursal de otro taller responde 404 igual que una inexistente.
 */
describe('SetBusinessHoursHandler (admin)', () => {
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
      $transaction: jest.fn(
        (cb: (tx: any) => Promise<unknown>) => cb(prisma),
      ),
    };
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

  it('reemplaza horarios de una sucursal del taller indicado en la ruta', async () => {
    await handler.execute(new SetBusinessHoursCommand('w-1', 'b-1', dto));

    expect(prisma.businessHour.deleteMany).toHaveBeenCalledWith({
      where: { branchId: 'b-1' },
    });
    expect(prisma.businessHour.createMany).toHaveBeenCalled();
  });

  it('404 si la sucursal pertenece a otro taller y no borra horarios', async () => {
    await expect(
      handler.execute(new SetBusinessHoursCommand('w-1', 'b-2', dto)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.businessHour.deleteMany).not.toHaveBeenCalled();
  });
});
