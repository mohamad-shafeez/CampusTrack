import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { notify, writeAudit } from '../lib/audit';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, param, requireUser } from '../lib/http';
import { AppError } from '../utils/app-error';

export const warrantyRouter = Router();

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const warrantySchema = z
  .object({
    vendor: z.string().trim().max(120).optional(),
    warrantyStart: isoDateString.optional(),
    warrantyEnd: isoDateString.optional(),
    serviceProvider: z.string().trim().max(160).optional(),
    serviceContractRef: z.string().trim().max(120).optional(),
    serviceContractDetails: z.string().trim().max(1000).optional(),
    nextServiceAt: isoDateString.optional(),
    reminderDays: z.array(z.number().int().min(1).max(365)).max(10).optional(),
    isActive: z.boolean().optional()
  })
  .refine(
    (value) =>
      !value.warrantyStart ||
      !value.warrantyEnd ||
      new Date(value.warrantyEnd) >= new Date(value.warrantyStart),
    { message: 'Warranty end must be after the start date', path: ['warrantyEnd'] },
  );

function dateOrNull(value: string | undefined): Date | null | undefined {
  return value === undefined ? undefined : value ? new Date(`${value}T00:00:00.000Z`) : null;
}

async function warrantyAsset(assetId: string) {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      category: true,
      department: true,
      assignments: { where: { endedAt: null }, take: 1 },
      warranty: true
    }
  });
  if (!asset) {
    throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
  }
  return asset;
}

function canManageWarranty(
  user: { role: string; departmentId: string | null },
  asset: { departmentId: string },
) {
  return user.role === 'ADMIN' || (user.role === 'DEPARTMENT_HEAD' && user.departmentId === asset.departmentId);
}

warrantyRouter.get(
  '/warranty',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetWhere: Prisma.AssetWhereInput =
      user.role === 'ADMIN'
        ? {}
        : user.role === 'DEPARTMENT_HEAD'
          ? { departmentId: user.departmentId ?? '__none__' }
          : { assignments: { some: { assignedToUserId: user.id, endedAt: null } } };
    const records = await prisma.warrantyRecord.findMany({
      where: { asset: assetWhere },
      orderBy: [{ warrantyEnd: 'asc' }, { nextServiceAt: 'asc' }],
      take: 500,
      include: {
        asset: {
          include: {
            department: { select: { name: true, code: true } },
            category: { select: { name: true } }
          }
        }
      }
    });
    res.json({ data: { records } });
  }),
);

warrantyRouter.get(
  '/warranty/alerts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetWhere: Prisma.AssetWhereInput =
      user.role === 'ADMIN'
        ? {}
        : user.role === 'DEPARTMENT_HEAD'
          ? { departmentId: user.departmentId ?? '__none__' }
          : { assignments: { some: { assignedToUserId: user.id, endedAt: null } } };
    const now = new Date();
    const horizon = new Date(now.getTime() + 30 * 86_400_000);
    const [expiring, expired, serviceDue, missing] = await Promise.all([
      prisma.warrantyRecord.findMany({
        where: { isActive: true, warrantyEnd: { gte: now, lte: horizon }, asset: assetWhere },
        include: { asset: { include: { department: true } } },
        orderBy: { warrantyEnd: 'asc' },
        take: 100
      }),
      prisma.warrantyRecord.findMany({
        where: { isActive: true, warrantyEnd: { lt: now }, asset: assetWhere },
        include: { asset: { include: { department: true } } },
        orderBy: { warrantyEnd: 'desc' },
        take: 100
      }),
      prisma.warrantyRecord.findMany({
        where: { isActive: true, nextServiceAt: { gte: now, lte: horizon }, asset: assetWhere },
        include: { asset: { include: { department: true } } },
        orderBy: { nextServiceAt: 'asc' },
        take: 100
      }),
      prisma.asset.findMany({
        where: { ...assetWhere, warranty: null },
        select: { id: true, assetCode: true, name: true, department: { select: { name: true } } },
        take: 100
      })
    ]);
    const [expiringCount, expiredCount, serviceDueCount, missingCount] = await Promise.all([
      prisma.warrantyRecord.count({ where: { isActive: true, warrantyEnd: { gte: now, lte: horizon }, asset: assetWhere } }),
      prisma.warrantyRecord.count({ where: { isActive: true, warrantyEnd: { lt: now }, asset: assetWhere } }),
      prisma.warrantyRecord.count({ where: { isActive: true, nextServiceAt: { gte: now, lte: horizon }, asset: assetWhere } }),
      prisma.asset.count({ where: { ...assetWhere, warranty: null } })
    ]);
    res.json({
      data: {
        expiring,
        expired,
        serviceDue,
        missing,
        counts: {
          expiring: expiringCount,
          expired: expiredCount,
          serviceDue: serviceDueCount,
          missing: missingCount
        }
      }
    });
  }),
);

