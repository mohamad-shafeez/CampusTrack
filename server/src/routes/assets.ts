import { Router } from 'express';
import { Prisma, type User } from '@prisma/client';
import qrcode from 'qrcode';
import { z } from 'zod';
import {
  assetCreateSchema,
  assetListQuerySchema,
  assetUpdateSchema,
  categoryCodePrefixSchema,
  departmentCodeSchema
} from '@campustrack/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { nextAssetCode, newPublicToken } from '../lib/asset-code';
import { writeAudit, writeHistory } from '../lib/audit';
import {
  asyncHandler,
  body,
  param,
  query,
  requireAdmin,
  requireUser,
  scopedDepartmentId
} from '../lib/http';
import { requireAuth, requireRole } from '../lib/auth';
import { AppError } from '../utils/app-error';

export const assetRouter = Router();

const departmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: departmentCodeSchema,
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional()
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  codePrefix: categoryCodePrefixSchema,
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional()
});

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function money(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value.toFixed(2));
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

async function usersByIds(ids: Array<string | null | undefined>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) {
    return new Map<string, { id: string; fullName: string; email: string; employeeId: string | null; role: string }>();
  }
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, fullName: true, email: true, employeeId: true, role: true }
  });
  return new Map(users.map((user) => [user.id, user]));
}

async function assetAccess(userId: string, role: string, departmentId: string | null, assetId: string) {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: { category: true, department: true, assignments: { where: { endedAt: null }, take: 1 } }
  });
  if (!asset) {
    throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
  }
  if (role === 'ADMIN') {
    return asset;
  }
  if (role === 'DEPARTMENT_HEAD' && departmentId === asset.departmentId) {
    return asset;
  }
  if (role === 'STAFF' && asset.assignments.some((assignment) => assignment.assignedToUserId === userId)) {
    return asset;
  }
  throw new AppError(403, 'FORBIDDEN', 'You cannot access this asset.');
}

async function currentHolderFor(assetId: string) {
  const assignment = await prisma.assetAssignment.findFirst({
    where: { assetId, endedAt: null },
    orderBy: { assignedAt: 'desc' }
  });
  if (!assignment) {
    return null;
  }
  const holder = await prisma.user.findUnique({
    where: { id: assignment.assignedToUserId },
    select: { id: true, fullName: true, email: true, employeeId: true, role: true }
  });
  return { ...assignment, holder };
}

function assetSearchWhere(input: z.infer<typeof assetListQuerySchema>, user: User | undefined) {
  const where: Prisma.AssetWhereInput = {};
  if (input.departmentId) {
    where.departmentId = input.departmentId;
  }
  if (input.categoryId) {
    where.categoryId = input.categoryId;
  }
  if (input.status) {
    where.status = input.status;
  }
  if (input.room) {
    where.room = { contains: input.room, mode: 'insensitive' };
  }
  if (input.search) {
    where.OR = [
      { name: { contains: input.search, mode: 'insensitive' } },
      { assetCode: { contains: input.search, mode: 'insensitive' } },
      { serialNumber: { contains: input.search, mode: 'insensitive' } },
      { room: { contains: input.search, mode: 'insensitive' } }
    ];
  }
  if (!user) {
    return where;
  }
  if (user.role === 'DEPARTMENT_HEAD') {
    where.departmentId = user.departmentId ?? '__none__';
  } else if (user.role === 'STAFF') {
    where.assignments = { some: { assignedToUserId: user.id, endedAt: null } };
  }
  return where;
}

function assetOrderBy(input: z.infer<typeof assetListQuerySchema>): Prisma.AssetOrderByWithRelationInput {
  const direction = input.direction;
  switch (input.sort) {
    case 'name':
      return { name: direction };
    case 'assetCode':
      return { assetCode: direction };
    case 'purchaseDate':
      return { purchaseDate: direction };
    case 'purchaseCost':
      return { purchaseCost: direction };
    case 'status':
      return { status: direction };
    case 'createdAt':
      return { createdAt: direction };
    default:
      return { updatedAt: direction };
  }
}

export const departmentRouter = Router();

