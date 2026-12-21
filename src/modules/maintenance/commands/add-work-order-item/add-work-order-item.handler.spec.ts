import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { AddWorkOrderItemDto } from '../../dto/add-work-order-item.dto';
import { AddWorkOrderItemCommand } from './add-work-order-item.command';
import { AddWorkOrderItemHandler } from './add-work-order-item.handler';

/** P0-04 / F-04: no se agregan items a una orden de otro taller (404). */
describe('AddWorkOrderItemHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let handler: AddWorkOrderItemHandler;
  let repository: { addWorkOrderItem: jest.Mock };
  let prisma: { workOrder: { findFirst: jest.Mock } };

  const dto: AddWorkOrderItemDto = {
    type: 'labor',
    description: 'Alineación',
    quantity: 1,
    unitPrice: 100,
  };

  const run = () =>
    handler.execute(new AddWorkOrderItemCommand('wo-A', workshopId, dto));

  beforeEach(() => {
    repository = {
      addWorkOrderItem: jest.fn().mockResolvedValue({ id: 'item-1' }),
    };
    prisma = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-A' }) },
    };
    handler = new AddWorkOrderItemHandler(
      repository as never,
      prisma as unknown as PrismaService,
    );
  });

  it('agrega el item a la orden propia', async () => {
    const result = await run();

    expect(result).toEqual(expect.objectContaining({ id: 'item-1' }));
    expect(repository.addWorkOrderItem).toHaveBeenCalledWith('wo-A', dto);
  });

  it('404 y sin escritura si la orden es de otro taller', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(run()).rejects.toThrow(NotFoundException);
    expect(repository.addWorkOrderItem).not.toHaveBeenCalled();
  });
});
