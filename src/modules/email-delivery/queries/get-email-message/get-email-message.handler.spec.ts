import { PrismaService } from '../../../../common/database/prisma.service';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { GetEmailMessageHandler } from './get-email-message.handler';

describe('GetEmailMessageHandler', () => {
  let handler: GetEmailMessageHandler;
  let findUnique: jest.MockedFunction<(args: unknown) => Promise<unknown>>;

  beforeEach(() => {
    findUnique = jest.fn() as jest.MockedFunction<
      (args: unknown) => Promise<unknown>
    >;
    handler = new GetEmailMessageHandler({
      emailMessage: { findUnique },
    } as unknown as PrismaService);
  });

  it('devuelve el mensaje con sus eventos ordenados por fecha del proveedor', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const message = {
      id,
      template: 'password_reset',
      recipientMasked: 'da***@example.com',
      webhookEvents: [{ id: 'e1' }],
    };
    findUnique.mockResolvedValue(message);

    await expect(handler.execute(id)).resolves.toBe(message);

    expect(findUnique).toHaveBeenCalledWith({
      where: { id },
      include: {
        webhookEvents: { orderBy: { providerCreatedAt: 'asc' } },
      },
    });
  });

  it('lanza NotFound si el id no existe', async () => {
    findUnique.mockResolvedValue(null);

    await expect(
      handler.execute('11111111-1111-4111-8111-111111111111'),
    ).rejects.toThrow(NotFoundException);
  });

  it('lanza NotFound sin consultar la DB si el id no es UUID', async () => {
    await expect(handler.execute('missing')).rejects.toThrow(NotFoundException);
    expect(findUnique).not.toHaveBeenCalled();
  });
});
