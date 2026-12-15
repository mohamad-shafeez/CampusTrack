import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { passwordSchema, phoneSchema } from '@campustrack/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import {
  assertPasswordPolicy,
  assertRateLimit,
  generateOtp,
  hashPassword,
  hashToken,
  normalizeEmail,
  requireAuth,
  requireRole,
  tokenMatches,
  verifyPassword
} from '../lib/auth';
import { notify, writeAudit } from '../lib/audit';
import { asyncHandler, body, param, requireAdmin, requireUser } from '../lib/http';
import { deliverAuthMessage } from '../lib/mail';
import { deliverSmsMessage } from '../lib/sms';
import { directoryUserSelect, presentUser, safeUserSelect } from '../lib/user-view';
import { AppError } from '../utils/app-error';

export const userRouter = Router();

function removesActiveAdmin(
  target: { role: string; accountStatus: string },
  input: { role?: string; accountStatus?: string },
): boolean {
  if (target.role !== 'ADMIN' || target.accountStatus !== 'ACTIVE') {
    return false;
  }
  return Boolean(
    (input.role && input.role !== 'ADMIN') ||
      (input.accountStatus && input.accountStatus !== 'ACTIVE'),
  );
}

async function assertNotLastAdmin(tx: Prisma.TransactionClient, targetId: string): Promise<void> {
  // Serialize concurrent demotions so two requests cannot remove the final two Admins.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261213)`;
  const remaining = await tx.user.count({
    where: {
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      id: { not: targetId }
    }
  });
  if (remaining === 0) {
    throw new AppError(409, 'LAST_ADMIN', 'At least one active administrator must remain.');
  }
}

userRouter.get(
  '/users/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const fresh = await prisma.user.findUnique({ where: { id: user.id }, select: safeUserSelect });
    if (!fresh) {
      throw new AppError(404, 'NOT_FOUND', 'Profile not found.');
    }
    res.json({ data: { user: presentUser(fresh) } });
  }),
);

userRouter.get(
  '/users/directory',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const requested = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
    const departmentId =
      user.role === 'ADMIN' ? requested : user.departmentId ?? '__none__';
    const users = await prisma.user.findMany({
      where: {
        accountStatus: 'ACTIVE',
        ...(departmentId ? { departmentId } : {})
      },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, email: true, employeeId: true, role: true, departmentId: true }
    });
    res.json({ data: { users } });
  }),
);

userRouter.get(
  '/users/eligible',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const requested = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
    const departmentId =
      user.role === 'ADMIN' ? requested : user.departmentId ?? '__none__';
    const users = await prisma.user.findMany({
      where: {
        accountStatus: 'ACTIVE',
        ...(departmentId ? { departmentId } : {})
      },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, email: true, employeeId: true, role: true, departmentId: true }
    });
    res.json({ data: { users } });
  }),
);

userRouter.get(
  '/users',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const where: Prisma.UserWhereInput = {};
    if (user.role === 'DEPARTMENT_HEAD') {
      where.departmentId = user.departmentId ?? '__none__';
    } else if (user.role === 'STAFF') {
      where.id = user.id;
    }
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { employeeId: { contains: search, mode: 'insensitive' } }
      ];
    }
    if (status) {
      where.accountStatus = status as never;
    }
    const users = await prisma.user.findMany({
      where,
      orderBy: { fullName: 'asc' },
      take: 300,
      select: directoryUserSelect
    });
    res.json({ data: { users: users.map(presentUser) } });
  }),
);

userRouter.get(
  '/users/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    if (user.role === 'STAFF' && user.id !== id) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot view another user.');
    }
    const target =
      user.role === 'ADMIN' || user.id === id
        ? await prisma.user.findUnique({ where: { id }, select: safeUserSelect })
        : await prisma.user.findUnique({ where: { id }, select: directoryUserSelect });
    if (!target) {
      throw new AppError(404, 'NOT_FOUND', 'User not found.');
    }
    if (
      user.role === 'DEPARTMENT_HEAD' &&
      target.departmentId !== user.departmentId &&
      target.id !== user.id
    ) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot view a user outside your department.');
    }
    res.json({ data: { user: presentUser(target) } });
  }),
);

const adminUserUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(['ADMIN', 'DEPARTMENT_HEAD', 'STAFF']).optional(),
  departmentId: z.string().uuid().nullable().optional(),
  accountStatus: z.enum(['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED']).optional()
});

