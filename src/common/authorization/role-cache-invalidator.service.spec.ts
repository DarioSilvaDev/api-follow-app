import { RoleCacheInvalidator } from './role-cache-invalidator.service';

describe('RoleCacheInvalidator — R7', () => {
  it('invalida TODOS los miembros activos del rol (global + scopes)', async () => {
    const prisma = {
      workshopMember: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ userId: 'u-1' }, { userId: 'u-2' }]),
      },
    };
    const cache = { invalidateUser: jest.fn() };
    const service = new RoleCacheInvalidator(prisma as any, cache as any);

    await service.invalidateWorkshopRole('r-1', 'w-1');

    expect(prisma.workshopMember.findMany).toHaveBeenCalledWith({
      where: { roleId: 'r-1', workshopId: 'w-1', status: 'active' },
      select: { userId: true },
    });
    expect(cache.invalidateUser).toHaveBeenCalledTimes(2);
    expect(cache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(cache.invalidateUser).toHaveBeenCalledWith('u-2');
  });

  it('sin miembros → no invalida nada', async () => {
    const prisma = { workshopMember: { findMany: jest.fn().mockResolvedValue([]) } };
    const cache = { invalidateUser: jest.fn() };
    const service = new RoleCacheInvalidator(prisma as any, cache as any);

    await service.invalidateWorkshopRole('r-1', 'w-1');
    expect(cache.invalidateUser).not.toHaveBeenCalled();
  });
});
