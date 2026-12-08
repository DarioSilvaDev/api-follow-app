import { ConflictException } from '@nestjs/common';
import { CreatePermissionHandler } from './create-permission.handler';
import { CreatePermissionCommand } from './create-permission.command';
import { CreatePermissionDto } from '../../dto/create-permission.dto';

describe('CreatePermissionHandler', () => {
  let prismaMock: any;
  let handler: CreatePermissionHandler;

  const dto: CreatePermissionDto = {
    module: 'workshop',
    resource: 'inventory',
    action: 'read',
    description: 'Read inventory',
  };

  beforeEach(() => {
    prismaMock = {
      permission: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'p1', ...data })),
      },
    };
    handler = new CreatePermissionHandler(prismaMock);
  });

  it('deriva el code como module.resource.action', async () => {
    const result = await handler.execute(new CreatePermissionCommand(dto));

    expect(prismaMock.permission.create).toHaveBeenCalledWith({
      data: {
        module: 'workshop',
        resource: 'inventory',
        action: 'read',
        code: 'workshop.inventory.read',
        description: 'Read inventory',
      },
    });
    expect(result.code).toBe('workshop.inventory.read');
  });

  it('usa null cuando no se envía descripción', async () => {
    await handler.execute(
      new CreatePermissionCommand({
        module: 'workshop',
        resource: 'inventory',
        action: 'write',
      }),
    );

    expect(prismaMock.permission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ description: null }),
    });
  });

  it('rechaza un permiso duplicado', async () => {
    prismaMock.permission.findFirst.mockResolvedValue({ id: 'existing' });

    await expect(
      handler.execute(new CreatePermissionCommand(dto)),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.permission.create).not.toHaveBeenCalled();
  });
});