userRouter.patch(
  '/users/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(adminUserUpdateSchema, req);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new AppError(404, 'NOT_FOUND', 'User not found.');
    }
    const nextRole = input.role ?? target.role;
    const nextDepartmentId = input.departmentId === undefined ? target.departmentId : input.departmentId;
    if (nextRole === 'ADMIN' && input.departmentId) {
      throw new AppError(422, 'ADMIN_SCOPE', 'Administrators are not assigned to a department.');
    }
    if (nextRole !== 'ADMIN' && !nextDepartmentId) {
      throw new AppError(422, 'DEPARTMENT_REQUIRED', 'Department Heads and Staff need a department.');
    }
    if (input.departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: input.departmentId, isActive: true },
        select: { id: true }
      });
      if (!department) {
        throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active department.');
      }
    }
    if (input.accountStatus === 'ACTIVE' && !target.passwordHash) {
      throw new AppError(409, 'INVITATION_PENDING', 'Send and redeem an invitation before activation.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({
        where: { id },
        select: { role: true, accountStatus: true }
      });
      if (!current) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.');
      }
      if (removesActiveAdmin(current, input)) {
        await assertNotLastAdmin(tx, id);
      }
      const user = await tx.user.update({
        where: { id },
        data: {
          fullName: input.fullName,
          role: input.role,
          departmentId:
            input.departmentId !== undefined
              ? nextRole === 'ADMIN'
                ? null
                : input.departmentId
              : input.role === 'ADMIN'
                ? null
                : undefined,
          accountStatus: input.accountStatus,
          suspendedAt: input.accountStatus === 'SUSPENDED' ? new Date() : input.accountStatus === 'ACTIVE' ? null : undefined,
          suspensionReason: input.accountStatus === 'ACTIVE' ? null : undefined
        },
        select: safeUserSelect
      });
      if (input.accountStatus && input.accountStatus !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'USER_UPDATED',
        entityType: 'User',
        entityId: id,
        summary: `${user.fullName} updated by administrator`,
        metadata: {
          role: input.role ?? target.role,
          accountStatus: input.accountStatus ?? target.accountStatus
        }
      });
      await notify(tx, {
        userId: id,
        type: 'ACCOUNT',
        title: 'Account updated',
        body: 'Your CampusTrack account details were updated.',
        linkUrl: '/profile'
      });
      return user;
    });
    res.json({ data: { user: presentUser(updated) } });
  }),
);

userRouter.post(
  '/users/:id/suspend',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(z.object({ reason: z.string().trim().min(3).max(500) }), req);
    const updated = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { role: true, accountStatus: true }
      });
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.');
      }
      if (removesActiveAdmin(target, { accountStatus: 'SUSPENDED' })) {
        await assertNotLastAdmin(tx, id);
      }
      const user = await tx.user.update({
        where: { id },
        data: { accountStatus: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: input.reason },
        select: safeUserSelect
      });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'USER_SUSPENDED',
        entityType: 'User',
        entityId: id,
        summary: `${user.fullName} suspended`,
        metadata: { reason: input.reason }
      });
      return user;
    });
    res.json({ data: { user: presentUser(updated) } });
  }),
);

userRouter.post(
  '/users/:id/activate',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new AppError(404, 'NOT_FOUND', 'User not found.');
    }
    if (!target.passwordHash) {
      throw new AppError(409, 'INVITATION_PENDING', 'Send and redeem an invitation before activation.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { accountStatus: 'ACTIVE', suspendedAt: null, suspensionReason: null },
        select: safeUserSelect
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'USER_ACTIVATED',
        entityType: 'User',
        entityId: id,
        summary: `${user.fullName} activated`
      });
      await notify(tx, {
        userId: id,
        type: 'ACCOUNT',
        title: 'Account activated',
        body: 'Your CampusTrack account is active.',
        linkUrl: '/'
      });
      return user;
    });
    res.json({ data: { user: presentUser(updated) } });
  }),
);

userRouter.patch(
  '/users/me/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(
      z.object({
        fullName: z.string().trim().min(2).max(120),
        phone: phoneSchema
      }),
      req,
    );
    const updated = await prisma
      .$transaction(async (tx) => {
        const userRecord = await tx.user.update({
          where: { id: user.id },
          data: { fullName: input.fullName, phone: input.phone },
          select: safeUserSelect
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'PROFILE_UPDATED',
          entityType: 'User',
          entityId: user.id,
          summary: 'Profile contact details updated'
        });
        return userRecord;
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError(409, 'PHONE_IN_USE', 'That phone number is already used by another account.');
        }
        throw error;
      });
    res.json({ data: { user: presentUser(updated) } });
  }),
);

