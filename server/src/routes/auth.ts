import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordResetCompleteSchema,
  passwordResetRequestSchema,
  recoveryCodeResetSchema
} from '@campustrack/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import {
  assertPasswordPolicy,
  assertRateLimit,
  clearAuthCookies,
  createSessionForUser,
  generateOtp,
  hashPassword,
  hashToken,
  issueCsrfToken,
  normalizeEmail,
  normalizePhone,
  randomToken,
  requireAuth,
  resetRateLimit,
  revokeCurrentSession,
  tokenMatches,
  verifyPassword
} from '../lib/auth';
import { writeAudit } from '../lib/audit';
import { asyncHandler, body, clientIp, param, requireUser } from '../lib/http';
import { deliverAuthMessage } from '../lib/mail';
import { deliverSmsMessage } from '../lib/sms';
import { presentUser, safeUserSelect } from '../lib/user-view';
import { AppError } from '../utils/app-error';

export const authRouter = Router();

authRouter.get('/csrf', (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  res.json({ data: { csrfToken } });
});

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: requireUser(req).id },
      select: safeUserSelect
    });
    if (!user) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in again.');
    }
    res.json({ data: { user: presentUser(user) } });
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const input = body(loginSchema, req);
    const identifier = input.identifier.trim();
    assertRateLimit(`login:${clientIp(req) ?? 'unknown'}:${identifier.toLowerCase()}`, 12, 15 * 60_000);

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: normalizeEmail(identifier) }, { employeeId: identifier }]
      },
      select: { ...safeUserSelect, passwordHash: true, failedLoginAttempts: true, lockedUntil: true }
    });

    const genericFailure = new AppError(401, 'INVALID_CREDENTIALS', 'The credentials you entered are not valid.');
    if (!user || !user.passwordHash) {
      throw genericFailure;
    }
    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil:
            user.lockedUntil && user.lockedUntil.getTime() > Date.now()
              ? user.lockedUntil
              : attempts >= 5
                ? new Date(Date.now() + 15 * 60_000)
                : null
        }
      });
      throw genericFailure;
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new AppError(423, 'ACCOUNT_LOCKED', 'This account is temporarily locked. Try again later.');
    }
    if (user.accountStatus !== 'ACTIVE') {
      throw new AppError(403, 'ACCOUNT_UNAVAILABLE', 'This account is not active. Contact an administrator.');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }
    });
    resetRateLimit(`login:${clientIp(req) ?? 'unknown'}:${identifier.toLowerCase()}`);
    const { csrfToken } = await createSessionForUser(req, res, user.id);
    const safe = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: safeUserSelect });
    res.json({ data: { user: presentUser(safe), csrfToken } });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await revokeCurrentSession(req);
    clearAuthCookies(res);
    res.json({ data: { signedOut: true } });
  }),
);

authRouter.post(
  '/otp/request',
  asyncHandler(async (req, res) => {
    const input = body(otpRequestSchema, req);
    if (input.purpose !== 'LOGIN') {
      throw new AppError(422, 'INVALID_PURPOSE', 'Only sign-in codes can be requested here.');
    }
    const destination = input.destination.includes('@')
      ? normalizeEmail(input.destination)
      : normalizePhone(input.destination);
    assertRateLimit(`otp-request:${clientIp(req) ?? 'unknown'}:${destination}`, 5, 10 * 60_000);
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: destination }, { phone: destination }, { employeeId: input.destination }] },
      select: { id: true, email: true, phone: true, accountStatus: true, fullName: true }
    });

    if (!user || user.accountStatus !== 'ACTIVE') {
      res.json({ data: { requested: true, challengeId: randomUUID() } });
      return;
    }

    const code = generateOtp();
    const viaSms = Boolean(user.phone && user.phone === destination);
    const challengeDestination = viaSms ? user.phone ?? user.email : user.email;
    const challenge = await prisma.otpChallenge.create({
      data: {
        userId: user.id,
        purpose: input.purpose,
        destination: challengeDestination,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000)
      }
    });
    const text = `Your CampusTrack code is ${code}. It expires in ${env.OTP_TTL_MINUTES} minutes.`;
    const delivered = viaSms
      ? await deliverSmsMessage(
          { to: challengeDestination, text },
          'CampusTrack OTP',
        )
      : await deliverAuthMessage(
          {
            to: user.email,
            subject: 'CampusTrack security code',
            text
          },
          'CampusTrack OTP',
        );
    res.json({
      data: {
        requested: true,
        challengeId: challenge.id,
        devCode: delivered ? undefined : env.NODE_ENV === 'development' ? code : undefined
      }
    });
  }),
);

