import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as cookieParser from 'cookie-parser';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { API_PREFIX, API_VERSION } from './common/constants/routes.constant';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { parseCorsOrigins } from './common/utils/parse-cors-origins.util';
import { resolveRequestId } from './common/utils/request-id.util';

/** Everything around the routes. The tests use the same function. */
export function setupApp(app: INestApplication) {
  (app as NestExpressApplication).set(
    'trust proxy',
    Number(process.env.TRUST_PROXY) || false,
  );

  // One id for the answer, the error and the log
  app.use((req: Request, res: Response, next: NextFunction) => {
    const id = resolveRequestId(req.headers['x-request-id'] as string);
    req.headers['x-request-id'] = id;
    res.setHeader('x-request-id', id);
    next();
  });
  app.use(cookieParser());
  app.use(helmet());

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
    prefix: API_PREFIX,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: parseCorsOrigins(process.env.FRONTEND_URL),
    credentials: true,
    methods: ['GET', 'POST', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
  });
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
  app.enableShutdownHooks();
}
