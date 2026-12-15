import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, param, query, requireUser } from '../lib/http';
import { AppError } from '../utils/app-error';

export const reportRouter = Router();

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a real calendar date');

const reportQuerySchema = z
  .object({
    departmentId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    status: z.enum(['IN_USE', 'IN_STORE', 'UNDER_REPAIR', 'DISPOSED']).optional(),
    from: isoDateString.optional(),
    to: isoDateString.optional()
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'The start date must be on or before the end date',
    path: ['to']
  });

function assetWhere(
  user: { role: string; departmentId: string | null },
  input: z.infer<typeof reportQuerySchema>,
): Prisma.AssetWhereInput {
  const where: Prisma.AssetWhereInput = {};
  if (user.role === 'DEPARTMENT_HEAD') {
    where.departmentId = user.departmentId ?? '__none__';
  } else if (input.departmentId) {
    where.departmentId = input.departmentId;
  }
  if (input.categoryId) {
    where.categoryId = input.categoryId;
  }
  if (input.status) {
    where.status = input.status;
  }
  if (input.from || input.to) {
    const purchaseDate: Prisma.DateTimeFilter = {};
    if (input.from) {
      purchaseDate.gte = new Date(`${input.from}T00:00:00.000Z`);
    }
    if (input.to) {
      purchaseDate.lte = new Date(`${input.to}T23:59:59.999Z`);
    }
    where.purchaseDate = purchaseDate;
  }
  return where;
}

async function reportSnapshot(user: { role: string; departmentId: string | null }, input: z.infer<typeof reportQuerySchema>) {
  const where = assetWhere(user, input);
  const now = new Date();
  const inThirtyDays = new Date(now.getTime() + 30 * 86_400_000);
  const [statusGroups, departmentGroups, categoryGroups, cost, warrantyExpiring, warrantyExpired, missingWarranty, assets] =
    await Promise.all([
      prisma.asset.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.asset.groupBy({ by: ['departmentId'], where, _count: { _all: true }, _sum: { purchaseCost: true } }),
      prisma.asset.groupBy({ by: ['categoryId'], where, _count: { _all: true } }),
      prisma.asset.aggregate({ where, _sum: { purchaseCost: true }, _count: { _all: true } }),
      prisma.warrantyRecord.count({
        where: {
          isActive: true,
          warrantyEnd: { gte: now, lte: inThirtyDays },
          asset: where
        }
      }),
      prisma.warrantyRecord.count({
        where: { isActive: true, warrantyEnd: { lt: now }, asset: where }
      }),
      prisma.asset.count({ where: { ...where, warranty: null } }),
      prisma.asset.findMany({
        where,
        select: { createdAt: true, purchaseCost: true, status: true }
      })
    ]);

  const departments = await prisma.department.findMany({ select: { id: true, name: true, code: true } });
  const categories = await prisma.assetCategory.findMany({ select: { id: true, name: true, codePrefix: true } });
  const departmentMap = new Map(departments.map((department) => [department.id, department]));
  const categoryMap = new Map(categories.map((category) => [category.id, category]));

  const statusMap: Record<string, number> = { IN_USE: 0, IN_STORE: 0, UNDER_REPAIR: 0, DISPOSED: 0 };
  for (const group of statusGroups) {
    statusMap[group.status] = group._count._all;
  }
  const monthlyMap = new Map<string, { month: string; count: number; cost: number }>();
  for (let index = 5; index >= 0; index -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap.set(key, { month: key, count: 0, cost: 0 });
  }
  for (const asset of assets) {
    const key = `${asset.createdAt.getFullYear()}-${String(asset.createdAt.getMonth() + 1).padStart(2, '0')}`;
    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.cost += Number(asset.purchaseCost);
    }
  }

  return {
    totals: {
      assets: cost._count._all,
      purchaseCost: Number(cost._sum.purchaseCost ?? 0),
      status: statusMap,
      allocated: statusMap.IN_USE ?? 0,
      available: statusMap.IN_STORE ?? 0,
      repairs: statusMap.UNDER_REPAIR ?? 0,
      disposed: statusMap.DISPOSED ?? 0
    },
    byDepartment: departmentGroups.map((group) => ({
      id: group.departmentId,
      name: departmentMap.get(group.departmentId)?.name ?? 'Unknown',
      code: departmentMap.get(group.departmentId)?.code ?? '',
      count: group._count._all,
      cost: Number(group._sum.purchaseCost ?? 0)
    })),
    byCategory: categoryGroups.map((group) => ({
      id: group.categoryId,
      name: categoryMap.get(group.categoryId)?.name ?? 'Unknown',
      codePrefix: categoryMap.get(group.categoryId)?.codePrefix ?? '',
      count: group._count._all
    })),
    warranty: {
      expiring: warrantyExpiring,
      expired: warrantyExpired,
      missing: missingWarranty
    },
    monthly: [...monthlyMap.values()]
  };
}

