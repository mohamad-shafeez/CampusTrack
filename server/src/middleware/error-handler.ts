import type { ErrorRequestHandler } from 'express';
import type { ApiErrorBody } from '@campustrack/shared';
import { AppError } from '../utils/app-error';
import { logger } from '../utils/logger';

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId =
    typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;
  const appError =
    error instanceof AppError
      ? error
      : error instanceof SyntaxError && 'body' in error
        ? new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.')
        : new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');

  if (appError.statusCode >= 500) {
    logger.error(
      {
        err: error,
        requestId,
        method: req.method,
        path: req.originalUrl
      },
      'request failed'
    );
  } else {
    logger.warn(
      {
        code: appError.code,
        requestId,
        method: req.method,
        path: req.originalUrl
      },
      'request rejected'
    );
  }

  const body: ApiErrorBody = {
    error: {
      code: appError.code,
      message: appError.expose ? appError.message : 'Something went wrong. Please try again.',
      details: appError.expose ? appError.details : undefined,
      requestId
    }
  };

  res.status(appError.statusCode).json(body);
};
