import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { ApiSuccessBody, HealthPayload } from '@campustrack/shared';
import { env } from './config/env';
import { csrfProtection, attachSession } from './lib/auth';
import { errorHandler } from './middleware/error-handler';
import { notFoundHandler } from './middleware/not-found';
import { requestIdMiddleware } from './middleware/request-id';
import { logger } from './utils/logger';
import { authRouter } from './routes/auth';
import { passkeyRouter } from './routes/passkeys';
import { onboardingRouter } from './routes/onboarding';
import { assetRouter, categoryRouter, departmentRouter } from './routes/assets';
import { workflowRouter } from './routes/workflows';
import { userRouter } from './routes/users';
import { notificationRouter } from './routes/notifications';
import { reportRouter } from './routes/reports';
import { importRouter } from './routes/imports';
import { verificationRouter } from './routes/verification';
import { reservationRouter } from './routes/reservations';
import { procurementRouter } from './routes/procurement';
import { warrantyRouter } from './routes/warranty';
import { settingsRouter } from './routes/settings';
import { publicRouter } from './routes/public';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      // Browsers upgrade insecure subresources when this directive is present.
      // Keep it for HTTPS deployments, but allow an HTTP container smoke test
      // (and local production-mode verification) to render the SPA.
      contentSecurityPolicy: env.APP_ORIGIN.startsWith('https://')
        ? undefined
        : { directives: { 'upgrade-insecure-requests': null } }
    }),
  );
  app.use(
    cors({
      origin: env.APP_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          requestId: res.locals.requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt
        },
        'request completed',
      );
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    const payload: HealthPayload = {
      status: 'ok',
      service: 'campustrack-api',
      version: process.env.npm_package_version ?? '0.1.0',
      timestamp: new Date().toISOString()
    };
    const body: ApiSuccessBody<HealthPayload> = { data: payload };
    res.status(200).json(body);
  });

  app.use(attachSession);
  app.use(csrfProtection);

  app.use('/api/auth', authRouter);
  app.use('/api/auth', passkeyRouter);
  app.use('/api', onboardingRouter);
  app.use('/api', departmentRouter);
  app.use('/api', categoryRouter);
  app.use('/api', assetRouter);
  app.use('/api', workflowRouter);
  app.use('/api', userRouter);
  app.use('/api', notificationRouter);
  app.use('/api', reportRouter);
  app.use('/api', importRouter);
  app.use('/api', verificationRouter);
  app.use('/api', reservationRouter);
  app.use('/api', procurementRouter);
  app.use('/api', warrantyRouter);
  app.use('/api', settingsRouter);
  app.use('/api/public', publicRouter);

  if (env.NODE_ENV === 'production') {
    const clientDistDir = env.CLIENT_DIST_DIR
      ? resolve(env.CLIENT_DIST_DIR)
      : resolve(process.cwd(), '..', 'client', 'dist');
    const clientIndex = resolve(clientDistDir, 'index.html');

    if (existsSync(clientIndex)) {
      app.use(express.static(clientDistDir, { index: false, maxAge: '1h' }));
      app.use((req, res, next) => {
        if (
          req.method !== 'GET' ||
          req.path === '/api' ||
          req.path.startsWith('/api/') ||
          extname(req.path)
        ) {
          next();
          return;
        }
        res.sendFile(clientIndex);
      });
    } else {
      logger.warn({ clientDistDir }, 'client build not found; serving API only');
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
