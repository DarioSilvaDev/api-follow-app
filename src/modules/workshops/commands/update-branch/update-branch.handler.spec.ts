import { NotFoundException } from '@nestjs/common';
import { UpdateBranchHandler } from './update-branch.handler';
import { UpdateBranchCommand } from './update-branch.command';

/**
 * UpdateBranchHandler (workshop): edición de datos de una sucursal por
 * `workshop.branch.update`. El tenant se valida en el handler: una sucursal
 * de otro taller responde 404 igual que una inexistente.
 */
describe('UpdateBranchHandler (workshop)', () => {
  let handler: UpdateBranchHandler;
  let prisma: any;

  const branch = {
    id: 'b-1',
    workshopId: 'w-1',
    name: 'Sede Central',
    phone: '3511234567',
    email: 'sede@taller.com',
    street: 'Av. Colón',
    streetNumber: '123',
    city: 'Córdoba',
    state: 'Córdoba',
    country: 'Argentina',
    postalCode: '5000',
    isHeadquarters: true,
    isActive: true,
  };

  beforeEach(() => {
    prisma = {
      workshopBranch: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };
    handler = new UpdateBranchHandler(prisma);
  });

  it('actualiza solo los campos enviados de una sucursal del taller', async () => {
    prisma.workshopBranch.findUnique.mockResolvedValue(branch);
    prisma.workshopBranch.update.mockResolvedValue({
      ...branch,
      name: 'Sede Norte',
    });

    const result = await handler.execute(
      new UpdateBranchCommand('w-1', 'b-1', { name: 'Sede Norte' }),
    );

    expect(prisma.workshopBranch.findUnique).toHaveBeenCalledWith({
      where: { id: 'b-1' },
    });
    expect(prisma.workshopBranch.update).toHaveBeenCalledWith({
      where: { id: 'b-1' },
      data: { name: 'Sede Norte' },
    });
    expect(result.name).toBe('Sede Norte');
  });

  it('404 si la sucursal no existe', async () => {
    prisma.workshopBranch.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new UpdateBranchCommand('w-1', 'b-x', { name: 'X' })),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.workshopBranch.update).not.toHaveBeenCalled();
  });

  it('404 si la sucursal pertenece a otro taller (no filtra su existencia)', async () => {
    prisma.workshopBranch.findUnique.mockResolvedValue({
      ...branch,
      workshopId: 'w-2',
    });

    await expect(
      handler.execute(new UpdateBranchCommand('w-1', 'b-1', { name: 'X' })),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.workshopBranch.update).not.toHaveBeenCalled();
  });
});