departmentRouter.get(
  '/public/departments',
  asyncHandler(async (_req, res) => {
    const departments = await prisma.department.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true, description: true }
    });
    res.json({ data: { departments } });
  }),
);

departmentRouter.get(
  '/departments',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const departments = await prisma.department.findMany({
      where:
        user.role === 'ADMIN'
          ? undefined
          : user.role === 'DEPARTMENT_HEAD'
            ? { id: user.departmentId ?? '__none__' }
            : { id: user.departmentId ?? '__none__' },
      orderBy: { name: 'asc' },
      include: { _count: { select: { users: true, assets: true } } }
    });
    res.json({ data: { departments } });
  }),
);

departmentRouter.post(
  '/departments',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const input = body(departmentSchema, req);
    const department = await prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          name: input.name,
          code: input.code.toUpperCase(),
          description: input.description,
          isActive: input.isActive ?? true
        }
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'DEPARTMENT_CREATED',
        entityType: 'Department',
        entityId: created.id,
        summary: `Department ${created.name} created`
      });
      return created;
    });
    res.status(201).json({ data: { department } });
  }),
);

departmentRouter.patch(
  '/departments/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(departmentSchema.partial(), req);
    const existing = await prisma.department.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Department not found.');
    }
    const department = await prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({
        where: { id },
        data: {
          name: input.name,
          code: input.code?.toUpperCase(),
          description: input.description,
          isActive: input.isActive
        }
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'DEPARTMENT_UPDATED',
        entityType: 'Department',
        entityId: id,
        summary: `Department ${updated.name} updated`
      });
      return updated;
    });
    res.json({ data: { department } });
  }),
);

departmentRouter.delete(
  '/departments/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const assetCount = await prisma.asset.count({ where: { departmentId: id } });
    if (assetCount > 0) {
      throw new AppError(409, 'DEPARTMENT_IN_USE', 'Move or dispose of department assets before deleting it.');
    }
    const userCount = await prisma.user.count({ where: { departmentId: id } });
    if (userCount > 0) {
      await prisma.department.update({ where: { id }, data: { isActive: false } });
      res.json({ data: { deactivated: true } });
      return;
    }
    await prisma.$transaction(async (tx) => {
      await tx.department.delete({ where: { id } });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'DEPARTMENT_DELETED',
        entityType: 'Department',
        entityId: id,
        summary: 'Empty department deleted'
      });
    });
    res.json({ data: { deleted: true } });
  }),
);

export const categoryRouter = Router();

categoryRouter.get(
  '/categories',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const categories = await prisma.assetCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { assets: true } } }
    });
    res.json({ data: { categories } });
  }),
);

categoryRouter.post(
  '/categories',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const input = body(categorySchema, req);
    const category = await prisma.$transaction(async (tx) => {
      const created = await tx.assetCategory.create({
        data: {
          name: input.name,
          codePrefix: input.codePrefix.toUpperCase(),
          description: input.description,
          isActive: input.isActive ?? true
        }
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'CATEGORY_CREATED',
        entityType: 'AssetCategory',
        entityId: created.id,
        summary: `Asset category ${created.name} created`
      });
      return created;
    });
    res.status(201).json({ data: { category } });
  }),
);

categoryRouter.patch(
  '/categories/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const id = param(req, 'id');
    const input = body(categorySchema.partial(), req);
    const existing = await prisma.assetCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Category not found.');
    }
    const category = await prisma.$transaction(async (tx) => {
      const updated = await tx.assetCategory.update({
        where: { id },
        data: {
          name: input.name,
          codePrefix: input.codePrefix?.toUpperCase(),
          description: input.description,
          isActive: input.isActive
        }
      });
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'CATEGORY_UPDATED',
        entityType: 'AssetCategory',
        entityId: id,
        summary: `Asset category ${updated.name} updated`
      });
      return updated;
    });
    res.json({ data: { category } });
  }),
);