authRouter.post(
  '/otp/verify',
  asyncHandler(async (req, res) => {
    const input = body(otpVerifySchema, req);
    const challenge = await prisma.otpChallenge.findUnique({ where: { id: input.challengeId } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now()) {
      throw new AppError(401, 'INVALID_CODE', 'That code is invalid or has expired.');
    }
    const claim = await prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: challenge.maxAttempts }
      },
      data: { attempts: { increment: 1 } }
    });
    if (claim.count !== 1) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Request a new code.');
    }
    if (!tokenMatches(input.code, challenge.codeHash)) {
      throw new AppError(401, 'INVALID_CODE', 'That code is invalid or has expired.');
    }
    const consumed = await prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) {
      throw new AppError(401, 'INVALID_CODE', 'That code is invalid or has expired.');
    }
    if (challenge.purpose !== 'LOGIN' || !challenge.userId) {
      res.json({ data: { verified: true } });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: challenge.userId }, select: safeUserSelect });
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new AppError(403, 'ACCOUNT_UNAVAILABLE', 'This account is not active.');
    }
    const { csrfToken } = await createSessionForUser(req, res, user.id);
    res.json({ data: { user: presentUser(user), csrfToken } });
  }),
);

authRouter.post(
  '/password/forgot',
  asyncHandler(async (req, res) => {
    const { email } = body(passwordResetRequestSchema, req);
    const normalizedEmail = normalizeEmail(email);
    assertRateLimit(`reset:${clientIp(req) ?? 'unknown'}:${normalizedEmail}`, 5, 15 * 60_000);
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: normalizedEmail }, { recoveryEmail: normalizedEmail }] },
      select: { id: true, email: true, recoveryEmail: true, accountStatus: true }
    });
    if (!user || user.accountStatus !== 'ACTIVE') {
      res.json({ data: { requested: true, challengeId: randomUUID() } });
      return;
    }
    const destination = user.recoveryEmail === normalizedEmail ? user.recoveryEmail : user.email;
    const code = generateOtp();
    const challenge = await prisma.otpChallenge.create({
      data: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        destination,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000)
      }
    });
    const delivered = await deliverAuthMessage(
      {
        to: destination,
        subject: 'CampusTrack password reset',
        text: `Your CampusTrack password reset code is ${code}. It expires in ${env.OTP_TTL_MINUTES} minutes.`
      },
      'CampusTrack password reset',
    );
    res.json({
      data: {
        requested: true,
        challengeId: challenge.id,
        devCode: delivered ? undefined : env.NODE_ENV === 'development' ? code : undefined
      }
    });
  }),
);

