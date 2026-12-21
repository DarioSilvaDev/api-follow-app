import { EstimateStatus } from '@prisma/client';
import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { UpdateEstimateStatusCommand } from './update-estimate-status.command';
import { UpdateEstimateStatusHandler } from './update-estimate-status.handler';

/**
 * P0-04 / F-04: el presupuesto se busca acotado al taller del contexto.
 * Uno de otro taller → 404 y sin escritura.
 */
describe('UpdateEstimateStatusHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: UpdateEstimateStatusHandler;
  let prisma: {
    estimate: { findFirst: jest.Mock; update: jest.Mock };
  };

  const run = () =>
    handler.execute(
      new UpdateEstimateStatusCommand(
        'est-A',
        workshopId,
        EstimateStatus.expired,
      ),
    );

  beforeEach(() => {
    prisma = {
      estimate: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'est-A', status: EstimateStatus.sent }),
        update: jest.fn().mockResolvedValue({ id: 'est-A' }),
      },
    };
    handler = new UpdateEstimateStatusHandler(
      prisma as unknown as PrismaService,
    );
  });

  it('actualiza el estado del presupuesto propio', async () => {
    const result = await run();

    expect(result).toEqual(expect.objectContaining({ id: 'est-A' }));
    expect(prisma.estimate.findFirst).toHaveBeenCalledWith({
      where: { id: 'est-A', workshopId },
    });
    expect(prisma.estimate.update).toHaveBeenCalledWith({
      where: { id: 'est-A' },
      data: { status: EstimateStatus.expired },
    });
  });

  it('404 y sin escritura si el presupuesto es de otro taller', async () => {
    prisma.estimate.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.estimate.update).not.toHaveBeenCalled();
  });
});
