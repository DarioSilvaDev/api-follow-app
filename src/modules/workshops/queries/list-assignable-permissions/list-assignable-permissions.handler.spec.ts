import { ListAssignablePermissionsHandler } from './list-assignable-permissions.handler';

describe('ListAssignablePermissionsHandler', () => {
  const findMany = jest.fn();
  const prisma = { permission: { findMany } } as any;
  const handler = new ListAssignablePermissionsHandler(prisma);

  beforeEach(() => {
    findMany.mockReset();
  });

  it('lists only tenant-assignable permissions (platform modules excluded)', async () => {
    const rows = [
      { id: 'p-1', module: 'member', code: 'member.list' },
      { id: 'p-2', module: 'workshop', code: 'workshop.roles.list' },
    ];
    findMany.mockResolvedValue(rows);

    const result = await handler.execute();

    expect(findMany).toHaveBeenCalledWith({
      where: { module: { notIn: ['admin', 'dealership'] } },
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
    expect(result).toEqual(rows);
  });
});