authRouter.post(
  '/password/reset',
  asyncHandler(async (req, res) => {
    const input = body(passwordResetCompleteSchema, req);
    assertPasswordPolicy(input.password);
    const challenge = await prisma.otpChallenge.findUnique({ where: { id: input.challengeId } });
    if (
      !challenge ||
      challenge.purpose !== 'PASSWORD_RESET' ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppError(401, 'INVALID_CODE', 'That reset code is invalid or has expired.');
    }
    const claim = await prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: challenge.maxAttempts }
      },
      data: { attempts: { increment: 1 } }
    });
    if (claim.count !== 1) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Request a new code.');
    }
    if (!tokenMatches(input.code, challenge.codeHash)) {
      throw new AppError(401, 'INVALID_CODE', 'That reset code is invalid or has expired.');
    }
    if (!challenge.userId) {
      throw new AppError(401, 'INVALID_CODE', 'That reset code is invalid or has expired.');
    }
    const userId = challenge.userId;
    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() }
      });
      if (consumed.count !== 1) {
        throw new AppError(401, 'INVALID_CODE', 'That reset code is invalid or has expired.');
      }
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null }
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      await writeAudit(tx, {
        actorUserId: userId,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'User',
        entityId: userId,
        summary: 'Password reset completed through an email code'
      });
    });
    res.json({ data: { reset: true } });
  }),
);

authRouter.post(
  '/password/recovery-code',
  asyncHandler(async (req, res) => {
    const input = body(recoveryCodeResetSchema, req);
    assertPasswordPolicy(input.password);
    const email = normalizeEmail(input.email);
    assertRateLimit(`recovery-code:${clientIp(req) ?? 'unknown'}:${email}`, 8, 15 * 60_000);
    const invalid = new AppError(
      401,
      'INVALID_RECOVERY_CODE',
      'The recovery code is invalid, used, or does not match this account.',
    );
    const normalizedCode = input.recoveryCode.replace(/[\s-]/g, '').toUpperCase();
    if (!normalizedCode) {
      throw invalid;
    }
    const user = await prisma.user.findFirst({
      where: { OR: [{ email }, { recoveryEmail: email }] },
      select: { id: true, accountStatus: true }
    });
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw invalid;
    }
    const recoveryCode = await prisma.recoveryCode.findFirst({
      where: { userId: user.id, codeHash: hashToken(normalizedCode), usedAt: null },
      select: { id: true }
    });
    if (!recoveryCode) {
      throw invalid;
    }
    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction(async (tx) => {
      const used = await tx.recoveryCode.updateMany({
        where: { id: recoveryCode.id, usedAt: null },
        data: { usedAt: new Date() }
      });
      if (used.count !== 1) {
        throw invalid;
      }
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null }
      });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PASSWORD_RESET_RECOVERY_CODE',
        entityType: 'User',
        entityId: user.id,
        summary: 'Password reset completed with a one-time recovery code'
      });
    });
    resetRateLimit(`recovery-code:${clientIp(req) ?? 'unknown'}:${email}`);
    res.json({ data: { reset: true } });
  }),
);

authRouter.get(
  '/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const sessions = await prisma.session.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true
      }
    });
    res.json({ data: { sessions, currentSessionId: req.sessionId } });
  }),
);

authRouter.delete(
  '/sessions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const session = await prisma.session.findFirst({ where: { id, userId: user.id } });
    if (!session) {
      throw new AppError(404, 'NOT_FOUND', 'Session not found.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.session.update({ where: { id }, data: { revokedAt: new Date() } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'SESSION_REVOKED',
        entityType: 'Session',
        entityId: id,
        summary: 'Signed out a browser session'
      });
    });
    if (req.sessionId === id) {
      clearAuthCookies(res);
    }
    res.json({ data: { revoked: true } });
  }),
);

export async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes: string[] = [];
  for (let index = 0; index < 8; index += 1) {
    const code = randomToken(9).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    codes.push(code);
  }
  await prisma.$transaction(async (tx) => {
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: hashToken(code) }))
    });
    await writeAudit(tx, {
      actorUserId: userId,
      action: 'RECOVERY_CODES_GENERATED',
      entityType: 'User',
      entityId: userId,
      summary: 'One-time recovery codes were generated'
    });
  });
  return codes;
}

authRouter.post(
  '/recovery-codes/regenerate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const codes = await replaceRecoveryCodes(user.id);
    res.json({ data: { codes } });
  }),
);
