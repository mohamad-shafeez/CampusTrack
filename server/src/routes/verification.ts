import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { writeAudit } from '../lib/audit';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, param, requireUser } from '../lib/http';
import { AppError } from '../utils/app-error';

export const verificationRouter = Router();

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const sessionCreateSchema = z.object({
  name: z.string().trim().min(2).max(140),
  scope: z.enum(['COLLEGE', 'DEPARTMENT']),
  departmentId: z.string().uuid().optional(),
  sessionDate: isoDateString,
  notes: z.string().trim().max(1000).optional()
});

async function loadSession(id: string) {
  const session = await prisma.verificationSession.findUnique({
    where: { id },
    include: {
      expected: true,
      scans: { orderBy: { scannedAt: 'desc' } }
    }
  });
  if (!session) {
    throw new AppError(404, 'NOT_FOUND', 'Verification session not found.');
  }
  return session;
}

function canViewSession(
  user: { role: string; departmentId: string | null },
  session: { scope: string; departmentId: string | null },
) {
  if (user.role === 'ADMIN') {
    return true;
  }
  if (!user.departmentId) {
    return false;
  }
  return session.scope === 'DEPARTMENT' && session.departmentId === user.departmentId;
}

verificationRouter.get(
  '/verification/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const sessions = await prisma.verificationSession.findMany({
      where:
        user.role === 'ADMIN'
          ? undefined
          : {
              scope: 'DEPARTMENT',
              departmentId: user.departmentId ?? '__none__'
            },
      orderBy: { sessionDate: 'desc' },
      take: 100
    });
    res.json({ data: { sessions } });
  }),
);

verificationRouter.post(
  '/verification/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (user.role === 'STAFF') {
      throw new AppError(403, 'FORBIDDEN', 'Only administrators and department heads can start a verification.');
    }
    const input = body(sessionCreateSchema, req);
    if (input.scope === 'COLLEGE' && user.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only administrators can verify the whole college.');
    }
    const departmentId =
      input.scope === 'COLLEGE' ? null : user.role === 'ADMIN' ? input.departmentId ?? null : user.departmentId;
    if (input.scope === 'DEPARTMENT' && !departmentId) {
      throw new AppError(422, 'DEPARTMENT_REQUIRED', 'Choose a department for this verification.');
    }
    if (departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: departmentId, isActive: true },
        select: { id: true }
      });
      if (!department) {
        throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active department.');
      }
    }
    const assetWhere: Prisma.AssetWhereInput = {
      status: { notIn: ['DISPOSED', 'UNDER_REPAIR'] },
      ...(departmentId ? { departmentId } : {})
    };
    const assets = await prisma.asset.findMany({ where: assetWhere, select: { id: true } });
    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.verificationSession.create({
        data: {
          name: input.name,
          scope: input.scope,
          departmentId,
          sessionDate: new Date(`${input.sessionDate}T00:00:00.000Z`),
          createdByUserId: user.id,
          expectedCount: assets.length,
          notes: input.notes
        }
      });
      if (assets.length > 0) {
        await tx.verificationExpectedAsset.createMany({
          data: assets.map((asset) => ({ sessionId: created.id, assetId: asset.id }))
        });
      }
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'VERIFICATION_CREATED',
        entityType: 'VerificationSession',
        entityId: created.id,
        summary: `Verification session "${created.name}" created with ${assets.length} expected assets`,
        metadata: { scope: input.scope, departmentId }
      });
      return created;
    });
    res.status(201).json({ data: { session } });
  }),
);

verificationRouter.post(
  '/verification/sessions/:id/start',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const session = await loadSession(id);
    if (!canViewSession(user, session)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access this verification.');
    }
    if (user.role === 'STAFF') {
      throw new AppError(403, 'FORBIDDEN', 'Only administrators and department heads can start this session.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT status FROM verification_sessions WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (!locked[0]) {
        throw new AppError(404, 'NOT_FOUND', 'Verification session not found.');
      }
      if (locked[0].status !== 'DRAFT') {
        throw new AppError(409, 'INVALID_STATUS', 'Only draft sessions can be started.');
      }
      return tx.verificationSession.update({
        where: { id },
        data: { status: 'IN_PROGRESS', startedAt: new Date() }
      });
    });
    res.json({ data: { session: updated } });
  }),
);

