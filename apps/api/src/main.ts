import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { initSentry } from './common/sentry';

// Initialise error monitoring before anything else so early failures are
// captured. No-ops when SENTRY_DSN is unset.
initSentry();

async function bootstrap() {
  // rawBody is required for Stripe webhook signature verification
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  app.use(helmet());

  app.enableCors({
    origin: process.env.APP_BASE_URL ?? 'http://localhost:3000',
    credentials: true,
  });

  // Behind a reverse proxy (load balancer) the original scheme arrives in
  // x-forwarded-proto; trust the proxy and redirect plain HTTP to HTTPS.
  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.secure) {
        next();
        return;
      }
      res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const port = process.env.PORT ?? 8000;
  await app.listen(port);
  new Logger('Bootstrap').log(`API listening on port ${port}`);
}
void bootstrap();
