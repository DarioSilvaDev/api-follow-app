import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { UpdateWorkOrderStatusCommand } from './update-work-order-status.command';
import { UpdateWorkOrderStatusHandler } from './update-work-order-status.handler';

/** P0-04 / F-04: no se actualiza el estado de una orden de otro taller (404). */
describe('UpdateWorkOrderStatusHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: UpdateWorkOrderStatusHandler;
  let repository: { updateWorkOrderStatus: jest.Mock };
  let prisma: { workOrder: { findFirst: jest.Mock } };

  const run = () =>
    handler.execute(
      new UpdateWorkOrderStatusCommand('wo-A', workshopId, 'completed', 46000),
    );

  beforeEach(() => {
    repository = {
      updateWorkOrderStatus: jest.fn().mockResolvedValue({ id: 'wo-A' }),
    };
    prisma = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-A' }) },
    };
    handler = new UpdateWorkOrderStatusHandler(
      repository as never,
      prisma as unknown as PrismaService,
    );
  });

  it('actualiza la orden propia', async () => {
    const result = await run();

    expect(result).toEqual(expect.objectContaining({ id: 'wo-A' }));
    expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'wo-A', workshopId },
      select: { id: true },
    });
    expect(repository.updateWorkOrderStatus).toHaveBeenCalledWith(
      'wo-A',
      'completed',
      46000,
    );
  });

  it('404 y sin escritura si la orden es de otro taller', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(repository.updateWorkOrderStatus).not.toHaveBeenCalled();
  });
});
