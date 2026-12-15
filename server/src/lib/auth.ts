import argon2 from 'argon2';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@prisma/client';
import { passwordSchema } from '@campustrack/shared';
import { env } from '../config/env';
import { AppError } from '../utils/app-error';
import { prisma } from './prisma';

export const SESSION_COOKIE = env.COOKIE_NAME;
export const CSRF_COOKIE = `${env.COOKIE_NAME}_csrf`;
const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function tokenMatches(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(token), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function assertPasswordPolicy(password: string): void {
  if (!passwordSchema.safeParse(password).success) {
    throw new AppError(
      422,
      'WEAK_PASSWORD',
      'Use at least 10 characters with uppercase, lowercase, a number, and a symbol.',
    );
  }
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s()-.]/g, '');
}

export function generateOtp(): string {
  return String(randomInt(100_000, 1_000_000));
}

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) {
    return cookies;
  }
  for (const segment of header.split(';')) {
    const index = segment.indexOf('=');
    if (index < 0) {
      continue;
    }
    const key = segment.slice(0, index).trim();
    const rawValue = segment.slice(index + 1).trim();
    if (!key) {
      continue;
    }
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function cookieOptions(maxAgeMs: number, httpOnly: boolean): string {
  const parts = [
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`
  ];
  if (httpOnly) {
    parts.push('HttpOnly');
  }
  if (env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function setSessionCookie(res: Response, token: string): void {
  res.append('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions(SESSION_TTL_MS, true)}`);
}

function setCsrfCookie(res: Response, token: string): void {
  res.append('Set-Cookie', `${CSRF_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions(SESSION_TTL_MS, false)}`);
}

export function clearSessionCookie(res: Response): void {
  res.append('Set-Cookie', `${SESSION_COOKIE}=; ${cookieOptions(0, true)}`);
}

export function issueCsrfToken(res: Response): string {
  const token = randomToken(24);
  setCsrfCookie(res, token);
  return token;
}

export function getCsrfToken(req: Request): string | undefined {
  return parseCookies(req.headers.cookie)[CSRF_COOKIE];
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const cookieToken = getCsrfToken(req);
  const headerToken = req.header('x-csrf-token');
  if (!cookieToken || !headerToken) {
    next(new AppError(403, 'CSRF_FAILED', 'Your request could not be verified. Refresh and try again.'));
    return;
  }
  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);
  if (cookieBuffer.length !== headerBuffer.length || !timingSafeEqual(cookieBuffer, headerBuffer)) {
    next(new AppError(403, 'CSRF_FAILED', 'Your request could not be verified. Refresh and try again.'));
    return;
  }
  next();
}

export async function attachSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) {
      next();
      return;
    }
    const tokenHash = hashToken(token);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true }
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.user.accountStatus !== 'ACTIVE'
    ) {
      if (session && !session.revokedAt) {
        await prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date() }
        });
      }
      clearSessionCookie(res);
      next();
      return;
    }

    req.authUser = session.user;
    req.sessionId = session.id;
    await prisma.session.update({
      where: { id: session.id },
      data: {
        lastSeenAt: new Date(),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS)
      }
    });
    // Keep the browser cookies alive alongside the database inactivity window.
    setSessionCookie(res, token);
    const csrfToken = getCsrfToken(req);
    if (csrfToken) {
      setCsrfCookie(res, csrfToken);
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authUser) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
      return;
    }
    next();
  };
}

export async function createSessionForUser(
  req: Request,
  res: Response,
  userId: string,
): Promise<{ token: string; csrfToken: string }> {
  const token = randomToken(48);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      userAgent: req.header('user-agent')?.slice(0, 500),
      ipAddress: req.ip || undefined,
      expiresAt
    }
  });
  setSessionCookie(res, token);
  const csrfToken = issueCsrfToken(res);
  return { token, csrfToken };
}

export async function revokeCurrentSession(req: Request): Promise<void> {
  if (req.sessionId) {
    await prisma.session.updateMany({
      where: { id: req.sessionId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
}

export function clearAuthCookies(res: Response): void {
  clearSessionCookie(res);
  res.append('Set-Cookie', `${CSRF_COOKIE}=; ${cookieOptions(0, false)}`);
}

const rateLimitState = new Map<string, { count: number; resetAt: number }>();
const MAX_RATE_LIMIT_ENTRIES = 20_000;
let rateLimitOperations = 0;

function pruneRateLimits(now: number, protectedKey: string): void {
  rateLimitOperations += 1;
  if (rateLimitState.size < 5_000 && rateLimitOperations % 256 !== 0) {
    return;
  }
  for (const [key, entry] of rateLimitState) {
    if (entry.resetAt <= now) {
      rateLimitState.delete(key);
    }
  }
  if (rateLimitState.size <= MAX_RATE_LIMIT_ENTRIES) {
    return;
  }
  // Bound memory if an attacker floods unique keys. Never evict the current limiter.
  for (const key of rateLimitState.keys()) {
    if (rateLimitState.size <= MAX_RATE_LIMIT_ENTRIES) {
      break;
    }
    if (key !== protectedKey) {
      rateLimitState.delete(key);
    }
  }
}

export function assertRateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  pruneRateLimits(now, key);
  const current = rateLimitState.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitState.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (current.count >= limit) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
  }
  current.count += 1;
}

export function resetRateLimit(key: string): void {
  rateLimitState.delete(key);
}
