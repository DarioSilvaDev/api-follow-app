import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { CreateEstimateDto } from '../../dto/create-estimate.dto';
import { CreateEstimateCommand } from './create-estimate.command';
import { CreateEstimateHandler } from './create-estimate.handler';

/**
 * P0-04 / F-04: `branchId` y `workOrderId` del body deben pertenecer al taller
 * del contexto; la orden además al mismo vehículo. Cross-tenant → 404 y sin
 * escritura.
 */
describe('CreateEstimateHandler — P0-04/F-04', () => {
  const workshopId = 'workshop-A';
  const customerId = 'user-1';
  const number = 'EST-1';

  let handler: CreateEstimateHandler;
  let repository: { createEstimate: jest.Mock };
  let prisma: {
    workshopBranch: { findFirst: jest.Mock };
    workOrder: { findFirst: jest.Mock };
    vehicleOwnership: { findFirst: jest.Mock };
  };

  const makeDto = (
    overrides: Partial<CreateEstimateDto> = {},
  ): CreateEstimateDto => ({
    vehicleId: 'vehicle-1',
    workshopId,
    branchId: 'branch-A',
    items: [
      { type: 'labor', description: 'Alineación', quantity: 1, unitPrice: 100 },
    ],
    ...overrides,
  });

  const run = (dto: CreateEstimateDto = makeDto()) =>
    handler.execute(
      new CreateEstimateCommand(dto, customerId, number, workshopId),
    );

  beforeEach(() => {
    repository = {
      createEstimate: jest.fn().mockResolvedValue({ id: 'est-1', items: [] }),
    };
    prisma = {
      workshopBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-A' }),
      },
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-A' }) },
      vehicleOwnership: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    handler = new CreateEstimateHandler(
      repository as never,
      prisma as unknown as PrismaService,
    );
  });

  it('crea el presupuesto cuando sucursal y orden pertenecen al taller y vehículo', async () => {
    const result = await run(makeDto({ workOrderId: 'wo-A' }));

    expect(result).toEqual(expect.objectContaining({ id: 'est-1' }));
    expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'wo-A', workshopId, vehicleId: 'vehicle-1' },
      select: { id: true },
    });
    expect(repository.createEstimate).toHaveBeenCalledWith(
      expect.objectContaining({
        workshopId,
        branchId: 'branch-A',
        workOrderId: 'wo-A',
        customerId,
      }),
    );
  });

  it('404 y sin escritura si la sucursal es de otro taller', async () => {
    prisma.workshopBranch.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ branchId: 'branch-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createEstimate).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si la orden es de otro taller', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(run(makeDto({ workOrderId: 'wo-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createEstimate).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si la orden es del taller pero de otro vehículo', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(
      run(makeDto({ workOrderId: 'wo-A', vehicleId: 'vehicle-2' })),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'wo-A', workshopId, vehicleId: 'vehicle-2' },
      select: { id: true },
    });
    expect(repository.createEstimate).not.toHaveBeenCalled();
  });

  it('404 y sin escritura si el body apunta a otro taller', async () => {
    await expect(run(makeDto({ workshopId: 'workshop-B' }))).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.createEstimate).not.toHaveBeenCalled();
  });

  // ── P0-06 / F-07: semántica de customerId ──────────────────

  it('usa el titular activo del vehículo como customerId', async () => {
    prisma.vehicleOwnership.findFirst.mockResolvedValue({ userId: 'owner-1' });

    await run();

    expect(repository.createEstimate).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'owner-1' }),
    );
  });

  it('sin titular usa el usuario del contexto como fallback documentado', async () => {
    await run();

    expect(repository.createEstimate).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
  });

  it('ignora un customerId arbitrario enviado en el body', async () => {
    const dto = { ...makeDto(), customerId: 'attacker' } as CreateEstimateDto;

    await run(dto);

    expect(repository.createEstimate).toHaveBeenCalledWith(
      expect.objectContaining({ customerId }),
    );
    expect(repository.createEstimate).not.toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'attacker' }),
    );
  });
});
