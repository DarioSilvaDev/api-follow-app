import { ListPermissionsHandler } from './list-permissions.handler';

describe('ListPermissionsHandler', () => {
  let prismaMock: any;
  let handler: ListPermissionsHandler;

  beforeEach(() => {
    prismaMock = {
      permission: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    handler = new ListPermissionsHandler(prismaMock);
  });

  it('ordena por módulo y código', async () => {
    await handler.execute();

    expect(prismaMock.permission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ module: 'asc' }, { code: 'asc' }],
      }),
    );
  });

  it('filtra por módulo cuando se envía ?module=', async () => {
    await handler.execute('workshop');

    expect(prismaMock.permission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { module: 'workshop' } }),
    );
  });

  it('no aplica filtro de módulo cuando no se envía', async () => {
    await handler.execute();

    expect(prismaMock.permission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined }),
    );
  });
});
