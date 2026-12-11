import * as Joi from 'joi';
import * as dotenv from 'dotenv';

// M-12: en producción las variables las inyecta la plataforma y NO se carga
// ningún archivo.
// Fuera de producción se carga el `.env` estándar de dotenv, salvo que se pida
// uno explícito por DOTENV_CONFIG_PATH/ENV_FILE (dotenv también reconoce
// DOTENV_CONFIG_PATH por su cuenta; lo leemos acá para que un archivo explícito
// funcione incluso en producción). NODE_ENV se evalúa del entorno del proceso,
// no del archivo.
const explicitEnvFile = process.env.DOTENV_CONFIG_PATH ?? process.env.ENV_FILE;
if (explicitEnvFile) {
  dotenv.config({ path: explicitEnvFile });
} else if (process.env.NODE_ENV !== 'production') {
  dotenv.config();
}

interface Ienvs {
  PORT: number;
  NODE_ENV: string;
  /** Nivel mínimo de logs pino (`fatal|error|warn|info|debug|trace`). Default: `info`. */
  LOG_LEVEL: string;
  /** Credenciales de Observe. Obligatorias sólo cuando NODE_ENV=production. */
  OBSERVE_APP_KEY?: string;
  OBSERVE_APP_SECRET?: string;
  OBSERVE_SERVICE_ID: string;
  OBSERVE_TRACES_SAMPLE_RATE: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_ACCESS_EXPIRES_IN: string;
  JWT_REFRESH_SECRET: string;
  JWT_REFRESH_EXPIRES_IN: string;
  MAIL_PROVIDER?: 'resend' | 'nodemailer' | 'mock';
  SMTP_HOST?: string;
  SMTP_PORT?: number;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_SECURE?: boolean;
  SMTP_FROM: string;
  SMTP_RETRY_ATTEMPTS: number;
  /** Base del backoff exponencial entre reintentos, en ms. */
  SMTP_RETRY_BASE_DELAY_MS: number;
  RESEND_API_KEY?: string;
  /**
   * Secreto de firma del webhook de Resend (Svix). Opcional: si falta, el
   * endpoint responde 503 y Resend reintenta hasta que se configure. No se
   * hace `required` para no romper entornos existentes (TL-2).
   */
  RESEND_WEBHOOK_SECRET?: string;
  /**
   * Tope de espera de la llamada HTTP al proveedor de email. El SDK no impone
   * ninguno y su `catch` descarta el error original, así que sin este tope un
   * request colgado retiene el listener indefinidamente sin dejar rastro
   * (mismo motivo por el que se exigieron los timeouts SMTP en D-114).
   */
  MAIL_SEND_TIMEOUT_MS: number;
  API_URL: string;
  VERIFICATION_TOKEN_EXPIRY_HOURS: number;
  THROTTLE_TTL: number;
  THROTTLE_LIMIT: number;
  MAX_LOGIN_ATTEMPTS: number;
  ACCOUNT_LOCKOUT_MINUTES: number;
  CORS_ORIGIN: string;
  CORS_ORIGIN_PATTERNS: string;
  /**
   * SameSite de las cookies de sesión (access/refresh/impersonation).
   * `none` (default de este PR) preserva el comportamiento actual; el objetivo
   * final es `lax` una vez verificado el guard de Origin.
   */
  COOKIE_SAMESITE: 'lax' | 'strict' | 'none';
  /**
   * Modo del guard CSRF de Origin: `false` = log-only (default), `true` =
   * rechaza con 403. Rollout: log-only → enforce → SameSite=lax.
   */
  CSRF_ORIGIN_ENFORCE: boolean;
  SUPER_ADMIN_EMAIL?: string;
  SUPER_ADMIN_PASS?: string;
  R2_REGION: string;
  R2_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET?: string;
  // B2_REGION: string;
  // B2_ENDPOINT?: string;
  // B2_KEY_ID?: string;
  // B2_APP_KEY?: string;
  // B2_BUCKET?: string;
  // B2_PUBLIC_URL?: string;
  SIGNED_URL_EXPIRES_SECONDS: number;
  FRONTEND_URL: string;
  DEFAULT_PHONE_COUNTRY_CODE: string;
}

