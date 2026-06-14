import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

const DEFAULT_PLACEHOLDERS = new Set([
  'change-me-access-secret',
  'change-me-refresh-secret',
  'changeme',
  'secret',
]);

function validateBootSecrets(logger: Logger) {
  const isProd = process.env.NODE_ENV === 'production';
  const requiredSecrets = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const;

  for (const key of requiredSecrets) {
    const value = process.env[key];
    if (!value) {
      const msg = `${key} is not set`;
      if (isProd) throw new Error(msg);
      logger.warn(`[boot] ${msg} — set it in .env before deploying to production`);
      continue;
    }
    if (value.length < 32) {
      const msg = `${key} is shorter than 32 characters (got ${value.length})`;
      if (isProd) throw new Error(msg);
      logger.warn(`[boot] ${msg} — use a stronger secret in production`);
    }
    if (DEFAULT_PLACEHOLDERS.has(value)) {
      const msg = `${key} is still set to a placeholder value`;
      if (isProd) throw new Error(msg);
      logger.warn(`[boot] ${msg} — generate a real secret before production`);
    }
  }
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  validateBootSecrets(logger);

  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix('api/v1');

  app.use(json({ limit: '256kb' }));
  app.use(urlencoded({ extended: true, limit: '256kb' }));

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
          'img-src': ["'self'", 'data:', 'blob:'],
          'connect-src': ["'self'"],
          'frame-ancestors': ["'none'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const corsOriginsEnv = process.env.FRONTEND_ORIGIN ?? 'http://localhost:4200';
  const corsOrigins = corsOriginsEnv.split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language'],
    credentials: false,
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  const port = process.env.APP_PORT ?? 3000;
  await app.listen(port);
  logger.log(`Backend running on http://localhost:${port}/api/v1`);
  logger.log(`CORS allowed origins: ${corsOrigins.join(', ')}`);
}
bootstrap();
