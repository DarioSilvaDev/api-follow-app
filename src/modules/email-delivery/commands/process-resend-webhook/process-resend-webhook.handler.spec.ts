import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { ProcessResendWebhookCommand } from './process-resend-webhook.command';
import { ProcessResendWebhookHandler } from './process-resend-webhook.handler';

interface CommandOverrides {
  svixId?: string;
  type?: string;
  emailId?: string | null;
  createdAt?: string;
  bounce?: { type?: string; subType?: string };
  suppressed?: { type?: string; message?: string };
  subject?: string;
  from?: string;
  to?: string[];
}

interface EventCreateArgs {
  data: Record<string, unknown>;
}

/** Args heterogéneos del updateMany: transición de estado y max(lastEventAt). */
interface UpdateManyArgs {
  where: {
    id: string;
    OR: Array<{
      status?: { in: string[] };
      lastEventAt?: null | { lt: Date };
      OR?: Array<{ lastEventAt: null | { lt: Date } }>;
    }>;
  };
  data: { status?: string; lastEventAt?: Date };
}

interface TxMock {
  emailMessage: {
    findUnique: jest.MockedFunction<
      (args: unknown) => Promise<{ id: string } | null>
    >;
    updateMany: jest.MockedFunction<
      (args: UpdateManyArgs) => Promise<{ count: number }>
    >;
  };
  emailWebhookEvent: {
    create: jest.MockedFunction<(args: EventCreateArgs) => Promise<unknown>>;
  };
}

function command(
  overrides: CommandOverrides = {},
): ProcessResendWebhookCommand {
  const data: Record<string, unknown> = {};
  if (overrides.emailId !== null) {
    data.email_id = overrides.emailId ?? 'em_1';
  }
  if (overrides.bounce) data.bounce = overrides.bounce;
  if (overrides.suppressed) data.suppressed = overrides.suppressed;
  if (overrides.subject) data.subject = overrides.subject;
  if (overrides.from) data.from = overrides.from;
  if (overrides.to) data.to = overrides.to;

  return new ProcessResendWebhookCommand(overrides.svixId ?? 'svix_1', {
    type: overrides.type ?? 'email.delivered',
    created_at: overrides.createdAt ?? '2026-12-11T10:00:00.000Z',
    data,
  });
}