userRouter.post(
  '/users/me/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(
      z.object({
        currentPassword: z.string().min(1).max(200),
        newPassword: passwordSchema
      }),
      req,
    );
    assertPasswordPolicy(input.newPassword);
    if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppError(401, 'INVALID_PASSWORD', 'Your current password is not valid.');
    }
    const passwordHash = await hashPassword(input.newPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null, NOT: { id: req.sessionId } },
        data: { revokedAt: new Date() }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PASSWORD_CHANGED',
        entityType: 'User',
        entityId: user.id,
        summary: 'Password changed'
      });
    });
    res.json({ data: { changed: true } });
  }),
);

userRouter.post(
  '/users/me/recovery/request',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(
      z.object({
        password: z.string().min(1).max(200),
        recoveryEmail: z.string().trim().email().max(254).optional(),
        recoveryPhone: phoneSchema.optional()
      }),
      req,
    );
    if (!input.recoveryEmail && !input.recoveryPhone) {
      throw new AppError(422, 'CONTACT_REQUIRED', 'Provide a recovery email or phone number.');
    }
    if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.password))) {
      throw new AppError(401, 'INVALID_PASSWORD', 'Your password is not valid.');
    }
    assertRateLimit(`recovery:${user.id}`, 5, 15 * 60_000);
    const destination = input.recoveryEmail
      ? normalizeEmail(input.recoveryEmail)
      : input.recoveryPhone ?? '';
    const code = generateOtp();
    const challenge = await prisma.otpChallenge.create({
      data: {
        userId: user.id,
        purpose: 'RECOVERY_CONTACT_VERIFY',
        destination,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000)
      }
    });
    const message = `Your CampusTrack recovery verification code is ${code}. It expires in ${env.OTP_TTL_MINUTES} minutes.`;
    const delivered = input.recoveryEmail
      ? await deliverAuthMessage(
          {
            to: normalizeEmail(input.recoveryEmail),
            subject: 'Verify your CampusTrack recovery contact',
            text: message
          },
          'CampusTrack recovery contact',
        )
      : await deliverSmsMessage(
          { to: destination, text: message },
          'CampusTrack recovery contact',
        );
    res.json({
      data: {
        challengeId: challenge.id,
        devCode: delivered ? undefined : env.NODE_ENV === 'development' ? code : undefined
      }
    });
  }),
);

userRouter.post(
  '/users/me/recovery/confirm',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(
      z.object({
        challengeId: z.string().uuid(),
        code: z.string().trim().regex(/^\d{6}$/),
        recoveryEmail: z.string().trim().email().max(254).optional(),
        recoveryPhone: phoneSchema.optional()
      }),
      req,
    );
    const challenge = await prisma.otpChallenge.findUnique({ where: { id: input.challengeId } });
    if (
      !challenge ||
      challenge.userId !== user.id ||
      challenge.purpose !== 'RECOVERY_CONTACT_VERIFY' ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppError(401, 'INVALID_CODE', 'That verification code is invalid or has expired.');
    }
    const claim = await prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        userId: user.id,
        purpose: 'RECOVERY_CONTACT_VERIFY',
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
      throw new AppError(401, 'INVALID_CODE', 'That verification code is invalid or has expired.');
    }

    const isEmailDestination = challenge.destination.includes('@');
    const suppliedDestination = isEmailDestination
      ? input.recoveryEmail
        ? normalizeEmail(input.recoveryEmail)
        : ''
      : input.recoveryPhone
        ? input.recoveryPhone
        : '';
    if (suppliedDestination !== challenge.destination) {
      throw new AppError(
        422,
        'CONTACT_MISMATCH',
        'Confirm the same recovery contact that received the verification code.',
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const consumed = await tx.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() }
      });
      if (consumed.count !== 1) {
        throw new AppError(401, 'INVALID_CODE', 'That verification code is invalid or has expired.');
      }
      const result = await tx.user.update({
        where: { id: user.id },
        data: {
          ...(isEmailDestination
            ? { recoveryEmail: challenge.destination }
            : { recoveryPhone: challenge.destination }),
          recoveryVerifiedAt: new Date()
        },
        select: safeUserSelect
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'RECOVERY_CONTACT_VERIFIED',
        entityType: 'User',
        entityId: user.id,
        summary: 'Recovery contact verified',
        metadata: { contactType: isEmailDestination ? 'email' : 'phone' }
      });
      return result;
    });
    res.json({ data: { user: presentUser(updated) } });
  }),
);
