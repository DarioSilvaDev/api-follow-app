const LOCAL_DEV_ORIGIN = 'http://localhost:3000';

/**
 * Resuelve los orígenes permitidos por CORS a partir de `CORS_ORIGIN`.
 *
 * - Lee SIEMPRE la variable (antes `main.ts` hardcodeaba el array: en dev la
 *   env var se ignoraba y en prod no se parseaba la lista — D-212).
 * - Acepta lista separada por comas y normaliza cada entrada (trim,
 *   minúsculas, sin `/` final): el header `Origin` que mandan los browsers
 *   nunca lleva barra ni mayúsculas, así que `https://x.vercel.app/` no
 *   matchearía contra `https://x.vercel.app`.
 * - En no-producción agrega `http://localhost:3000` para el dev local.
 * - `*` (o lista vacía) se traduce en `true`, que refleja el origen del
 *   request: con `credentials: true` el `*` literal lo rechazan los browsers.
 */
export function resolveCorsOrigins(
  raw: string | undefined,
  nodeEnv: string,
): true | string[] {
  const origins = (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);

  if (nodeEnv !== 'production' && !origins.includes(LOCAL_DEV_ORIGIN)) {
    origins.push(LOCAL_DEV_ORIGIN);
  }

  if (origins.length === 0 || origins.includes('*')) {
    return true;
  }

  return origins;
}