assetRouter.get(
  '/assets',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = query(assetListQuerySchema, req);
    const where = assetSearchWhere(input, user);
    const [assets, total] = await Promise.all([
      prisma.asset.findMany({
        where,
        orderBy: assetOrderBy(input),
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        include: {
          category: true,
          department: true,
          assignments: { where: { endedAt: null }, take: 1 }
        }
      }),
      prisma.asset.count({ where })
    ]);
    const holderMap = await usersByIds(assets.flatMap((asset) => asset.assignments.map((a) => a.assignedToUserId)));
    res.json({
      data: {
        items: assets.map((asset) => ({
          ...asset,
          currentHolder: asset.assignments[0]
            ? holderMap.get(asset.assignments[0].assignedToUserId) ?? null
            : null
        })),
        pagination: {
          page: input.page,
          pageSize: input.pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / input.pageSize)
        }
      }
    });
  }),
);

assetRouter.get(
  '/assets/bookable',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const where: Prisma.AssetWhereInput = {
      isBookable: true,
      status: 'IN_STORE',
      assignments: { none: { endedAt: null } },
      reservations: { none: { status: { in: ['CHECKED_OUT', 'OVERDUE'] } } }
    };
    if (user.role !== 'ADMIN') {
      where.departmentId = user.departmentId ?? '__none__';
    }
    const assets = await prisma.asset.findMany({
      where,
      orderBy: { name: 'asc' },
      take: 200,
      include: {
        category: { select: { name: true } },
        department: { select: { name: true, code: true } }
      }
    });
    res.json({ data: { assets } });
  }),
);

assetRouter.get(
  '/assets/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assignments = await prisma.assetAssignment.findMany({
      where: { assignedToUserId: user.id, endedAt: null },
      include: { asset: { include: { category: true, department: true } } },
      orderBy: { assignedAt: 'desc' }
    });
    res.json({ data: { items: assignments } });
  }),
);

assetRouter.get(
  '/assets/lookup',
  requireAuth,
  asyncHandler(async (req, res) => {
    const code = asString(req.query.code);
    if (!code) {
      throw new AppError(400, 'CODE_REQUIRED', 'Enter an asset code or scan a QR label.');
    }
    const asset = await prisma.asset.findFirst({
      where: {
        OR: [{ assetCode: { equals: code, mode: 'insensitive' } }, { publicToken: code }]
      },
      select: {
        id: true,
        assetCode: true,
        name: true,
        publicToken: true,
        departmentId: true,
        assignments: {
          where: { endedAt: null },
          select: { assignedToUserId: true },
          take: 1
        }
      }
    });
    if (!asset) {
      throw new AppError(404, 'NOT_FOUND', 'No asset matches that code.');
    }
    const user = requireUser(req);
    const canViewProfile =
      user.role === 'ADMIN' ||
      (user.role === 'DEPARTMENT_HEAD' && asset.departmentId === user.departmentId) ||
      (user.role === 'STAFF' &&
        asset.assignments.some((assignment) => assignment.assignedToUserId === user.id));
    res.json({
      data: {
        asset: {
          id: canViewProfile ? asset.id : null,
          assetCode: asset.assetCode,
          name: asset.name,
          publicToken: asset.publicToken,
          canViewProfile
        }
      }
    });
  }),
);

assetRouter.get(
  '/assets/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const asset = await assetAccess(user.id, user.role, user.departmentId, id);
    const [assignments, history, warranty, reservations, holder] = await Promise.all([
      prisma.assetAssignment.findMany({
        where: { assetId: id },
        orderBy: { assignedAt: 'desc' }
      }),
      prisma.assetHistory.findMany({ where: { assetId: id }, orderBy: { occurredAt: 'desc' }, take: 100 }),
      prisma.warrantyRecord.findUnique({ where: { assetId: id } }),
      prisma.assetReservation.findMany({
        where: { assetId: id },
        orderBy: { startAt: 'desc' },
        take: 20
      }),
      currentHolderFor(id)
    ]);
    const people = await usersByIds([
      ...assignments.flatMap((assignment) => [assignment.assignedToUserId, assignment.assignedByUserId]),
      ...history.map((event) => event.actorUserId),
      ...reservations.map((reservation) => reservation.requestedByUserId)
    ]);
    res.json({
      data: {
        asset,
        currentHolder: holder,
        assignments: assignments.map((assignment) => ({
          ...assignment,
          assignedTo: people.get(assignment.assignedToUserId) ?? null,
          assignedBy: people.get(assignment.assignedByUserId) ?? null
        })),
        history: history.map((event) => ({
          ...event,
          actor: event.actorUserId ? people.get(event.actorUserId) ?? null : null
        })),
        warranty,
        reservations: reservations.map((reservation) => ({
          ...reservation,
          requestedBy: people.get(reservation.requestedByUserId) ?? null
        }))
      }
    });
  }),
);