verificationRouter.get(
  '/verification/sessions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const session = await loadSession(id);
    if (!canViewSession(user, session)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access this verification.');
    }
    const assetIds = session.expected.map((expected) => expected.assetId);
    const assets = await prisma.asset.findMany({
      where: { id: { in: assetIds } },
      select: {
        id: true,
        assetCode: true,
        name: true,
        status: true,
        room: true,
        department: { select: { name: true, code: true } }
      }
    });
    const scannedIds = new Set(session.scans.filter((scan) => scan.isWithinScope).map((scan) => scan.assetId));
    const userIds = [...new Set(session.scans.map((scan) => scan.scannedByUserId))];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true }
    });
    const userMap = new Map(users.map((member) => [member.id, member]));
    res.json({
      data: {
        session: {
          ...session,
          scans: session.scans.map((scan) => ({
            ...scan,
            scannedBy: userMap.get(scan.scannedByUserId) ?? null
          }))
        },
        assets: assets.map((asset) => ({
          ...asset,
          verified: scannedIds.has(asset.id)
        })),
        summary: {
          expected: session.expected.length,
          verified: scannedIds.size,
          notFound: session.expected.filter((expected) => !scannedIds.has(expected.assetId)).length,
          duplicates: session.scans.length - new Set(session.scans.map((scan) => scan.assetId)).size,
          outsideScope: session.scans.filter((scan) => !scan.isWithinScope).length
        }
      }
    });
  }),
);

verificationRouter.post(
  '/verification/sessions/:id/scan',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(
      z.object({
        code: z.string().trim().min(1).max(120).optional(),
        assetId: z.string().uuid().optional(),
        note: z.string().trim().max(300).optional()
      }),
      req,
    );
    if (!input.code && !input.assetId) {
      throw new AppError(422, 'CODE_REQUIRED', 'Scan a QR code or enter an asset code.');
    }
    const session = await loadSession(id);
    if (!canViewSession(user, session)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot scan for this verification.');
    }
    const asset = await prisma.asset.findFirst({
      where: input.assetId
        ? { id: input.assetId }
        : {
            OR: [
              { publicToken: input.code ?? '' },
              { assetCode: { equals: input.code ?? '', mode: 'insensitive' } }
            ]
          },
      include: { department: true }
    });
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'No asset matches this code.');
    }
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string; scope: string; departmentId: string | null }>>`
        SELECT status, scope, "departmentId" FROM verification_sessions WHERE id = ${id}::uuid FOR UPDATE
      `;
      const lockedSession = locked[0];
      if (!lockedSession) {
        throw new AppError(404, 'NOT_FOUND', 'Verification session not found.');
      }
      if (lockedSession.status !== 'IN_PROGRESS') {
        throw new AppError(409, 'INVALID_STATUS', 'Start the verification before scanning.');
      }
      const expected = await tx.verificationExpectedAsset.findUnique({
        where: { sessionId_assetId: { sessionId: id, assetId: asset.id } },
        select: { id: true }
      });
      const isExpected = Boolean(expected);
      const isWithinScope =
        isExpected &&
        asset.status !== 'DISPOSED' &&
        asset.status !== 'UNDER_REPAIR' &&
        (lockedSession.scope === 'COLLEGE' || asset.departmentId === lockedSession.departmentId);
      const duplicate = isWithinScope
        ? Boolean(
            await tx.verificationScan.findFirst({
              where: { sessionId: id, assetId: asset.id, isWithinScope: true },
              select: { id: true }
            }),
          )
        : false;
      const created = await tx.verificationScan.create({
        data: {
          sessionId: id,
          assetId: asset.id,
          scannedByUserId: user.id,
          isWithinScope,
          note: duplicate ? 'Duplicate scan' : input.note
        }
      });
      if (isWithinScope && !duplicate) {
        const scanned = await tx.verificationScan.findMany({
          where: { sessionId: id, isWithinScope: true },
          distinct: ['assetId'],
          select: { assetId: true }
        });
        await tx.verificationSession.update({
          where: { id },
          data: { verifiedCount: scanned.length }
        });
      }
      return { scan: created, duplicate, isWithinScope };
    });
    res.status(201).json({
      data: {
        ...result,
        asset: {
          id: asset.id,
          assetCode: asset.assetCode,
          name: asset.name,
          department: asset.department.name
        }
      }
    });
  }),
);