reportRouter.get(
  '/reports',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = query(reportQuerySchema, req);
    const snapshot = await reportSnapshot(user, input);
    const departments = await prisma.department.findMany({ select: { id: true, name: true, code: true } });
    const categories = await prisma.assetCategory.findMany({ select: { id: true, name: true, codePrefix: true } });
    res.json({ data: { ...snapshot, departments, categories } });
  }),
);

function csvValue(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Prevent spreadsheet formula execution when an exported cell starts with a control character.
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

reportRouter.get(
  '/reports/export.csv',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = query(reportQuerySchema, req);
    const where = assetWhere(user, input);
    const assets = await prisma.asset.findMany({
      where,
      orderBy: { assetCode: 'asc' },
      take: 10_000,
      include: {
        category: { select: { name: true } },
        department: { select: { name: true, code: true } },
        assignments: {
          where: { endedAt: null },
          take: 1
        }
      }
    });
    const holderIds = assets.flatMap((asset) => asset.assignments.map((assignment) => assignment.assignedToUserId));
    const holders = await prisma.user.findMany({
      where: { id: { in: [...new Set(holderIds)] } },
      select: { id: true, fullName: true, employeeId: true }
    });
    const holderMap = new Map(holders.map((holder) => [holder.id, holder]));
    const rows: string[][] = [
      [
        'Asset code',
        'Name',
        'Category',
        'Department',
        'Status',
        'Building',
        'Room',
        'Purchase date',
        'Purchase cost (INR)',
        'Vendor',
        'Serial number',
        'Current holder',
        'Employee ID'
      ]
    ];
    for (const asset of assets) {
      const assignment = asset.assignments[0];
      const holder = assignment ? holderMap.get(assignment.assignedToUserId) : undefined;
      rows.push([
        asset.assetCode,
        asset.name,
        asset.category.name,
        `${asset.department.name} (${asset.department.code})`,
        asset.status,
        asset.building ?? '',
        asset.room,
        asset.purchaseDate.toISOString().slice(0, 10),
        Number(asset.purchaseCost).toFixed(2),
        asset.vendor ?? '',
        asset.serialNumber ?? '',
        holder?.fullName ?? '',
        holder?.employeeId ?? ''
      ]);
    }
    const csv = rows.map((row) => row.map(csvValue).join(',')).join('\r\n');
    const date = new Date().toISOString().slice(0, 10);
    res.attachment(`campustrack-assets-${date}.csv`);
    res.type('text/csv').send(`\uFEFF${csv}`);
  }),
);

