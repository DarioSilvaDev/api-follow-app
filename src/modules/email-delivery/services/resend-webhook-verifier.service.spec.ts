import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { envs } from '../../../config/envs';
import { ResendWebhookVerifier } from './resend-webhook-verifier.service';

/**
 * Firma Standard Webhooks (la que usa Svix/Resend):
 *   base64(HMAC-SHA256(base64decode(secret sin "whsec_"), `${id}.${timestamp}.${payload}`))
 * El header es una lista separada por espacios de `v1,<firma>`.
 */
const KEY_BYTES = Buffer.from('0123456789abcdef0123456789abcdef');
const SECRET = `whsec_${KEY_BYTES.toString('base64')}`;
const PAYLOAD = JSON.stringify({
  type: 'email.delivered',
  created_at: '2026-12-11T10:00:00.000Z',
  data: { email_id: 'em_1' },
});

function sign(
  id: string,
  timestamp: string,
  payload: string,
  secret = SECRET,
): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signature = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${payload}`)
    .digest('base64');
  return `v1,${signature}`;
}

function timestamp(offsetSeconds = 0): string {
  return String(Math.floor(Date.now() / 1000) + offsetSeconds);
}

describe('ResendWebhookVerifier', () => {
  const originalSecret = envs.RESEND_WEBHOOK_SECRET;
  let verifier: ResendWebhookVerifier;

  beforeEach(() => {
    envs.RESEND_WEBHOOK_SECRET = SECRET;
    verifier = new ResendWebhookVerifier();
  });

  afterEach(() => {
    envs.RESEND_WEBHOOK_SECRET = originalSecret;
  });

  it('acepta una firma válida y devuelve el payload parseado + svixId', () => {
    const id = 'msg_1';
    const ts = timestamp();
    const result = verifier.verify(Buffer.from(PAYLOAD), {
      id,
      timestamp: ts,
      signature: sign(id, ts, PAYLOAD),
    });

    expect(result.svixId).toBe(id);
    expect(result.payload.type).toBe('email.delivered');
  });

  it('rechaza una firma inválida', () => {
    const id = 'msg_1';
    const ts = timestamp();
    const signature = sign(
      id,
      ts,
      PAYLOAD,
      `whsec_${Buffer.from('otra-key').toString('base64')}`,
    );

    expect(() =>
      verifier.verify(Buffer.from(PAYLOAD), { id, timestamp: ts, signature }),
    ).toThrow(BadRequestException);
  });

  it('rechaza si falta el cuerpo crudo', () => {
    const id = 'msg_1';
    const ts = timestamp();
    expect(() =>
      verifier.verify(undefined, {
        id,
        timestamp: ts,
        signature: sign(id, ts, PAYLOAD),
      }),
    ).toThrow(BadRequestException);
  });

  it.each(['id', 'timestamp', 'signature'] as const)(
    'rechaza si falta el header svix-%s',
    (missing) => {
      const id = 'msg_1';
      const ts = timestamp();
      const headers: Record<string, string | undefined> = {
        id,
        timestamp: ts,
        signature: sign(id, ts, PAYLOAD),
      };
      headers[missing] = undefined;

      expect(() => verifier.verify(Buffer.from(PAYLOAD), headers)).toThrow(
        BadRequestException,
      );
    },
  );

  it('rechaza un timestamp fuera de la tolerancia (replay)', () => {
    const id = 'msg_1';
    const ts = timestamp(-10 * 60);
    expect(() =>
      verifier.verify(Buffer.from(PAYLOAD), {
        id,
        timestamp: ts,
        signature: sign(id, ts, PAYLOAD),
      }),
    ).toThrow(BadRequestException);
  });

  it('rechaza un payload firmado que no es JSON válido', () => {
    const id = 'msg_1';
    const ts = timestamp();
    const payload = 'not-json';
    expect(() =>
      verifier.verify(Buffer.from(payload), {
        id,
        timestamp: ts,
        signature: sign(id, ts, payload),
      }),
    ).toThrow(BadRequestException);
  });

  it('responde 503 si falta RESEND_WEBHOOK_SECRET', () => {
    envs.RESEND_WEBHOOK_SECRET = undefined;
    expect(() =>
      verifier.verify(Buffer.from(PAYLOAD), {
        id: 'msg_1',
        timestamp: timestamp(),
        signature: 'v1,x',
      }),
    ).toThrow(ServiceUnavailableException);
  });
});