assetRouter.post(
  '/assets',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(assetCreateSchema, req);
    const departmentId = scopedDepartmentId(req, input.departmentId);
    if (!departmentId) {
      throw new AppError(422, 'DEPARTMENT_REQUIRED', 'Choose a department.');
    }
    if (input.status === 'IN_USE' || input.status === 'DISPOSED') {
      throw new AppError(422, 'INVALID_STATUS', 'New assets start in store or under repair.');
    }
    const department = await prisma.department.findFirst({ where: { id: departmentId, isActive: true } });
    const category = await prisma.assetCategory.findFirst({ where: { id: input.categoryId, isActive: true } });
    if (!department || !category) {
      throw new AppError(422, 'INVALID_REFERENCE', 'Choose an active department and category.');
    }

    try {
      const asset = await prisma.$transaction(async (tx) => {
        const assetCode = await nextAssetCode(tx, {
          departmentId,
          categoryId: category.id,
          departmentCode: department.code,
          categoryPrefix: category.codePrefix
        });
        const created = await tx.asset.create({
          data: {
            assetCode,
            publicToken: newPublicToken(),
            name: input.name,
            categoryId: category.id,
            departmentId,
            building: input.building,
            room: input.room,
            locationNotes: input.locationNotes,
            status: input.status,
            purchaseDate: dateOnly(input.purchaseDate),
            purchaseCost: money(input.purchaseCost),
            vendor: input.vendor,
            purchaseReference: input.purchaseReference,
            manufacturer: input.manufacturer,
            model: input.model,
            serialNumber: input.serialNumber,
            description: input.description,
            isBookable: input.isBookable,
            createdByUserId: user.id
          }
        });
        await writeHistory(tx, {
          assetId: created.id,
          eventType: 'REGISTERED',
          actorUserId: user.id,
          toStatus: created.status,
          departmentId,
          summary: `Asset ${created.assetCode} registered`
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'ASSET_CREATED',
          entityType: 'Asset',
          entityId: created.id,
          summary: `Asset ${created.assetCode} registered`,
          metadata: { assetCode: created.assetCode }
        });
        return created;
      });
      res.status(201).json({ data: { asset } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'DUPLICATE_ASSET', 'That serial number or asset code already exists.');
      }
      throw error;
    }
  }),
);

