import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import compression from 'compression';
import { json, type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggerService } from './common/logger/logger.service';
import { RedisIoAdapter } from './redis/redis-io.adapter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const logger = new LoggerService();
  app.useLogger(logger);
  // A stray rejected promise (for example a dropped database connection in a background job) must be logged, not crash every request in flight.
  process.on('unhandledRejection', (reason) => {
    logger.error(`Unhandled rejection: ${reason instanceof Error ? reason.stack ?? reason.message : String(reason)}`);
  });
  app.enableShutdownHooks();
  app.useWebSocketAdapter(new RedisIoAdapter(app));
  // How many proxies, such as nginx, stand in front. Too high a number would let callers fake their address.
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
  if (process.env.NODE_ENV === 'production' && !process.env.INTERNAL_API_KEY) {
    logger.warn('INTERNAL_API_KEY is not set, so everyone using the web app shares the same sign-in limits');
  }

  // Security headers
  app.use(helmet({
    crossOriginEmbedderPolicy: false, // Required for Swagger UI
    contentSecurityPolicy: false,     // Managed at the reverse-proxy level
  }));

  // Only the CSV import needs big bodies (2,000 rows); everything else keeps the 100 KB default. Parsed here first,
  // so the default parser that Nest adds later skips these requests. Wrapped because Nest leaves out its own JSON
  // parser for every route if it finds a middleware named "jsonParser" already registered.
  const importJson = json({ limit: '6mb' });
  app.use('/api/v1/employees/import', (req: Request, res: Response, next: NextFunction) => importJson(req, res, next));
  // A 2 MB document arrives as about 2.7 MB of base64. Only the upload itself (POST /documents) gets the bigger limit.
  const uploadJson = json({ limit: '4mb' });
  app.use('/api/v1/documents', (req: Request, res: Response, next: NextFunction) =>
    req.method === 'POST' && (req.path === '/' || req.path === '') ? uploadJson(req, res, next) : next(),
  );
  // Razorpay signs the exact bytes it sends, so the webhook keeps them beside the parsed body.
  const webhookJson = json({
    limit: '1mb',
    verify: (req, _res, buf) => { (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf); },
  });
  app.use('/api/v1/billing/webhook', (req: Request, res: Response, next: NextFunction) => webhookJson(req, res, next));

  // Gzip responses
  app.use(compression());

  // CORS configuration from environment
  const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',').map(o => o.trim());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });
  logger.log(`CORS enabled for origins: ${allowedOrigins.join(', ')}`);

  // API versioning: v1 prefix
  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger â€” available only outside production
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Monja HRMS API')
      .setDescription('REST API for the Monja HRMS platform')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  logger.log(`API running on http://localhost:${port}/api/v1`);
  if (process.env.NODE_ENV !== 'production') {
    logger.log(`Swagger docs at http://localhost:${port}/api/docs`);
  }
}

void bootstrap();
