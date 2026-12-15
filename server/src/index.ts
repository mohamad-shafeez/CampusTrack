import { createApp } from './app';
import { env } from './config/env';
import { startScheduledJobs } from './lib/jobs';
import { logger } from './utils/logger';

const app = createApp();
const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(
    {
      port: env.PORT,
      appOrigin: env.APP_ORIGIN,
      smtpConfigured: Boolean(env.SMTP_HOST),
      authLinkLogging: env.AUTH_LINK_LOGGING
    },
    'CampusTrack API is listening',
  );
  startScheduledJobs();
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info({ signal }, 'shutting down CampusTrack API');

  const forceExitTimer = setTimeout(() => {
    logger.error('graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((error) => {
    clearTimeout(forceExitTimer);
    if (error) {
      logger.error({ err: error }, 'failed to close HTTP server');
      process.exit(1);
      return;
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
