import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON
} from '@simplewebauthn/server';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import {
  assertRateLimit,
  createSessionForUser,
  requireAuth,
  verifyPassword
} from '../lib/auth';
import { writeAudit } from '../lib/audit';
import { asyncHandler, body, clientIp, param, requireUser } from '../lib/http';
import { presentUser, safeUserSelect } from '../lib/user-view';
import { AppError } from '../utils/app-error';

export const passkeyRouter = Router();

const challengeStore = new Map<string, { challenge: string; expiresAt: number }>();

function setChallenge(userId: string, challenge: string): void {
  challengeStore.set(userId, { challenge, expiresAt: Date.now() + 5 * 60_000 });
}

function takeChallenge(userId: string): string {
  const entry = challengeStore.get(userId);
  challengeStore.delete(userId);
  if (!entry || entry.expiresAt <= Date.now()) {
    throw new AppError(400, 'CHALLENGE_EXPIRED', 'The passkey challenge has expired. Try again.');
  }
  return entry.challenge;
}

const passwordProofSchema = z.object({ password: z.string().min(1).max(200) });

passkeyRouter.get(
  '/passkeys',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const passkeys = await prisma.passkeyCredential.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        deviceType: true,
        backedUp: true,
        createdAt: true,
        lastUsedAt: true
      }
    });
    res.json({ data: { passkeys, hasPassword: Boolean(user.passwordHash) } });
  }),
);

passkeyRouter.post(
  '/passkeys/options',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(passwordProofSchema, req);
    if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.password))) {
      throw new AppError(401, 'REAUTH_FAILED', 'Your password is not valid.');
    }
    assertRateLimit(`passkey-register:${user.id}`, 20, 60 * 60_000);
    const existing = await prisma.passkeyCredential.findMany({
      where: { userId: user.id },
      select: { credentialId: true, transports: true }
    });
    const options = await generateRegistrationOptions({
      rpName: env.WEBAUTHN_RP_NAME,
      rpID: env.WEBAUTHN_RP_ID,
      userID: new TextEncoder().encode(user.id),
      userName: user.email,
      userDisplayName: user.fullName,
      attestationType: 'none',
      excludeCredentials: existing.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required'
      }
    });
    setChallenge(user.id, options.challenge);
    res.json({ data: { options } });
  }),
);

passkeyRouter.post(
  '/passkeys/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(z.object({ response: z.unknown() }), req);
    const expectedChallenge = takeChallenge(user.id);
    const verification = await verifyRegistrationResponse({
      response: input.response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
      requireUserVerification: true
    });
    if (!verification.verified) {
      throw new AppError(400, 'PASSKEY_INVALID', 'The passkey could not be verified.');
    }
    const credential = verification.registrationInfo.credential;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.passkeyCredential.create({
          data: {
            userId: user.id,
            credentialId: credential.id,
            publicKey: Buffer.from(credential.publicKey),
            counter: credential.counter,
            transports: credential.transports ?? [],
            deviceType: verification.registrationInfo.credentialDeviceType,
            backedUp: verification.registrationInfo.credentialBackedUp
          }
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'PASSKEY_REGISTERED',
          entityType: 'User',
          entityId: user.id,
          summary: 'A new passkey was registered',
          ipAddress: req.ip,
          userAgent: req.header('user-agent')
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'PASSKEY_EXISTS', 'This passkey is already registered.');
      }
      throw error;
    }
    res.status(201).json({ data: { enrolled: true } });
  }),
);

passkeyRouter.delete(
  '/passkeys/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`passkeys:${user.id}`}))`;
      const freshUser = await tx.user.findUnique({
        where: { id: user.id },
        select: { passwordHash: true }
      });
      const passkeyCount = await tx.passkeyCredential.count({ where: { userId: user.id } });
      if (!freshUser || (passkeyCount <= 1 && !freshUser.passwordHash)) {
        throw new AppError(409, 'LAST_AUTH_METHOD', 'Keep at least one way to sign in.');
      }
      const removed = await tx.passkeyCredential.deleteMany({ where: { id, userId: user.id } });
      if (removed.count !== 1) {
        throw new AppError(404, 'NOT_FOUND', 'Passkey not found.');
      }
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PASSKEY_REMOVED',
        entityType: 'User',
        entityId: user.id,
        summary: 'A passkey was removed'
      });
    });
    res.json({ data: { removed: true } });
  }),
);

passkeyRouter.post(
  '/passkeys/signin/options',
  asyncHandler(async (req, res) => {
    const input = body(z.object({ identifier: z.string().trim().min(2).max(254) }), req);
    assertRateLimit(`passkey-signin:${clientIp(req) ?? 'unknown'}`, 20, 15 * 60_000);
    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: input.identifier.toLowerCase() }, { employeeId: input.identifier }]
      },
      include: { passkeys: true }
    });
    if (!user || user.accountStatus !== 'ACTIVE' || user.passkeys.length === 0) {
      throw new AppError(404, 'PASSKEY_UNAVAILABLE', 'No passkey is available for this account.');
    }
    const options = await generateAuthenticationOptions({
      rpID: env.WEBAUTHN_RP_ID,
      allowCredentials: user.passkeys.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports
      })),
      userVerification: 'required'
    });
    setChallenge(user.id, options.challenge);
    res.json({ data: { options, userId: user.id } });
  }),
);

passkeyRouter.post(
  '/passkeys/signin/verify',
  asyncHandler(async (req, res) => {
    const input = body(
      z.object({ userId: z.string().uuid(), response: z.unknown() }),
      req,
    );
    const response = input.response as AuthenticationResponseJSON;
    const [user, credential] = await Promise.all([
      prisma.user.findUnique({ where: { id: input.userId }, select: safeUserSelect }),
      prisma.passkeyCredential.findFirst({
        where: { userId: input.userId, credentialId: response.id }
      })
    ]);
    if (!user || !credential || user.accountStatus !== 'ACTIVE') {
      throw new AppError(401, 'PASSKEY_INVALID', 'This passkey is not recognized.');
    }
    const expectedChallenge = takeChallenge(user.id);
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports
      },
      requireUserVerification: true
    });
    if (!verification.verified) {
      throw new AppError(401, 'PASSKEY_INVALID', 'This passkey could not be verified.');
    }
    await prisma.passkeyCredential.update({
      where: { id: credential.id },
      data: {
        counter: verification.authenticationInfo.newCounter,
        lastUsedAt: new Date(),
        deviceType: verification.authenticationInfo.credentialDeviceType,
        backedUp: verification.authenticationInfo.credentialBackedUp
      }
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null }
    });
    const { csrfToken } = await createSessionForUser(req, res, user.id);
    res.json({ data: { user: presentUser(user), csrfToken } });
  }),
);