verificationRouter.post(
  '/verification/sessions/:id/complete',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(z.object({ notes: z.string().trim().max(1000).optional() }), req);
    const session = await loadSession(id);
    if (!canViewSession(user, session)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access this verification.');
    }
    if (user.role === 'STAFF') {
      throw new AppError(403, 'FORBIDDEN', 'Only administrators and department heads can close a session.');
    }
    const completed = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT status FROM verification_sessions WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (!locked[0]) {
        throw new AppError(404, 'NOT_FOUND', 'Verification session not found.');
      }
      if (locked[0].status !== 'IN_PROGRESS') {
        throw new AppError(409, 'INVALID_STATUS', 'Only an in-progress session can be completed.');
      }
      const fresh = await tx.verificationSession.findUnique({
        where: { id },
        include: { expected: true, scans: { orderBy: { scannedAt: 'desc' } } }
      });
      if (!fresh) {
        throw new AppError(404, 'NOT_FOUND', 'Verification session not found.');
      }
      const scannedIds = new Set(fresh.scans.filter((scan) => scan.isWithinScope).map((scan) => scan.assetId));
      const summary = {
        expected: fresh.expected.length,
        verified: scannedIds.size,
        notFound: fresh.expected.filter((expected) => !scannedIds.has(expected.assetId)).length,
        duplicates: fresh.scans.length - new Set(fresh.scans.map((scan) => scan.assetId)).size,
        outsideScope: fresh.scans.filter((scan) => !scan.isWithinScope).length
      };
      const result = await tx.verificationSession.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          verifiedCount: summary.verified,
          notes: input.notes ?? fresh.notes
        }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'VERIFICATION_COMPLETED',
        entityType: 'VerificationSession',
        entityId: id,
        summary: `Verification "${fresh.name}" completed: ${summary.verified}/${summary.expected} verified`,
        metadata: summary
      });
      return { session: result, summary };
    });
    res.json({ data: completed });
  }),
);

verificationRouter.get(
  '/verification/sessions/:id/export.csv',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const session = await loadSession(id);
    if (!canViewSession(user, session)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot access this verification.');
    }
    const assets = await prisma.asset.findMany({
      where: { id: { in: session.expected.map((expected) => expected.assetId) } },
      select: { id: true, assetCode: true, name: true, room: true, department: { select: { name: true } } }
    });
    const scans = new Map<string, (typeof session.scans)[number]>();
    for (const scan of session.scans) {
      if (scan.isWithinScope && !scans.has(scan.assetId)) {
        scans.set(scan.assetId, scan);
      }
    }
    const escape = (value: unknown) => {
      let text = value === null || value === undefined ? '' : String(value);
      if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
      }
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const rows = [
      ['Asset code', 'Name', 'Department', 'Room', 'Verified', 'Scanned at', 'Scanned by'],
      ...assets.map((asset) => {
        const scan = scans.get(asset.id);
        return [
          asset.assetCode,
          asset.name,
          asset.department.name,
          asset.room,
          scan ? 'Yes' : 'No',
          scan?.scannedAt.toISOString() ?? '',
          scan?.scannedByUserId ?? ''
        ];
      })
    ];
    res.attachment(`verification-${session.sessionDate.toISOString().slice(0, 10)}.csv`);
    res.type('text/csv').send(`\uFEFF${rows.map((row) => row.map(escape).join(',')).join('\r\n')}`);
  }),
);
