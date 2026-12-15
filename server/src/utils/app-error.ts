import type { ApiErrorDetail } from '@campustrack/shared';

interface AppErrorOptions {
  details?: ApiErrorDetail[] | Record<string, unknown>;
  expose?: boolean;
  cause?: unknown;
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[] | Record<string, unknown>;
  readonly expose: boolean;

  constructor(statusCode: number, code: string, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = options.details;
    this.expose = options.expose ?? statusCode < 500;
  }
}