describe('ProcessResendWebhookHandler', () => {
  let handler: ProcessResendWebhookHandler;
  let tx: TxMock;
  let findUnique: jest.MockedFunction<
    (args: unknown) => Promise<{ id: string } | null>
  >;
  let updateMany: jest.MockedFunction<
    (args: UpdateManyArgs) => Promise<{ count: number }>
  >;
  let create: jest.MockedFunction<(args: EventCreateArgs) => Promise<unknown>>;
  let transaction: jest.MockedFunction<
    (fn: (client: TxMock) => unknown) => unknown
  >;

  beforeEach(() => {
    findUnique = jest.fn() as jest.MockedFunction<
      (args: unknown) => Promise<{ id: string } | null>
    >;
    updateMany = jest.fn() as jest.MockedFunction<
      (args: UpdateManyArgs) => Promise<{ count: number }>
    >;
    create = jest.fn() as jest.MockedFunction<
      (args: EventCreateArgs) => Promise<unknown>
    >;
    create.mockResolvedValue({});
    transaction = jest.fn((fn: (client: TxMock) => unknown): unknown => fn(tx));

    tx = {
      emailMessage: { findUnique, updateMany },
      emailWebhookEvent: { create },
    };
    handler = new ProcessResendWebhookHandler({
      $transaction: transaction,
    } as unknown as PrismaService);
  });

  describe('correlación y transición monotónica', () => {
    it('aplica delivered sobre accepted y actualiza lastEventAt', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 1 });

      const result = await handler.execute(command());

      expect(result.outcome).toBe('applied');
      expect(tx.emailMessage.findUnique).toHaveBeenCalledWith({
        where: { providerMessageId: 'em_1' },
        select: { id: true },
      });

      const update = tx.emailMessage.updateMany.mock.calls[0][0];
      expect(update.data).toEqual({ status: 'delivered' });
      // Solo estados de rank menor pueden transicionar a delivered.
      expect(update.where.OR[0].status?.in).toEqual(
        expect.arrayContaining(['accepted', 'delayed']),
      );
      expect(update.where.OR[0].status?.in).not.toContain('bounced');

      // Segundo update: lastEventAt = max(lastEventAt, eventCreatedAt).
      const lastEventUpdate = tx.emailMessage.updateMany.mock.calls[1][0];
      expect(lastEventUpdate.data).toEqual({
        lastEventAt: new Date('2026-12-11T10:00:00.000Z'),
      });
      expect(lastEventUpdate.where).toEqual({
        id: 'm1',
        OR: [
          { lastEventAt: null },
          { lastEventAt: { lt: new Date('2026-12-11T10:00:00.000Z') } },
        ],
      });

      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      expect(event).toMatchObject({
        svixId: 'svix_1',
        type: 'email.delivered',
        emailId: 'em_1',
        emailMessageId: 'm1',
        outcome: 'applied',
      });
    });

    it('NUNCA baja de rango: un email.sent tardío no pisa un bounced', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 0 });

      const result = await handler.execute(command({ type: 'email.sent' }));

      expect(result.outcome).toBe('ignored_stale');
      const update = tx.emailMessage.updateMany.mock.calls[0][0];
      // accepted solo puede aplicarse sobre send_failed (rank 0) o sobre sí
      // mismo con un evento más nuevo.
      expect(update.where.OR[0].status?.in).toEqual(['send_failed']);
      expect(JSON.stringify(update.where)).not.toContain('bounced');
      expect(tx.emailWebhookEvent.create.mock.calls[0][0].data.outcome).toBe(
        'ignored_stale',
      );
    });

    it('con rank igual aplica solo si el evento es más nuevo que lastEventAt', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 1 });

      await handler.execute(command({ type: 'email.complained' }));

      const update = tx.emailMessage.updateMany.mock.calls[0][0];
      const sameRank = update.where.OR.find(
        (clause) => clause.OR !== undefined,
      );
      expect(sameRank?.status?.in).toEqual(
        expect.arrayContaining(['bounced', 'complained', 'suppressed']),
      );
      expect(sameRank?.OR).toEqual([
        { lastEventAt: null },
        { lastEventAt: { lt: new Date('2026-12-11T10:00:00.000Z') } },
      ]);
    });

    it('un delivered posterior a un bounced se registra como stale', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 0 });

      const result = await handler.execute(
        command({ type: 'email.delivered' }),
      );

      expect(result.outcome).toBe('ignored_stale');
    });
  });

  describe('huérfanos', () => {
    it('guarda el evento huérfano si email_id no correlaciona', async () => {
      tx.emailMessage.findUnique.mockResolvedValue(null);

      const result = await handler.execute(command());

      expect(result.outcome).toBe('orphan');
      expect(tx.emailMessage.updateMany).not.toHaveBeenCalled();
      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      expect(event).toMatchObject({
        emailId: 'em_1',
        emailMessageId: null,
        outcome: 'orphan',
      });
    });

    it('sin email_id también es huérfano y no consulta la DB', async () => {
      const result = await handler.execute(command({ emailId: null }));

      expect(result.outcome).toBe('orphan');
      expect(tx.emailMessage.findUnique).not.toHaveBeenCalled();
      expect(
        tx.emailWebhookEvent.create.mock.calls[0][0].data.emailId,
      ).toBeNull();
    });
  });

  describe('tipos desconocidos', () => {
    it('persiste ignored_type y responde sin tocar el mensaje', async () => {
      const result = await handler.execute(command({ type: 'email.opened' }));

      expect(result.outcome).toBe('ignored_type');
      expect(tx.emailMessage.findUnique).not.toHaveBeenCalled();
      expect(tx.emailMessage.updateMany).not.toHaveBeenCalled();
      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      expect(event).toMatchObject({
        type: 'email.opened',
        emailId: 'em_1',
        outcome: 'ignored_type',
      });
    });
  });

  describe('normalización de datos del proveedor', () => {
    it('guarda bounce.type/subType normalizados', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 1 });

      await handler.execute(
        command({
          type: 'email.bounced',
          bounce: { type: 'Permanent', subType: 'General' },
        }),
      );

      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      expect(event.bounceType).toBe('Permanent');
      expect(event.bounceSubType).toBe('General');
    });

    it('guarda suppressed.type como motivo y descarta el mensaje', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 1 });

      await handler.execute(
        command({
          type: 'email.suppressed',
          suppressed: { type: 'Bounced', message: 'user@example.com bounced' },
        }),
      );

      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      expect(event.suppressedReason).toBe('Bounced');
      expect(JSON.stringify(event)).not.toContain('user@example.com');
    });

    it('no persiste PII del payload (subject/from/to)', async () => {
      tx.emailMessage.findUnique.mockResolvedValue({ id: 'm1' });
      tx.emailMessage.updateMany.mockResolvedValue({ count: 1 });

      await handler.execute(
        command({
          subject: 'Tu vehículo ABC123',
          from: 'noreply@hcdv.app',
          to: ['user@example.com'],
        }),
      );

      const event = tx.emailWebhookEvent.create.mock.calls[0][0].data;
      const serialized = JSON.stringify(event);
      expect(serialized).not.toContain('ABC123');
      expect(serialized).not.toContain('user@example.com');
      expect(serialized).not.toContain('noreply@hcdv.app');
    });
  });

  describe('idempotencia', () => {
    it('P2002 por svix-id repetido responde duplicate sin lanzar', async () => {
      tx.emailWebhookEvent.create.mockRejectedValue({ code: 'P2002' });

      const result = await handler.execute(command());

      expect(result.outcome).toBe('duplicate');
    });

    it('propaga errores que no son P2002 (500 transitorio)', async () => {
      transaction.mockImplementation(() => {
        throw new Error('db down');
      });

      await expect(handler.execute(command())).rejects.toThrow('db down');
    });
  });

  describe('validación del payload', () => {
    it('400 si falta type', async () => {
      await expect(
        handler.execute(
          new ProcessResendWebhookCommand('svix_1', {
            created_at: '2026-12-11T10:00:00.000Z',
            data: { email_id: 'em_1' },
          }),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('400 si created_at es inválido', async () => {
      await expect(
        handler.execute(command({ createdAt: 'not-a-date' })),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
