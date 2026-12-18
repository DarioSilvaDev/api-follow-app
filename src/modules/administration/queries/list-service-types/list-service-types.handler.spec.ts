import { ListAdminServiceTypesHandler } from './list-service-types.handler';
import { PrismaService } from '../../../../common/database/prisma.service';

describe('ListAdminServiceTypesHandler', () => {
  it('lista ordenado por nombre con especialidades y uso', async () => {
    const rows = [{ id: 'st-1' }];
    const prismaMock = {
      serviceType: { findMany: jest.fn().mockResolvedValue(rows) },
    };
    const handler = new ListAdminServiceTypesHandler(
      prismaMock as unknown as PrismaService,
    );

    const result = await handler.execute();

    expect(result).toBe(rows);
    expect(prismaMock.serviceType.findMany).toHaveBeenCalledWith({
      include: {
        specialties: { include: { specialty: true } },
        _count: { select: { links: true } },
      },
      orderBy: { name: 'asc' },
    });
  });
});