assetRouter.patch(
  '/assets/:id',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(assetUpdateSchema, req);
    const existing = await assetAccess(user.id, user.role, user.departmentId, id);
    if (
      existing.assignments.length > 0 &&
      ((input.departmentId !== undefined && input.departmentId !== existing.departmentId) ||
        (input.categoryId !== undefined && input.categoryId !== existing.categoryId))
    ) {
      throw new AppError(409, 'ACTIVE_ASSIGNMENT', 'Return the asset before changing its department or category.');
    }
    if (
      existing.assignments.length > 0 &&
      input.status !== undefined &&
      input.status !== 'IN_USE'
    ) {
      throw new AppError(409, 'ACTIVE_ASSIGNMENT', 'Return the asset before changing its status.');
    }
    if (input.departmentId) {
      scopedDepartmentId(req, input.departmentId);
    }
    if (existing.status === 'DISPOSED' && input.status && input.status !== 'DISPOSED' && user.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only an administrator can restore a disposed asset.');
    }
    if (input.status === 'DISPOSED' && existing.status !== 'DISPOSED' && user.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only an administrator can dispose of an asset.');
    }
    if (input.rowVersion === undefined) {
      throw new AppError(428, 'ROW_VERSION_REQUIRED', 'Reload the asset before saving changes.');
    }
    if (input.status === 'IN_USE') {
      throw new AppError(422, 'INVALID_STATUS', 'Use the assignment action to place an asset in use.');
    }
    const requestedStatus = input.status ?? existing.status;
    if (requestedStatus === 'DISPOSED' && !input.disposalReason && !existing.disposalReason) {
      throw new AppError(422, 'DISPOSAL_REASON_REQUIRED', 'Record why this asset is being disposed.');
    }

    try {
      const asset = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ rowVersion: number }>>`
          SELECT "rowVersion" FROM assets WHERE id = ${id}::uuid FOR UPDATE
        `;
        const currentVersion = locked[0]?.rowVersion;
        if (currentVersion === undefined) {
          throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
        }
        if (input.rowVersion !== currentVersion) {
          throw new AppError(409, 'STALE_ASSET', 'This asset changed since you opened it. Refresh and try again.');
        }
        const nextStatus = input.status ?? existing.status;
        const departmentChanged =
          input.departmentId !== undefined && input.departmentId !== existing.departmentId;
        const categoryChanged = input.categoryId !== undefined && input.categoryId !== existing.categoryId;
        if (departmentChanged && input.departmentId) {
          const department = await tx.department.findFirst({
            where: { id: input.departmentId, isActive: true },
            select: { id: true }
          });
          if (!department) {
            throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active department.');
          }
        }
        if (categoryChanged && input.categoryId) {
          const category = await tx.assetCategory.findFirst({
            where: { id: input.categoryId, isActive: true },
            select: { id: true }
          });
          if (!category) {
            throw new AppError(422, 'INVALID_CATEGORY', 'Choose an active asset category.');
          }
        }
        if (nextStatus === 'DISPOSED' || departmentChanged || categoryChanged) {
          const activeReservation = await tx.assetReservation.findFirst({
            where: {
              assetId: id,
              OR: [
                { status: 'APPROVED', endAt: { gt: new Date() } },
                { status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
              ]
            },
            select: { id: true }
          });
          if (activeReservation) {
            throw new AppError(
              409,
              'ACTIVE_RESERVATION',
              nextStatus === 'DISPOSED'
                ? 'Cancel or complete the active reservation before disposing of this asset.'
                : 'Cancel or complete the active reservation before changing this asset’s department or category.',
            );
          }
        }
        const updated = await tx.asset.update({
          where: { id },
          data: {
            name: input.name,
            categoryId: input.categoryId,
            departmentId: input.departmentId,
            building: input.building,
            room: input.room,
            locationNotes: input.locationNotes,
            status: nextStatus,
            purchaseDate: input.purchaseDate ? dateOnly(input.purchaseDate) : undefined,
            purchaseCost: input.purchaseCost !== undefined ? money(input.purchaseCost) : undefined,
            vendor: input.vendor,
            purchaseReference: input.purchaseReference,
            manufacturer: input.manufacturer,
            model: input.model,
            serialNumber: input.serialNumber,
            description: input.description,
            isBookable: nextStatus === 'DISPOSED' ? false : input.isBookable,
            disposedAt:
              nextStatus === 'DISPOSED'
                ? existing.status === 'DISPOSED'
                  ? existing.disposedAt
                  : new Date()
                : null,
            disposalReason:
              nextStatus === 'DISPOSED' ? input.disposalReason ?? existing.disposalReason : null,
            rowVersion: { increment: 1 }
          }
        });
        if (nextStatus !== existing.status) {
          await writeHistory(tx, {
            assetId: id,
            eventType: nextStatus === 'DISPOSED' ? 'DISPOSED' : existing.status === 'DISPOSED' ? 'RESTORED' : 'STATUS_CHANGED',
            actorUserId: user.id,
            fromStatus: existing.status,
            toStatus: nextStatus,
            departmentId: updated.departmentId,
            summary:
              nextStatus === 'DISPOSED'
                ? `Asset disposed: ${input.disposalReason ?? existing.disposalReason ?? 'No reason recorded'}`
                : `Status changed from ${existing.status} to ${nextStatus}`
          });
        }
        if (input.room !== undefined && input.room !== existing.room) {
          await writeHistory(tx, {
            assetId: id,
            eventType: 'LOCATION_CHANGED',
            actorUserId: user.id,
            departmentId: updated.departmentId,
            summary: `Location changed to ${updated.building ?? ''} ${updated.room}`.trim()
          });
        }
        if (
          input.name !== undefined ||
          input.categoryId !== undefined ||
          input.departmentId !== undefined ||
          input.serialNumber !== undefined
        ) {
          await writeHistory(tx, {
            assetId: id,
            eventType: 'DETAILS_UPDATED',
            actorUserId: user.id,
            departmentId: updated.departmentId,
            summary: 'Asset details updated'
          });
        }
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'ASSET_UPDATED',
          entityType: 'Asset',
          entityId: id,
          summary: `Asset ${updated.assetCode} updated`,
          metadata: { status: updated.status }
        });
        return updated;
      });
      res.json({ data: { asset } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'DUPLICATE_ASSET', 'That serial number already exists.');
      }
      throw error;
    }
  }),
);

