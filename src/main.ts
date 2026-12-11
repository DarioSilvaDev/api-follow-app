import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { envs } from './config/envs';
import { Logger } from 'nestjs-pino';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import * as express from 'express';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { resolveCorsOrigins } from './common/utils/cors-origins';
import { captureResendWebhookRawBody } from './common/utils/raw-body';
import { ObserveInstrument } from './observe';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // bufferLogs: los logs de bootstrap (módulos cargados, mapeo de rutas…)
    // se bufferean y se vuelcan por pino apenas useLogger() está activo.
    bufferLogs: true,
    // Instrumentación del SDK de Observe: NOTE la creación de instancias para
    // abrir spans sobre providers, handlers y queries. Convive con pino.
    instrument: ObserveInstrument,
    cors: {
      // D-212: el CORS lo gobierna CORS_ORIGIN SIEMPRE (antes el array estaba
      // hardcodeado: en dev la env var se ignoraba y en prod no se parseaba
      // la lista separada por comas).
      origin: resolveCorsOrigins(
        envs.CORS_ORIGIN,
        envs.NODE_ENV,
        envs.CORS_ORIGIN_PATTERNS,
      ),
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      credentials: true,
    },
  });

  // M-2: cabeceras de seguridad (helmet 8). La app es una API JSON, así que:
  // - Content-Security-Policy se desactiva: no se sirve un documento HTML con
  //   scripts/estilos propios (sólo JSON y el texto de verify-email), por lo
  //   que la CSP default no protege nada y agrega peso a cada respuesta.
  // - Cross-Origin-Resource-Policy pasa de `same-origin` a `cross-origin`:
  //   el único consumidor es el SPA en otro origen y el default bloquearía
  //   cargas no-CORS de recursos servidos por la API (imágenes, descargas,
  //   iframes). No relaja CORS: eso lo sigue gobernando CORS_ORIGIN.
  // Se mantienen los demás defaults (HSTS, nosniff, no-referrer,
  // X-Frame-Options, COOP, y la eliminación de X-Powered-By).
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // M-10: en producción Render pone UN proxy (su balanceador) delante del
  // proceso. Con `1` Express confía en un solo hop: `req.ip` toma la IP que
  // ese proxy agregó al X-Forwarded-For (el cliente real) en vez de la IP del
  // balanceador, y los throttlers por IP siguen funcionando. NO se usa
  // `true`: confiaría en toda la cadena y un cliente podría spoofear
  // X-Forwarded-For para evadir el rate limit. Fuera de producción no hay
  // proxy, así que no se confía en el header.
  app.set('trust proxy', envs.NODE_ENV === 'production' ? 1 : false);

  // El logger global pasa a ser pino (JSON estructurado, correlación por
  // x-request-id). A partir de aquí, `new Logger(...)` de @nestjs/common
  // escribe por pino y pino-http loguea cada request automáticamente.
  app.useLogger(app.get(Logger));

  app.useGlobalFilters(new AllExceptionsFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // P-1: los uploads van por multipart (multer, con sus propios límites), no
  // por JSON; 1 MB alcanza para cualquier body JSON/urlencoded legítimo y
  // reduce el costo de parseo antes de los guards.
  // TL-2: el webhook de Resend se verifica con la firma Svix sobre el cuerpo
  // CRUDO. El `verify` retiene el buffer SOLO para esa ruta; el resto no paga
  // el costo de memoria. No se usa `rawBody: true` de Nest porque este parser
  // manual corre antes y consume el body (Nest nunca llegaría a verlo).
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => captureResendWebhookRawBody(req, buf),
    }),
  );
  app.use(express.urlencoded({ limit: '1mb', extended: true }));
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  // Necesario para que el SDK de Observe cierre el worker y haga flush del
  // buffer de telemetría antes de que el proceso muera.
  app.enableShutdownHooks();
  await app.listen(envs.PORT);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
