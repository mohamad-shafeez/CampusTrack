import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';

// Load the repository root .env first, then an optional server-local override.
loadEnv({ path: resolve(process.cwd(), '..', '.env') });
loadEnv({ path: resolve(process.cwd(), '.env'), override: true });

const booleanString = (defaultValue: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform((value) => value === 'true');

const DEVELOPMENT_SESSION_SECRET = 'dev-only-session-secret-change-me-please-123456';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  CLIENT_DIST_DIR: z.string().trim().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().min(1).optional(),

  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters')
    .default(DEVELOPMENT_SESSION_SECRET),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
  COOKIE_NAME: z.string().trim().min(1).max(80).default('campustrack_session'),
  OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),

  INITIAL_ADMIN_SETUP_CODE: z.string().min(8).optional(),

  WEBAUTHN_RP_ID: z.string().trim().min(1).default('localhost'),
  WEBAUTHN_RP_NAME: z.string().trim().min(1).default('CampusTrack'),
  WEBAUTHN_ORIGIN: z.string().url().default('http://localhost:5173'),

  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
  SMTP_SECURE: booleanString('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('CampusTrack <no-reply@campustrack.local>'),
  AUTH_LINK_LOGGING: booleanString('true'),

  SMS_PROVIDER: z.string().trim().default('disabled'),
  SMS_API_URL: z.string().url().optional(),
  SMS_API_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().optional(),

  REMINDER_DAYS: z
    .string()
    .default('30,15,7')
    .transform((value) =>
      value
        .split(',')
        .map((part) => Number(part.trim()))
        .filter((days) => Number.isInteger(days) && days > 0 && days <= 365),
    )
    .refine((values) => values.length > 0, 'REMINDER_DAYS must contain at least one valid day')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.AUTH_LINK_LOGGING) {
  throw new Error('AUTH_LINK_LOGGING must be false in production');
}

if (
  parsed.data.NODE_ENV === 'production' &&
  (parsed.data.SESSION_SECRET === DEVELOPMENT_SESSION_SECRET ||
    parsed.data.SESSION_SECRET.startsWith('replace-with'))
) {
  throw new Error('SESSION_SECRET must be explicitly configured in production');
}

export const env = Object.freeze(parsed.data);

export function isDevelopment(): boolean {
  return env.NODE_ENV === 'development';
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST);
}

export function canLogAuthLinks(): boolean {
  return env.NODE_ENV === 'development' && env.AUTH_LINK_LOGGING;
}
