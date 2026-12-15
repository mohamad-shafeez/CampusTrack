import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  adminInvitationSchema,
  adminSetupSchema,
  invitationRedemptionSchema,
  registrationRequestSchema,
  registrationReviewSchema
} from '@campustrack/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import {
  assertPasswordPolicy,
  assertRateLimit,
  createSessionForUser,
  hashPassword,
  hashToken,
  normalizeEmail,
  normalizePhone,
  randomToken,
  requireAuth,
  requireRole
} from '../lib/auth';
import { notifyRoles, writeAudit } from '../lib/audit';
import { asyncHandler, body, clientIp, param, requireAdmin } from '../lib/http';
import { deliverAuthMessage, invitationLink } from '../lib/mail';
import { presentUser, safeUserSelect } from '../lib/user-view';
import { AppError } from '../utils/app-error';
import { replaceRecoveryCodes } from './auth';

export const onboardingRouter = Router();

const setupCodeSchema = z.object({ setupCode: z.string().trim().min(8).max(200) });
const invitationTokenSchema = z.object({ token: z.string().trim().min(16).max(200) });

function setupCodeMatches(input: string): boolean {
  if (!env.INITIAL_ADMIN_SETUP_CODE) {
    return false;
  }
  const inputBuffer = Buffer.from(input);
  const expectedBuffer = Buffer.from(env.INITIAL_ADMIN_SETUP_CODE);
  return (
    inputBuffer.length === expectedBuffer.length &&
    timingSafeEqual(inputBuffer, expectedBuffer)
  );
}

async function activeAdminCount(): Promise<number> {
  return prisma.user.count({ where: { role: 'ADMIN', accountStatus: 'ACTIVE' } });
}

onboardingRouter.get(
  '/setup/status',
  asyncHandler(async (_req, res) => {
    const admins = await activeAdminCount();
    res.json({ data: { requiresSetup: admins === 0 } });
  }),
);

onboardingRouter.post(
  '/setup/validate',
  asyncHandler(async (req, res) => {
    const input = body(setupCodeSchema, req);
    assertRateLimit(`setup-validate:${clientIp(req) ?? 'unknown'}`, 10, 15 * 60_000);
    const admins = await activeAdminCount();
    res.json({ data: { valid: admins === 0 && setupCodeMatches(input.setupCode) } });
  }),
);

