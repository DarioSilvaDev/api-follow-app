import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { ListEmailMessagesHandler } from './list-email-messages.handler';

describe('ListEmailMessagesHandler', () => {
  let handler: ListEmailMessagesHandler;
  let findMany: jest.MockedFunction<(args: unknown) => Promise<unknown[]>>;
  let count: jest.MockedFunction<(args: unknown) => Promise<number>>;

  beforeEach(() => {
    findMany = jest.fn() as jest.MockedFunction<
      (args: unknown) => Promise<unknown[]>
    >;
    count = jest.fn() as jest.MockedFunction<
      (args: unknown) => Promise<number>
    >;
    handler = new ListEmailMessagesHandler({
      emailMessage: { findMany, count },
    } as unknown as PrismaService);
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
  });

  it('usa defaults page 1 / limit 20', async () => {
    const result = await handler.execute({});

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, skip: 0, take: 20 }),
    );
    expect(result.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('pagina y ordena por createdAt desc', async () => {
    count.mockResolvedValue(45);

    const result = await handler.execute({ page: 3, limit: 10 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result.meta).toEqual({
      total: 45,
      page: 3,
      limit: 10,
      totalPages: 5,
    });
  });

  it('clampea el limit al máximo permitido', async () => {
    await handler.execute({ limit: 1000 });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
  });

  it('rechaza page/limit inválidos', async () => {
    await expect(handler.execute({ page: 0 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(handler.execute({ limit: Number.NaN })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('filtra por status válido', async () => {
    await handler.execute({ status: 'bounced' });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'bounced' } }),
    );
  });

  it('rechaza un status desconocido', async () => {
    await expect(handler.execute({ status: 'exploded' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('filtra por template y providerMessageId', async () => {
    await handler.execute({
      template: 'password_reset',
      providerMessageId: 'em_1',
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { template: 'password_reset', providerMessageId: 'em_1' },
      }),
    );
  });

  it('arma el rango de fechas y expande `to` cuando es date-only', async () => {
    await handler.execute({ from: '2026-12-01', to: '2026-12-11' });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          createdAt: {
            gte: new Date('2026-12-01'),
            lte: new Date('2026-12-11T23:59:59.999Z'),
          },
        },
      }),
    );
  });

  it('respeta `to` con timestamp explícito', async () => {
    await handler.execute({ to: '2026-12-11T10:00:00.000Z' });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          createdAt: { lte: new Date('2026-12-11T10:00:00.000Z') },
        },
      }),
    );
  });

  it('rechaza fechas inválidas', async () => {
    await expect(handler.execute({ from: 'ayer' })).rejects.toThrow(
      BadRequestException,
    );
  });
});
