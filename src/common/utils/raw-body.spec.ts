import { captureResendWebhookRawBody, RESEND_WEBHOOK_PATH } from './raw-body';

type Carrier = Parameters<typeof captureResendWebhookRawBody>[0];

/**
 * TL-2: el cuerpo crudo SOLO se retiene para el webhook de Resend. Si esto
 * falla, toda firma falla; si retiene de más, cada request JSON guarda hasta
 * 1 MB sin necesidad.
 */
describe('captureResendWebhookRawBody', () => {
  const buffer = Buffer.from('{"type":"email.delivered"}');

  const carrier = (originalUrl?: string, url?: string): Carrier =>
    ({ originalUrl, url }) as unknown as Carrier;

  it('guarda el buffer para la ruta exacta del webhook', () => {
    const req = carrier(RESEND_WEBHOOK_PATH);
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBe(buffer);
  });

  it('acepta query string en la URL', () => {
    const req = carrier(`${RESEND_WEBHOOK_PATH}?foo=bar`);
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBe(buffer);
  });

  it('acepta barra final y subrutas', () => {
    const req = carrier(`${RESEND_WEBHOOK_PATH}/`);
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBe(buffer);
  });

  it('NO retiene el cuerpo para otras rutas', () => {
    const req = carrier('/api/auth/login');
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBeUndefined();
  });

  it('NO confunde un prefijo parcial con la ruta del webhook', () => {
    const req = carrier('/api/webhooks/resend-other');
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBeUndefined();
  });

  it('usa req.url cuando originalUrl no está disponible', () => {
    const req = carrier(undefined, RESEND_WEBHOOK_PATH);
    captureResendWebhookRawBody(req, buffer);
    expect(req.rawBody).toBe(buffer);
  });
});