assetRouter.get(
  '/assets/:id/history',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    await assetAccess(user.id, user.role, user.departmentId, id);
    const history = await prisma.assetHistory.findMany({
      where: { assetId: id },
      orderBy: { occurredAt: 'desc' },
      take: 200
    });
    const people = await usersByIds(history.map((event) => event.actorUserId));
    res.json({
      data: {
        history: history.map((event) => ({
          ...event,
          actor: event.actorUserId ? people.get(event.actorUserId) ?? null : null
        }))
      }
    });
  }),
);

assetRouter.get(
  '/assets/:id/qr',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const asset = await assetAccess(user.id, user.role, user.departmentId, id);
    const publicUrl = `${env.APP_ORIGIN}/a/${asset.publicToken}`;
    const color = { dark: '#111d33', light: '#ffffff' };
    if (req.query.format === 'png') {
      const png = await qrcode.toBuffer(publicUrl, { type: 'png', margin: 1, width: 320, color });
      res.type('image/png').send(png);
      return;
    }
    const svg = await qrcode.toString(publicUrl, {
      type: 'svg',
      margin: 1,
      width: 320,
      color
    });
    res.type('image/svg+xml').send(svg);
  }),
);

assetRouter.post(
  '/qr/labels',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(
      z.object({
        assetIds: z.array(z.string().uuid()).min(1).max(100),
        columns: z.number().int().min(1).max(6).default(3)
      }),
      req,
    );
    const assets = await prisma.asset.findMany({
      where: { id: { in: input.assetIds } },
      include: { department: true }
    });
    const allowed = assets.filter(
      (asset) =>
        user.role === 'ADMIN' ||
        (user.role === 'DEPARTMENT_HEAD' && asset.departmentId === user.departmentId),
    );
    if (allowed.length !== assets.length) {
      throw new AppError(403, 'FORBIDDEN', 'Some selected assets are outside your department.');
    }
    res.json({
      data: {
        columns: input.columns,
        items: allowed.map((asset) => ({
          id: asset.id,
          assetCode: asset.assetCode,
          name: asset.name,
          department: asset.department.name,
          publicUrl: `${env.APP_ORIGIN}/a/${asset.publicToken}`,
          qrUrl: `/api/assets/${asset.id}/qr`
        }))
      }
    });
  }),
);

assetRouter.get(
  '/assets/:id/printable-label',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const asset = await assetAccess(user.id, user.role, user.departmentId, id);
    const svg = await qrcode.toString(`${env.APP_ORIGIN}/a/${asset.publicToken}`, {
      type: 'svg',
      margin: 1,
      width: 240,
      color: { dark: '#111d33', light: '#ffffff' }
    });
    const assetCode = escapeHtml(asset.assetCode);
    const assetName = escapeHtml(asset.name);
    const departmentName = escapeHtml(asset.department.name);
    res.type('text/html').send(
      `<!doctype html><html><head><meta charset="utf-8"><title>${assetCode} label</title>` +
        `<style>body{font-family:Inter,Arial,sans-serif;margin:24px;color:#111d33}main{border:1px solid #cbd5e1;border-radius:16px;padding:20px;max-width:360px}h1{font-size:18px;margin:12px 0 4px}p{margin:4px 0;color:#475569;font-size:13px}</style>` +
        `</head><body><main>${svg}<h1>${assetCode}</h1><p>${assetName}</p><p>${departmentName}</p></main></body></html>`,
    );
  }),
);