warrantyRouter.put(
  '/assets/:id/warranty',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetId = param(req, 'id');
    const asset = await warrantyAsset(assetId);
    if (!canManageWarranty(user, asset)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot manage warranty information for this asset.');
    }
    const input = body(warrantySchema, req);
    const nextStart =
      input.warrantyStart !== undefined ? dateOrNull(input.warrantyStart) : asset.warranty?.warrantyStart ?? null;
    const nextEnd =
      input.warrantyEnd !== undefined ? dateOrNull(input.warrantyEnd) : asset.warranty?.warrantyEnd ?? null;
    const nextService =
      input.nextServiceAt !== undefined ? dateOrNull(input.nextServiceAt) : asset.warranty?.nextServiceAt ?? null;
    if (nextStart && nextEnd && nextEnd.getTime() < nextStart.getTime()) {
      throw new AppError(422, 'INVALID_WARRANTY_DATES', 'Warranty end must be after the start date.');
    }
    const warranty = await prisma.$transaction(async (tx) => {
      const result = await tx.warrantyRecord.upsert({
        where: { assetId },
        update: {
          vendor: input.vendor,
          warrantyStart: nextStart ?? null,
          warrantyEnd: nextEnd ?? null,
          serviceProvider: input.serviceProvider,
          serviceContractRef: input.serviceContractRef,
          serviceContractDetails: input.serviceContractDetails,
          nextServiceAt: nextService ?? null,
          reminderDays: input.reminderDays,
          isActive: input.isActive
        },
        create: {
          assetId,
          vendor: input.vendor,
          warrantyStart: nextStart ?? null,
          warrantyEnd: nextEnd ?? null,
          serviceProvider: input.serviceProvider,
          serviceContractRef: input.serviceContractRef,
          serviceContractDetails: input.serviceContractDetails,
          nextServiceAt: nextService ?? null,
          reminderDays: input.reminderDays ?? [30, 15, 7],
          isActive: input.isActive ?? true
        }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'WARRANTY_UPDATED',
        entityType: 'WarrantyRecord',
        entityId: result.id,
        summary: `Warranty updated for ${asset.assetCode}`
      });
      return result;
    });
    res.json({ data: { warranty } });
  }),
);

warrantyRouter.delete(
  '/assets/:id/warranty',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetId = param(req, 'id');
    await warrantyAsset(assetId);
    const existing = await prisma.warrantyRecord.findUnique({ where: { assetId } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Warranty record not found.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.warrantyRecord.delete({ where: { assetId } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'WARRANTY_DELETED',
        entityType: 'WarrantyRecord',
        entityId: existing.id,
        summary: 'Warranty record deleted'
      });
    });
    res.json({ data: { deleted: true } });
  }),
);

export async function runWarrantyReminders(): Promise<number> {
  const now = new Date();
  const records = await prisma.warrantyRecord.findMany({
    where: { isActive: true },
    include: {
      asset: {
        include: {
          department: true,
          assignments: { where: { endedAt: null }, take: 1 }
        }
      }
    }
  });
  let sent = 0;
  for (const record of records) {
    const targets: Array<{ field: 'warrantyEnd' | 'nextServiceAt'; date: Date }> = [];
    if (record.warrantyEnd) {
      targets.push({ field: 'warrantyEnd', date: record.warrantyEnd });
    }
    if (record.nextServiceAt) {
      targets.push({ field: 'nextServiceAt', date: record.nextServiceAt });
    }
    const assigneeId = record.asset.assignments[0]?.assignedToUserId;
    const recipients = await prisma.user.findMany({
      where: {
        OR: [
          { role: 'ADMIN', accountStatus: 'ACTIVE' },
          { role: 'DEPARTMENT_HEAD', departmentId: record.asset.departmentId, accountStatus: 'ACTIVE' },
          ...(assigneeId ? [{ id: assigneeId, accountStatus: 'ACTIVE' as const }] : [])
        ]
      },
      select: { id: true }
    });
    if (recipients.length === 0) {
      continue;
    }
    const thresholds = [...record.reminderDays].sort((left, right) => left - right);
    for (const target of targets) {
      const days = Math.ceil((target.date.getTime() - now.getTime()) / 86_400_000);
      if (days < 0) {
        continue;
      }
      const threshold = thresholds.find((candidate) => days <= candidate);
      if (threshold === undefined) {
        continue;
      }
      const dedupe = `warranty:${record.id}:${target.field}:${target.date.toISOString().slice(0, 10)}:${threshold}`;
      const created = await prisma.$transaction(async (tx) => {
        let count = 0;
        for (const recipient of recipients) {
          const inserted = await notify(tx, {
            userId: recipient.id,
            type: 'WARRANTY',
            title: target.field === 'warrantyEnd' ? 'Warranty reminder' : 'Service reminder',
            body: `${record.asset.name} (${record.asset.assetCode}) ${
              target.field === 'warrantyEnd' ? 'warranty ends' : 'service is due'
            } on ${target.date.toISOString().slice(0, 10)}.`,
            linkUrl: '/warranty',
            dedupeKey: `${dedupe}:${recipient.id}`
          });
          if (inserted) {
            count += 1;
          }
        }
        return count;
      });
      sent += created;
    }
  }
  if (sent > 0) {
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, {
        action: 'WARRANTY_REMINDERS_SENT',
        entityType: 'WarrantyRecord',
        summary: `Warranty reminder job created ${sent} notification(s)`
      });
    });
  }
  return sent;
}

warrantyRouter.post(
  '/warranty/run-reminders',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const sent = await runWarrantyReminders();
    res.json({ data: { sent } });
  }),
);
