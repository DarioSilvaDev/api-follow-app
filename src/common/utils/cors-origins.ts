const LOCAL_DEV_ORIGIN = 'http://localhost:3000';

/** Origen permitido: string exacto (normalizado) o regex para previews. */
export type AllowedOrigin = string | RegExp;

/**
 * Resuelve los orígenes permitidos por CORS a partir de `CORS_ORIGIN` y,
 * opcionalmente, `CORS_ORIGIN_PATTERNS`.
 *
 * - Lee SIEMPRE la variable (antes `main.ts` hardcodeaba el array: en dev la
 *   env var se ignoraba y en prod no se parseaba la lista separada por comas —
 *   D-212).
 * - Acepta lista separada por comas y normaliza cada entrada (trim,
 *   minúsculas, sin `/` final): el header `Origin` que mandan los browsers
 *   nunca lleva barra ni mayúsculas, así que `https://x.vercel.app/` no
 *   matchearía contra `https://x.vercel.app`.
 * - En no-producción agrega `http://localhost:3000` para el dev local.
 * - `*` NUNCA se refleja (M-3): con `credentials: true` el browser rechaza el
 *   wildcard, y reflejar cualquier origen permitiría que cualquier sitio lea
 *   respuestas autenticadas. En producción `*` (o lista vacía sin patterns) es
 *   un error de configuración y se falla al arrancar; en desarrollo se
 *   descarta y queda `localhost:3000`.
 * - `CORS_ORIGIN_PATTERNS` es UNA regex opcional (podés combinar alternativas
 *   con `|`). Se auto-ancla (`^(?:...)$`) para que un patrón laxo no matchee
 *   por substring, y se compila case-insensitive. Pensada para previews de
 *   Vercel que rotan por deployment; en producción conviene no usarla o
 *   acotarla muchísimo.
 */
export function resolveCorsOrigins(
  raw: string | undefined,
  nodeEnv: string,
  rawPatterns?: string,
): AllowedOrigin[] {
  const origins = (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);

  const hasWildcard = origins.includes('*');
  const explicitOrigins = origins.filter((origin) => origin !== '*');

  const patternSource = rawPatterns?.trim();
  const patterns: RegExp[] = [];
  if (patternSource) {
    try {
      // Auto-anclado: evita que `vercel.app` matchee cualquier substring.
      patterns.push(new RegExp(`^(?:${patternSource})$`, 'i'));
    } catch {
      throw new Error(
        'CORS_ORIGIN_PATTERNS is not a valid regular expression. Fix it or remove it.',
      );
    }
  }

  if (nodeEnv === 'production') {
    if (hasWildcard) {
      throw new Error(
        'CORS_ORIGIN="*" is not allowed in production: list the explicit frontend origin(s), comma-separated. With credentials:true, reflecting any origin is insecure.',
      );
    }
    if (explicitOrigins.length === 0 && patterns.length === 0) {
      throw new Error(
        'CORS_ORIGIN must list the explicit frontend origin(s) in production (comma-separated). Refusing to start with CORS reflecting any origin while credentials:true.',
      );
    }
  }

  if (nodeEnv !== 'production' && !explicitOrigins.includes(LOCAL_DEV_ORIGIN)) {
    explicitOrigins.push(LOCAL_DEV_ORIGIN);
  }

  return [...explicitOrigins, ...patterns];
}

/**
 * ¿El `Origin` del request está permitido? Único punto de matching compartido
 * por CORS (vía el array) y el guard CSRF.
 *
 * `Origin: null` (iframe sandboxeado, file://) NUNCA se acepta, ni siquiera si
 * un pattern lo matcheara.
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowed: AllowedOrigin[],
): boolean {
  if (!origin) return false;

  const normalized = origin.trim().toLowerCase().replace(/\/+$/, '');
  if (!normalized || normalized === 'null') return false;

  return allowed.some((entry) =>
    typeof entry === 'string' ? entry === normalized : entry.test(normalized),
  );
}