reportRouter.get(
  '/dashboard',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (user.role === 'ADMIN') {
      const [snapshot, pendingRegistrations, pendingTransfers, openProcurement, upcomingReservations, activity] =
        await Promise.all([
          reportSnapshot(user, {}),
          prisma.registrationRequest.count({ where: { status: 'PENDING' } }),
          prisma.assetTransferRequest.count({ where: { status: 'REQUESTED' } }),
          prisma.procurementRequest.count({
            where: { status: { in: ['SUBMITTED', 'DEPARTMENT_APPROVED', 'ADMIN_REVIEW', 'APPROVED', 'ORDERED'] } }
          }),
          prisma.assetReservation.count({
            where: { status: { in: ['APPROVED', 'CHECKED_OUT'] }, startAt: { gte: new Date() } }
          }),
          prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 })
        ]);
      const actorIds = [...new Set(activity.map((item) => item.actorUserId).filter((id): id is string => Boolean(id)))];
      const actors = await prisma.user.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, fullName: true }
      });
      const actorMap = new Map(actors.map((actor) => [actor.id, actor]));
      res.json({
        data: {
          role: user.role,
          snapshot,
          pendingRegistrations,
          pendingTransfers,
          openProcurement,
          upcomingReservations,
          activity: activity.map((item) => ({
            ...item,
            actor: item.actorUserId ? actorMap.get(item.actorUserId) ?? null : null
          }))
        }
      });
      return;
    }

    if (user.role === 'DEPARTMENT_HEAD') {
      const departmentId = user.departmentId ?? '__none__';
      const members = await prisma.user.findMany({
        where: { departmentId },
        select: { id: true, fullName: true }
      });
      const memberMap = new Map(members.map((member) => [member.id, member]));
      const memberIds = members.map((member) => member.id);
      const [assets, staff, pendingTransfers, pendingProcurement, warrantyAlerts, recentActivity, categories] =
        await Promise.all([
          prisma.asset.groupBy({ by: ['status'], where: { departmentId }, _count: { _all: true } }),
          prisma.user.count({ where: { departmentId, role: 'STAFF', accountStatus: 'ACTIVE' } }),
          prisma.assetTransferRequest.count({
            where: {
              status: 'REQUESTED',
              OR: [{ asset: { departmentId } }, { targetDepartmentId: departmentId }]
            }
          }),
          prisma.procurementRequest.count({
            where: { departmentId, status: { in: ['SUBMITTED', 'DEPARTMENT_APPROVED'] } }
          }),
          prisma.warrantyRecord.count({
            where: {
              isActive: true,
              warrantyEnd: { lte: new Date(Date.now() + 30 * 86_400_000) },
              asset: { departmentId }
            }
          }),
          prisma.auditLog.findMany({
            where: { actorUserId: { in: memberIds } },
            orderBy: { createdAt: 'desc' },
            take: 8,
            select: {
              id: true,
              actorUserId: true,
              action: true,
              entityType: true,
              entityId: true,
              summary: true,
              createdAt: true
            }
          }),
          prisma.assetCategory.findMany({ select: { id: true, name: true } })
        ]);
      const statusCounts: Record<string, number> = { IN_USE: 0, IN_STORE: 0, UNDER_REPAIR: 0, DISPOSED: 0 };
      for (const group of assets) {
        statusCounts[group.status] = group._count._all;
      }
      res.json({
        data: {
          role: user.role,
          departmentId,
          status: statusCounts,
          staff,
          pendingTransfers,
          pendingProcurement,
          warrantyAlerts,
          recentActivity: recentActivity.map((item) => ({
            ...item,
            actor: item.actorUserId ? memberMap.get(item.actorUserId) ?? null : null
          })),
          categories
        }
      });
      return;
    }

    const [assignments, reservations, transfers, procurement, notifications, unread] = await Promise.all([
      prisma.assetAssignment.findMany({
        where: { assignedToUserId: user.id, endedAt: null },
        include: { asset: { select: { id: true, assetCode: true, name: true, status: true, room: true } } },
        orderBy: { assignedAt: 'desc' }
      }),
      prisma.assetReservation.findMany({
        where: { requestedByUserId: user.id, status: { in: ['APPROVED', 'CHECKED_OUT', 'REQUESTED'] } },
        include: { asset: { select: { id: true, assetCode: true, name: true } } },
        orderBy: { startAt: 'asc' },
        take: 10
      }),
      prisma.assetTransferRequest.findMany({
        where: { requestedByUserId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.procurementRequest.findMany({
        where: { requestedByUserId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 8
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } })
    ]);
    res.json({
      data: {
        role: user.role,
        assignments,
        reservations,
        transfers,
        procurement,
        notifications,
        unread,
        dueReturns: reservations.filter((reservation) => reservation.status === 'CHECKED_OUT')
      }
    });
  }),
);

reportRouter.get(
  '/reports/:type',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const type = param(req, 'type');
    if (!['assets', 'departments', 'categories', 'warranty', 'procurement', 'reservations'].includes(type)) {
      throw new AppError(404, 'NOT_FOUND', 'Unknown report.');
    }
    const input = query(reportQuerySchema, req);
    const snapshot = await reportSnapshot(user, input);
    const departmentFilter = user.role === 'DEPARTMENT_HEAD' ? user.departmentId ?? '__none__' : input.departmentId;
    if (type === 'warranty') {
      const records = await prisma.warrantyRecord.findMany({
        where: {
          isActive: true,
          asset: {
            ...(departmentFilter ? { departmentId: departmentFilter } : {})
          }
        },
        include: { asset: { include: { department: true, category: true } } },
        orderBy: { warrantyEnd: 'asc' },
        take: 500
      });
      res.json({ data: { type, records } });
      return;
    }
    if (type === 'procurement') {
      const records = await prisma.procurementRequest.findMany({
        where: departmentFilter ? { departmentId: departmentFilter } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 500
      });
      res.json({ data: { type, records } });
      return;
    }
    if (type === 'reservations') {
      const records = await prisma.assetReservation.findMany({
        where: {
          ...(departmentFilter ? { departmentId: departmentFilter } : {}),
          status: { in: ['APPROVED', 'CHECKED_OUT', 'RETURNED', 'OVERDUE'] }
        },
        include: { asset: { include: { department: true } } },
        orderBy: { startAt: 'desc' },
        take: 500
      });
      res.json({ data: { type, records } });
      return;
    }
    res.json({ data: { type, snapshot } });
  }),
);