const schema = Joi.object({
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  // Observe queda deshabilitado fuera de producción, así que en dev/test no
  // exigimos credenciales. En producción fallamos rápido si faltan; el error
  // de Joi nombra la variable, nunca su valor.
  OBSERVE_APP_KEY: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.string().allow('').optional(),
  }),
  OBSERVE_APP_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.string().allow('').optional(),
  }),
  OBSERVE_SERVICE_ID: Joi.string().min(1).max(100).default('api-follow-app'),
  // 0 NO se usa: el SDK lo interpreta como "unset" y termina enviando todo.
  OBSERVE_TRACES_SAMPLE_RATE: Joi.number().min(0.01).max(1).default(1),
  DATABASE_URL: Joi.string().required(),
  JWT_SECRET: Joi.string().required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('1500'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  JWT_REFRESH_SECRET: Joi.string().required(),
  MAIL_PROVIDER: Joi.string()
    .valid('resend', 'nodemailer', 'mock')
    .default('resend'),
  SMTP_HOST: Joi.string().when('MAIL_PROVIDER', {
    is: 'nodemailer',
    then: Joi.string().required(),
    otherwise: Joi.string().optional(),
  }),
  SMTP_PORT: Joi.number().when('MAIL_PROVIDER', {
    is: 'nodemailer',
    then: Joi.number().required(),
    otherwise: Joi.number().optional(),
  }),
  SMTP_USER: Joi.string().when('MAIL_PROVIDER', {
    is: 'nodemailer',
    then: Joi.string().required(),
    otherwise: Joi.string().optional(),
  }),
  SMTP_PASS: Joi.string().when('MAIL_PROVIDER', {
    is: 'nodemailer',
    then: Joi.string().required(),
    otherwise: Joi.string().optional(),
  }),
  SMTP_SECURE: Joi.boolean().optional().default(false),
  RESEND_API_KEY: Joi.string().when('MAIL_PROVIDER', {
    is: 'resend',
    then: Joi.string().required(),
    otherwise: Joi.string().optional(),
  }),
  // TL-2: opcional a propósito. El webhook chequea en runtime y responde 503
  // si falta; el checklist de deploy lo exige para producción.
  RESEND_WEBHOOK_SECRET: Joi.string().allow('').optional(),
  MAIL_SEND_TIMEOUT_MS: Joi.number().default(15000),
  SMTP_FROM: Joi.string().required(),
  SMTP_RETRY_ATTEMPTS: Joi.number().integer().min(1).max(5).default(3),
  SMTP_RETRY_BASE_DELAY_MS: Joi.number().default(2000),
  API_URL: Joi.string().required(),
  VERIFICATION_TOKEN_EXPIRY_HOURS: Joi.number().default(24),
  THROTTLE_TTL: Joi.number().default(60),
  THROTTLE_LIMIT: Joi.number().default(10),
  MAX_LOGIN_ATTEMPTS: Joi.number().default(5),
  ACCOUNT_LOCKOUT_MINUTES: Joi.number().default(15),
  CORS_ORIGIN: Joi.string().default('*'),
  // Regex opcional (auto-anclada) para orígenes que rotan, típicamente
  // previews de Vercel. Vacío = solo CORS_ORIGIN exacto.
  CORS_ORIGIN_PATTERNS: Joi.string().allow('').default(''),
  // Default `none` en este PR para que el deploy sea inocuo. El objetivo final
  // es `lax` una vez verificado (en log-only y luego enforce) el guard de
  // Origin: con `lax` el browser no manda la cookie en requests cross-site
  // mutantes, que es la segunda capa de la mitigación CSRF.
  COOKIE_SAMESITE: Joi.string().valid('lax', 'strict', 'none').default('none'),
  // `false` = log-only (no bloquea), `true` = enforce (403). Se acepta la
  // representación string `true|false` que llega desde el entorno.
  CSRF_ORIGIN_ENFORCE: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(false),
  SUPER_ADMIN_EMAIL: Joi.string().email().optional(),
  SUPER_ADMIN_PASS: Joi.string().optional(),
  R2_REGION: Joi.string().required(),
  R2_ENDPOINT: Joi.string().required(),
  R2_ACCESS_KEY_ID: Joi.string().required(),
  R2_SECRET_ACCESS_KEY: Joi.string().required(),
  R2_BUCKET: Joi.string().required(),
  // B2_REGION: Joi.string().required(),
  // B2_ENDPOINT: Joi.string().required(),
  // B2_KEY_ID: Joi.string().required(),
  // B2_APP_KEY: Joi.string().required(),
  // B2_BUCKET: Joi.string().required(),
  // B2_PUBLIC_URL: Joi.string().required(),
  SIGNED_URL_EXPIRES_SECONDS: Joi.number().default(3600),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),
  // Prefijo país fijo para normalizar celulares a E.164 (D-173). Opcional a
  // propósito: si fuera required, rompería todos los entornos existentes (R-11).
  DEFAULT_PHONE_COUNTRY_CODE: Joi.string()
    .pattern(/^\+\d{1,3}$/)
    .default('+54'),
}).unknown(true);

const { error, value: validatedEnvs } = schema.validate(process.env, {
  stripUnknown: true,
}) as { error?: Joi.ValidationError; value: Ienvs };

if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

export const envs: Ienvs = validatedEnvs;
