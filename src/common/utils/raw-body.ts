import type { IncomingMessage } from 'node:http';

/**
 * Ruta pública del webhook de Resend. Es la ÚNICA request cuyo cuerpo crudo se
 * retiene: la firma Svix se calcula sobre los bytes originales y parsear +
 * re-serializar el JSON la invalida (TL-2).
 */
export const RESEND_WEBHOOK_PATH = '/api/webhooks/resend';

interface RawBodyCarrier extends IncomingMessage {
  originalUrl?: string;
  rawBody?: Buffer;
}

/**
 * Callback `verify` de `express.json`.
 *
 * Guarda el buffer crudo en `req.rawBody` solo cuando el path es el webhook de
 * Resend (se acepta query string y barra final). Para el resto de las rutas no
 * retiene nada: el buffer ya lo leyó body-parser, pero no queda referenciado por
 * request (hasta 1 MB cada uno).
 *
 * Se compara contra `originalUrl` porque el middleware corre montado en la raíz,
 * antes del router de Nest: el prefijo global `api` ya está presente.
 */
export function captureResendWebhookRawBody(
  req: RawBodyCarrier,
  buf: Buffer,
): void {
  const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
  if (
    path === RESEND_WEBHOOK_PATH ||
    path.startsWith(`${RESEND_WEBHOOK_PATH}/`)
  ) {
    req.rawBody = buf;
  }
}
