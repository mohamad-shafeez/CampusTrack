import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../utils/app-error';

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

export function parseWith<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', {
      details: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }))
    });
  }
  return result.data;
}

export function body<T>(schema: z.ZodType<T>, req: Request): T {
  return parseWith(schema, req.body);
}

export function query<T>(schema: z.ZodType<T>, req: Request): T {
  return parseWith(schema, req.query);
}

export function param(req: Request, key: string): string {
  const value = req.params[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new AppError(400, 'INVALID_PARAMETER', `Missing ${key}.`);
  }
  return value;
}

export function requireUser(req: Request) {
  if (!req.authUser) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
  return req.authUser;
}

export function isAdmin(req: Request): boolean {
  return req.authUser?.role === 'ADMIN';
}

export function requireAdmin(req: Request) {
  const user = requireUser(req);
  if (user.role !== 'ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'This action is restricted to administrators.');
  }
  return user;
}

export function requireDepartmentHeadOrAdmin(req: Request) {
  const user = requireUser(req);
  if (user.role !== 'ADMIN' && user.role !== 'DEPARTMENT_HEAD') {
    throw new AppError(403, 'FORBIDDEN', 'This action is restricted to department staff.');
  }
  return user;
}

export function scopedDepartmentId(req: Request, requested?: string | null): string | null {
  const user = requireUser(req);
  if (user.role === 'ADMIN') {
    return requested ?? null;
  }
  if (!user.departmentId) {
    throw new AppError(403, 'NO_DEPARTMENT', 'Your account is not assigned to a department.');
  }
  if (requested && requested !== user.departmentId) {
    throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access another department.');
  }
  return user.departmentId;
}

export function assertDepartmentAccess(req: Request, departmentId: string | null | undefined) {
  const user = requireUser(req);
  if (user.role === 'ADMIN') {
    return;
  }
  if (!user.departmentId || departmentId !== user.departmentId) {
    throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access another department.');
  }
}

export function assertSelfOrAdmin(req: Request, userId: string) {
  const user = requireUser(req);
  if (user.role !== 'ADMIN' && user.id !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot access another user.');
  }
}

export function pagination(query: { page: number; pageSize: number }): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

export function clientIp(req: Request): string | undefined {
  return req.ip || req.socket.remoteAddress || undefined;
}
