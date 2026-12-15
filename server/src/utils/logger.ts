import pino from 'pino';
import { env } from '../config/env';

export const logger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: 'campustrack-api',
    environment: env.NODE_ENV
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'headers.authorization',
      'headers.cookie',
      'password',
      'passwordHash',
      'token',
      'setupCode',
      'code',
      'otp',
      'invitationToken',
      'sessionToken',
      'recoveryCode'
    ],
    censor: '[REDACTED]'
  }
});