onboardingRouter.post(
  '/setup/admin',
  asyncHandler(async (req, res) => {
    const input = body(adminSetupSchema, req);
    assertRateLimit(`setup-admin:${clientIp(req) ?? 'unknown'}`, 5, 15 * 60_000);
    assertPasswordPolicy(input.password);
    if (!setupCodeMatches(input.setupCode)) {
      throw new AppError(403, 'INVALID_SETUP_CODE', 'The setup code is not valid.');
    }
    const passwordHash = await hashPassword(input.password);
    const setupCodeHash = hashToken(input.setupCode);

    const created = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261213)`;
        const admins = await tx.user.count({ where: { role: 'ADMIN', accountStatus: 'ACTIVE' } });
        if (admins > 0) {
          throw new AppError(409, 'SETUP_COMPLETE', 'The initial administrator has already been created.');
        }
        const user = await tx.user.create({
          data: {
            fullName: input.fullName,
            email: normalizeEmail(input.email),
            phone: normalizePhone(input.phone),
            role: 'ADMIN',
            accountStatus: 'ACTIVE',
            passwordHash,
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            recoveryEmail: input.recoveryEmail ? normalizeEmail(input.recoveryEmail) : null,
            recoveryPhone: input.recoveryPhone ? normalizePhone(input.recoveryPhone) : null,
            recoveryVerifiedAt:
              input.recoveryEmail || input.recoveryPhone ? new Date() : null
          },
          select: safeUserSelect
        });
        await tx.adminSetupCode.create({
          data: {
            codeHash: setupCodeHash,
            label: 'Initial administrator',
            expiresAt: new Date(Date.now() + 10 * 60_000),
            consumedAt: new Date(),
            consumedByUserId: user.id
          }
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'SETUP_ADMIN_CREATED',
          entityType: 'User',
          entityId: user.id,
          summary: 'Initial administrator account activated',
          ipAddress: req.ip,
          userAgent: req.header('user-agent')
        });
        return user;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const recoveryCodes = await replaceRecoveryCodes(created.id);
    const { csrfToken } = await createSessionForUser(req, res, created.id);
    res.status(201).json({ data: { user: presentUser(created), recoveryCodes, csrfToken } });
  }),
);

onboardingRouter.post(
  '/registrations',
  asyncHandler(async (req, res) => {
    const input = body(registrationRequestSchema, req);
    assertRateLimit(`registration:${clientIp(req) ?? 'unknown'}`, 10, 15 * 60_000);
    const department = await prisma.department.findFirst({
      where: { id: input.departmentId, isActive: true }
    });
    if (!department) {
      throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active department.');
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizeEmail(input.email) },
          { employeeId: input.employeeId },
          { phone: normalizePhone(input.phone) }
        ]
      }
    });
    const existingRequest = await prisma.registrationRequest.findFirst({
      where: {
        status: { in: ['PENDING', 'APPROVED', 'INVITATION_SENT'] },
        OR: [
          { email: normalizeEmail(input.email) },
          { employeeId: input.employeeId },
          { phone: normalizePhone(input.phone) }
        ]
      }
    });
    if (existingUser || existingRequest) {
      throw new AppError(409, 'DUPLICATE_REGISTRATION', 'A request already exists for these details.');
    }

    const requestRecord = await prisma
      .$transaction(async (tx) => {
        const request = await tx.registrationRequest.create({
          data: {
            fullName: input.fullName,
            employeeId: input.employeeId,
            requestedRole: input.requestedRole,
            departmentId: input.departmentId,
            email: normalizeEmail(input.email),
            phone: normalizePhone(input.phone)
          }
        });
        await notifyRoles(tx, ['ADMIN'], {
          type: 'APPROVAL',
          title: 'New account request',
          body: `${request.fullName} requested ${request.requestedRole === 'DEPARTMENT_HEAD' ? 'Department Head' : 'Staff'} access for ${department.name}.`,
          linkUrl: '/approvals',
          dedupeKey: `registration:${request.id}`
        });
        await writeAudit(tx, {
          action: 'REGISTRATION_REQUESTED',
          entityType: 'RegistrationRequest',
          entityId: request.id,
          summary: `Registration requested by ${request.fullName}`,
          ipAddress: req.ip,
          userAgent: req.header('user-agent')
        });
        return request;
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError(409, 'DUPLICATE_REGISTRATION', 'A request already exists for these details.');
        }
        throw error;
      });

    res.status(201).json({ data: { requestId: requestRecord.id, status: requestRecord.status } });
  }),
);

onboardingRouter.get(
  '/admin/registrations',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const requests = await prisma.registrationRequest.findMany({
      where: status ? { status: status as never } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200
    });
    const departments = await prisma.department.findMany({ select: { id: true, name: true, code: true } });
    res.json({ data: { requests, departments } });
  }),
);

onboardingRouter.post(
  '/admin/registrations/:id/approve',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(registrationReviewSchema, req);
    const department = await prisma.department.findFirst({ where: { id: input.departmentId, isActive: true } });
    if (!department) {
      throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active department.');
    }

    const token = randomToken(32);
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 60 * 60_000);

    let invitationEmail = '';
    try {
      const result = await prisma.$transaction(
        async (tx) => {
          const request = await tx.registrationRequest.findUnique({ where: { id } });
          if (!request) {
            throw new AppError(404, 'NOT_FOUND', 'Registration request not found.');
          }
          if (!['PENDING', 'APPROVED'].includes(request.status)) {
            throw new AppError(409, 'INVALID_STATUS', 'This request has already been processed.');
          }
          const claimed = await tx.registrationRequest.updateMany({
            where: { id, status: { in: ['PENDING', 'APPROVED'] } },
            data: { status: 'APPROVED' }
          });
          if (claimed.count !== 1) {
            throw new AppError(409, 'INVALID_STATUS', 'This request has already been processed.');
          }
          const existingUser = await tx.user.findFirst({
            where: {
              OR: [{ email: request.email }, { employeeId: request.employeeId }]
            }
          });
          if (existingUser) {
            throw new AppError(409, 'ACCOUNT_EXISTS', 'An account already exists for this employee.');
          }
          await tx.employeeRecord.upsert({
            where: { employeeId: request.employeeId },
            update: {
              fullName: request.fullName,
              departmentId: input.departmentId,
              email: request.email,
              phone: request.phone,
              isActive: true,
              approvedByUserId: admin.id,
              approvedAt: new Date()
            },
            create: {
              employeeId: request.employeeId,
              fullName: request.fullName,
              departmentId: input.departmentId,
              email: request.email,
              phone: request.phone,
              approvedByUserId: admin.id,
              approvedAt: new Date()
            }
          });
          const user = await tx.user.create({
            data: {
              fullName: request.fullName,
              email: request.email,
              phone: request.phone,
              employeeId: request.employeeId,
              role: input.assignedRole,
              departmentId: input.departmentId,
              accountStatus: 'PENDING_ACTIVATION'
            }
          });
          await tx.registrationInvitation.create({
            data: {
              requestId: request.id,
              userId: user.id,
              invitedEmail: user.email,
              assignedRole: input.assignedRole,
              departmentId: input.departmentId,
              tokenHash,
              invitedByUserId: admin.id,
              expiresAt
            }
          });
          await tx.registrationRequest.update({
            where: { id: request.id },
            data: {
              status: 'INVITATION_SENT',
              reviewedByUserId: admin.id,
              reviewedAt: new Date()
            }
          });
          await writeAudit(tx, {
            actorUserId: admin.id,
            action: 'REGISTRATION_APPROVED',
            entityType: 'RegistrationRequest',
            entityId: request.id,
            summary: `${request.fullName} approved as ${input.assignedRole}`,
            metadata: { departmentId: input.departmentId, note: input.note ?? null }
          });
          return { user, email: user.email, name: user.fullName };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      invitationEmail = result.email;
      const link = invitationLink(token);
      const delivered = await deliverAuthMessage(
        {
          to: result.email,
          subject: 'Activate your CampusTrack account',
          text: `Hello ${result.name},\n\nYour CampusTrack account has been approved. Activate it here: ${link}\n\nThis invitation expires in ${env.INVITATION_TTL_HOURS} hours.`
        },
        'CampusTrack invitation',
      );
      res.json({
        data: {
          approved: true,
          emailDelivered: delivered,
          devLink: env.NODE_ENV === 'development' ? link : undefined,
          invitationEmail
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'DUPLICATE', 'An account or invitation already exists for this employee.');
      }
      throw error;
    }
  }),
);

onboardingRouter.post(
  '/admin/registrations/:id/reject',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(z.object({ reason: z.string().trim().min(3).max(500) }), req);
    const request = await prisma.registrationRequest.findUnique({ where: { id } });
    if (!request) {
      throw new AppError(404, 'NOT_FOUND', 'Registration request not found.');
    }
    if (!['PENDING', 'APPROVED'].includes(request.status)) {
      throw new AppError(409, 'INVALID_STATUS', 'This request has already been processed.');
    }
    await prisma.$transaction(async (tx) => {
      const changed = await tx.registrationRequest.updateMany({
        where: { id, status: { in: ['PENDING', 'APPROVED'] } },
        data: {
          status: 'REJECTED',
          rejectionReason: input.reason,
          reviewedByUserId: admin.id,
          reviewedAt: new Date()
        }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This request has already been processed.');
      }
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'REGISTRATION_REJECTED',
        entityType: 'RegistrationRequest',
        entityId: id,
        summary: `Registration for ${request.fullName} rejected`,
        metadata: { reason: input.reason }
      });
    });
    res.json({ data: { rejected: true } });
  }),
);

onboardingRouter.post(
  '/admin/invitations',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const input = body(adminInvitationSchema, req);
    const email = normalizeEmail(input.email);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'ACCOUNT_EXISTS', 'An account already exists for this email.');
    }
    const token = randomToken(32);
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 60 * 60_000);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: input.fullName,
          email,
          role: 'ADMIN',
          accountStatus: 'PENDING_ACTIVATION'
        }
      });
      await tx.registrationInvitation.create({
        data: {
          userId: created.id,
          invitedEmail: email,
          assignedRole: 'ADMIN',
          tokenHash,
          invitedByUserId: admin.id,
          expiresAt
        }
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'ADMIN_INVITED',
        entityType: 'User',
        entityId: created.id,
        summary: `Administrator invitation sent to ${email}`
      });
      return created;
    });
    const link = invitationLink(token);
    const delivered = await deliverAuthMessage(
      {
        to: email,
        subject: 'CampusTrack administrator invitation',
        text: `Hello ${input.fullName},\n\nYou have been invited as a CampusTrack administrator. Activate your account here: ${link}\n\nThis invitation expires in ${env.INVITATION_TTL_HOURS} hours.`
      },
      'CampusTrack admin invitation',
    );
    res.status(201).json({
      data: {
        userId: user.id,
        emailDelivered: delivered,
        devLink: env.NODE_ENV === 'development' ? link : undefined
      }
    });
  }),
);

onboardingRouter.post(
  '/admin/invitations/:userId/resend',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const userId = param(req, 'userId');
    assertRateLimit(`invite-resend:${admin.id}:${userId}`, 5, 60 * 60_000);
    const token = randomToken(32);
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 60 * 60_000);
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invite:${userId}`}))`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.');
      }
      if (user.accountStatus !== 'PENDING_ACTIVATION') {
        throw new AppError(409, 'INVALID_STATUS', 'Only pending accounts can receive a new invitation.');
      }
      const previous = await tx.registrationInvitation.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { requestId: true }
      });
      await tx.registrationInvitation.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: new Date() }
      });
      await tx.registrationInvitation.create({
        data: {
          requestId: previous?.requestId ?? null,
          userId: user.id,
          invitedEmail: user.email,
          assignedRole: user.role,
          departmentId: user.departmentId,
          tokenHash,
          invitedByUserId: admin.id,
          expiresAt
        }
      });
      if (previous?.requestId) {
        await tx.registrationRequest.updateMany({
          where: { id: previous.requestId, status: { in: ['APPROVED', 'INVITATION_SENT'] } },
          data: { status: 'INVITATION_SENT', reviewedByUserId: admin.id, reviewedAt: new Date() }
        });
      }
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'INVITATION_RESENT',
        entityType: 'User',
        entityId: user.id,
        summary: `Activation invitation reissued for ${user.email}`
      });
      return { email: user.email, name: user.fullName };
    });
    const link = invitationLink(token);
    const delivered = await deliverAuthMessage(
      {
        to: result.email,
        subject: 'Your CampusTrack activation invitation',
        text: `Hello ${result.name},\n\nYour CampusTrack activation invitation has been reissued. Activate your account here: ${link}\n\nThis invitation expires in ${env.INVITATION_TTL_HOURS} hours.`
      },
      'CampusTrack invitation',
    );
    res.json({
      data: {
        resent: true,
        emailDelivered: delivered,
        devLink: env.NODE_ENV === 'development' ? link : undefined
      }
    });
  }),
);

onboardingRouter.post(
  '/invitations/validate',
  asyncHandler(async (req, res) => {
    const { token } = body(invitationTokenSchema, req);
    const invitation = await prisma.registrationInvitation.findUnique({
      where: { tokenHash: hashToken(token) }
    });
    if (!invitation || invitation.consumedAt || invitation.expiresAt.getTime() <= Date.now()) {
      throw new AppError(404, 'INVITATION_INVALID', 'This invitation is invalid or has expired.');
    }
    const user = await prisma.user.findUnique({
      where: { id: invitation.userId },
      select: { fullName: true, email: true, employeeId: true, role: true, departmentId: true, accountStatus: true }
    });
    if (!user || user.accountStatus !== 'PENDING_ACTIVATION') {
      throw new AppError(409, 'INVITATION_USED', 'This invitation has already been used.');
    }
    const department = user.departmentId
      ? await prisma.department.findUnique({ where: { id: user.departmentId }, select: { name: true, code: true } })
      : null;
    res.json({
      data: {
        fullName: user.fullName,
        email: user.email,
        employeeId: user.employeeId,
        role: user.role,
        departmentName: department?.name ?? null,
        departmentCode: department?.code ?? null
      }
    });
  }),
);

onboardingRouter.post(
  '/invitations/redeem',
  asyncHandler(async (req, res) => {
    const input = body(invitationRedemptionSchema, req);
    assertPasswordPolicy(input.password);
    const tokenHash = hashToken(input.token);
    const passwordHash = await hashPassword(input.password);

    const redeemed = await prisma.$transaction(
      async (tx) => {
        const invitation = await tx.registrationInvitation.findUnique({ where: { tokenHash } });
        if (!invitation || invitation.consumedAt || invitation.expiresAt.getTime() <= Date.now()) {
          throw new AppError(404, 'INVITATION_INVALID', 'This invitation is invalid or has expired.');
        }
        const claimed = await tx.registrationInvitation.updateMany({
          where: { id: invitation.id, consumedAt: null, expiresAt: { gt: new Date() } },
          data: { consumedAt: new Date() }
        });
        if (claimed.count !== 1) {
          throw new AppError(404, 'INVITATION_INVALID', 'This invitation is invalid or has expired.');
        }
        const user = await tx.user.findUnique({ where: { id: invitation.userId } });
        if (!user || user.accountStatus !== 'PENDING_ACTIVATION') {
          throw new AppError(409, 'INVITATION_USED', 'This invitation has already been used.');
        }
        if (user.role !== 'ADMIN' && user.employeeId && user.employeeId !== input.employeeId) {
          throw new AppError(422, 'EMPLOYEE_MISMATCH', 'The employee ID does not match the approved request.');
        }
        const duplicateEmployee = await tx.user.findFirst({
          where: { employeeId: input.employeeId, NOT: { id: user.id } }
        });
        if (duplicateEmployee) {
          throw new AppError(409, 'EMPLOYEE_EXISTS', 'That employee ID is already in use.');
        }
        const updated = await tx.user.update({
          where: { id: user.id },
          data: {
            employeeId: user.employeeId ?? input.employeeId,
            passwordHash,
            accountStatus: 'ACTIVE',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: user.phone ? new Date() : null
          },
          select: safeUserSelect
        });
        if (invitation.requestId) {
          await tx.registrationRequest.update({
            where: { id: invitation.requestId },
            data: { status: 'COMPLETED' }
          });
        }
        await writeAudit(tx, {
          actorUserId: updated.id,
          action: 'INVITATION_REDEEMED',
          entityType: 'User',
          entityId: updated.id,
          summary: `${updated.fullName} activated their account`
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const { csrfToken } = await createSessionForUser(req, res, redeemed.id);
    res.json({ data: { user: presentUser(redeemed), csrfToken } });
  }),
);
