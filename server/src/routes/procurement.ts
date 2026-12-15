import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { nextAssetCode, newPublicToken } from '../lib/asset-code';
import { notify, notifyRoles, writeAudit, writeHistory } from '../lib/audit';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, param, requireUser } from '../lib/http';
import { settingEnabled } from '../lib/settings';
import { AppError } from '../utils/app-error';

export const procurementRouter = Router();

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const procurementCreateSchema = z.object({
  requestType: z.enum(['NEW_PURCHASE', 'REPLACEMENT']),
  departmentId: z.string().uuid().optional(),
  categoryId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(100),
  reason: z.string().trim().min(5).max(1000),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  estimatedCost: z.coerce.number().min(0).max(999_999_999.99).optional(),
  existingAssetId: z.string().uuid().optional()
});

function requestNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `PR-${date}-${suffix}`;
}

function canView(user: { id: string; role: string; departmentId: string | null }, request: { departmentId: string; requestedByUserId: string }) {
  return (
    user.role === 'ADMIN' ||
    (user.role === 'DEPARTMENT_HEAD' && request.departmentId === user.departmentId) ||
    (user.role === 'STAFF' && request.requestedByUserId === user.id)
  );
}

async function loadRequest(id: string) {
  const request = await prisma.procurementRequest.findUnique({ where: { id } });
  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Procurement request not found.');
  }
  return request;
}

procurementRouter.get(
  '/procurement',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const where: Prisma.ProcurementRequestWhereInput = {
      ...(status ? { status: status as never } : {})
    };
    if (user.role === 'DEPARTMENT_HEAD') {
      where.departmentId = user.departmentId ?? '__none__';
    } else if (user.role === 'STAFF') {
      where.requestedByUserId = user.id;
    }
    const requests = await prisma.procurementRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 250
    });
    const departments = await prisma.department.findMany({ select: { id: true, name: true, code: true } });
    const categories = await prisma.assetCategory.findMany({ select: { id: true, name: true, codePrefix: true } });
    const departmentMap = new Map(departments.map((department) => [department.id, department]));
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    res.json({
      data: {
        requests: requests.map((request) => ({
          ...request,
          department: departmentMap.get(request.departmentId) ?? null,
          category: categoryMap.get(request.categoryId) ?? null
        })),
        departments,
        categories
      }
    });
  }),
);

procurementRouter.get(
  '/procurement/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const request = await prisma.procurementRequest.findUnique({ where: { id } });
    if (!request) {
      throw new AppError(404, 'NOT_FOUND', 'Procurement request not found.');
    }
    if (!canView(user, request)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot view this request.');
    }
    const [assets, department, category] = await Promise.all([
      prisma.asset.findMany({
        where: { procurementRequestId: id },
        select: { id: true, assetCode: true, name: true, status: true }
      }),
      prisma.department.findUnique({ where: { id: request.departmentId } }),
      prisma.assetCategory.findUnique({ where: { id: request.categoryId } })
    ]);
    res.json({ data: { request, assets, department, category } });
  }),
);

procurementRouter.post(
  '/procurement',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(procurementCreateSchema, req);
    if (user.role === 'STAFF' && !(await settingEnabled('allowStaffProcurement'))) {
      throw new AppError(403, 'STAFF_PROCUREMENT_DISABLED', 'Staff procurement requests are currently disabled.');
    }
    const departmentId =
      user.role === 'ADMIN' ? input.departmentId : user.departmentId;
    if (!departmentId) {
      throw new AppError(422, 'DEPARTMENT_REQUIRED', 'Choose a department for this request.');
    }
    const [department, category] = await Promise.all([
      prisma.department.findFirst({ where: { id: departmentId, isActive: true } }),
      prisma.assetCategory.findFirst({ where: { id: input.categoryId, isActive: true } })
    ]);
    if (!department || !category) {
      throw new AppError(422, 'INVALID_REFERENCE', 'Choose an active department and category.');
    }
    if (input.existingAssetId) {
      const existing = await prisma.asset.findUnique({ where: { id: input.existingAssetId } });
      if (!existing || existing.departmentId !== departmentId) {
        throw new AppError(422, 'INVALID_ASSET', 'The replacement asset must belong to the same department.');
      }
    }
    const request = await prisma.$transaction(async (tx) => {
      const created = await tx.procurementRequest.create({
        data: {
          requestNumber: requestNumber(),
          requestType: input.requestType,
          departmentId,
          requestedByUserId: user.id,
          categoryId: input.categoryId,
          quantity: input.quantity,
          reason: input.reason,
          priority: input.priority,
          estimatedCost: input.estimatedCost !== undefined ? new Prisma.Decimal(input.estimatedCost.toFixed(2)) : null,
          existingAssetId: input.existingAssetId
        }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PROCUREMENT_REQUESTED',
        entityType: 'ProcurementRequest',
        entityId: created.id,
        summary: `${created.requestNumber} submitted for ${department.name}`
      });
      await notifyRoles(tx, ['ADMIN'], {
        type: 'PROCUREMENT',
        title: 'Procurement request submitted',
        body: `${created.requestNumber}: ${reasonLabel(created.reason)}`,
        linkUrl: '/procurement',
        dedupeKey: `procurement-submit:${created.id}:admin`
      });
      if (departmentId) {
        const heads = await tx.user.findMany({
          where: { departmentId, role: 'DEPARTMENT_HEAD', accountStatus: 'ACTIVE' },
          select: { id: true }
        });
        await Promise.all(
          heads.map((head) =>
            notify(tx, {
              userId: head.id,
              type: 'PROCUREMENT',
              title: 'Procurement request needs review',
              body: `${created.requestNumber}: ${reasonLabel(created.reason)}`,
              linkUrl: '/procurement',
              dedupeKey: `procurement-submit:${created.id}:head:${head.id}`
            }),
          ),
        );
      }
      return created;
    });
    res.status(201).json({ data: { request } });
  }),
);

function reasonLabel(reason: string): string {
  return reason.length > 90 ? `${reason.slice(0, 90)}…` : reason;
}

procurementRouter.post(
  '/procurement/:id/department-review',
  requireAuth,
  requireRole('DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(
      z.object({ decision: z.enum(['APPROVE', 'REJECT']), note: z.string().trim().max(1000).optional() }),
      req,
    );
    const request = await loadRequest(id);
    if (request.departmentId !== user.departmentId) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot review this request.');
    }
    if (request.requestedByUserId === user.id) {
      throw new AppError(403, 'SELF_APPROVAL', 'Another department head must review your request.');
    }
    if (request.status !== 'SUBMITTED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only submitted requests can be reviewed.');
    }
    const status = input.decision === 'APPROVE' ? 'DEPARTMENT_APPROVED' : 'REJECTED';
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.procurementRequest.updateMany({
        where: { id, status: 'SUBMITTED' },
        data: {
          status,
          departmentReviewedByUserId: user.id,
          departmentReviewedAt: new Date(),
          departmentReviewNote: input.note,
          adminReviewNote: input.decision === 'REJECT' ? input.note : undefined
        }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'Only submitted requests can be reviewed.');
      }
      const result = await tx.procurementRequest.findUniqueOrThrow({ where: { id } });
      await notify(tx, {
        userId: request.requestedByUserId,
        type: 'PROCUREMENT',
        title: `Procurement ${input.decision === 'APPROVE' ? 'approved by department' : 'rejected'}`,
        body: `${request.requestNumber}: ${input.note ?? (input.decision === 'APPROVE' ? 'Ready for administrator review.' : 'Rejected.')}`,
        linkUrl: '/procurement'
      });
      if (input.decision === 'APPROVE') {
        await notifyRoles(tx, ['ADMIN'], {
          type: 'PROCUREMENT',
          title: 'Procurement ready for final approval',
          body: `${request.requestNumber} is ready for administrator review.`,
          linkUrl: '/procurement',
          dedupeKey: `procurement-head-approved:${id}`
        });
      }
      await writeAudit(tx, {
        actorUserId: user.id,
        action: input.decision === 'APPROVE' ? 'PROCUREMENT_DEPARTMENT_APPROVED' : 'PROCUREMENT_DEPARTMENT_REJECTED',
        entityType: 'ProcurementRequest',
        entityId: id,
        summary: `${request.requestNumber} ${input.decision === 'APPROVE' ? 'department approved' : 'department rejected'}`,
        metadata: { note: input.note ?? null }
      });
      return result;
    });
    res.json({ data: { request: updated } });
  }),
);

procurementRouter.post(
  '/procurement/:id/final-review',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(
      z.object({ decision: z.enum(['APPROVE', 'REJECT']), note: z.string().trim().max(1000).optional() }),
      req,
    );
    const request = await loadRequest(id);
    if (!['DEPARTMENT_APPROVED', 'ADMIN_REVIEW'].includes(request.status)) {
      throw new AppError(409, 'INVALID_STATUS', 'This request is not awaiting final approval.');
    }
    if (request.requestedByUserId === user.id && input.decision === 'APPROVE') {
      throw new AppError(403, 'SELF_APPROVAL', 'Another administrator must approve your request.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.procurementRequest.updateMany({
        where: { id, status: { in: ['DEPARTMENT_APPROVED', 'ADMIN_REVIEW'] } },
        data: {
          status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          adminReviewedByUserId: user.id,
          adminReviewedAt: new Date(),
          adminReviewNote: input.note
        }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This request is not awaiting final approval.');
      }
      const result = await tx.procurementRequest.findUniqueOrThrow({ where: { id } });
      await notify(tx, {
        userId: request.requestedByUserId,
        type: 'PROCUREMENT',
        title: input.decision === 'APPROVE' ? 'Procurement approved' : 'Procurement rejected',
        body: `${request.requestNumber}: ${input.note ?? (input.decision === 'APPROVE' ? 'Approved.' : 'Rejected.')}`,
        linkUrl: '/procurement'
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: input.decision === 'APPROVE' ? 'PROCUREMENT_APPROVED' : 'PROCUREMENT_REJECTED',
        entityType: 'ProcurementRequest',
        entityId: id,
        summary: `${request.requestNumber} ${input.decision === 'APPROVE' ? 'approved' : 'rejected'}`,
        metadata: { note: input.note ?? null }
      });
      return result;
    });
    res.json({ data: { request: updated } });
  }),
);

procurementRouter.post(
  '/procurement/:id/order',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(z.object({ note: z.string().trim().max(1000).optional() }), req);
    const request = await loadRequest(id);
    if (request.status !== 'APPROVED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only approved requests can be ordered.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.procurementRequest.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'ORDERED', orderedAt: new Date(), adminReviewNote: input.note ?? request.adminReviewNote }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'Only approved requests can be ordered.');
      }
      const result = await tx.procurementRequest.findUniqueOrThrow({ where: { id } });
      await notify(tx, {
        userId: request.requestedByUserId,
        type: 'PROCUREMENT',
        title: 'Procurement ordered',
        body: `${request.requestNumber} has been marked as ordered.`,
        linkUrl: '/procurement'
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PROCUREMENT_ORDERED',
        entityType: 'ProcurementRequest',
        entityId: id,
        summary: `${request.requestNumber} ordered`
      });
      return result;
    });
    res.json({ data: { request: updated } });
  }),
);

procurementRouter.post(
  '/procurement/:id/receive',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(
      z.object({
        assetName: z.string().trim().min(2).max(160),
        building: z.string().trim().max(120).optional(),
        room: z.string().trim().min(1).max(80),
        purchaseDate: isoDateString,
        unitCost: z.coerce.number().min(0).max(999_999_999.99),
        vendor: z.string().trim().max(120).optional(),
        note: z.string().trim().max(1000).optional()
      }),
      req,
    );
    const request = await loadRequest(id);
    if (request.status !== 'ORDERED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only ordered requests can be received.');
    }
    const [department, category] = await Promise.all([
      prisma.department.findFirst({ where: { id: request.departmentId, isActive: true } }),
      prisma.assetCategory.findFirst({ where: { id: request.categoryId, isActive: true } })
    ]);
    if (!department || !category) {
      throw new AppError(422, 'INVALID_REFERENCE', 'The department or category is no longer active.');
    }
    const assets = await prisma.$transaction(async (tx) => {
      const claimed = await tx.procurementRequest.updateMany({
        where: { id, status: 'ORDERED' },
        data: { status: 'RECEIVED', receivedAt: new Date(), adminReviewNote: input.note ?? request.adminReviewNote }
      });
      if (claimed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'Only ordered requests can be received.');
      }
      const created: Array<{ id: string; assetCode: string; name: string }> = [];
      for (let index = 0; index < request.quantity; index += 1) {
        const assetCode = await nextAssetCode(tx, {
          departmentId: department.id,
          categoryId: category.id,
          departmentCode: department.code,
          categoryPrefix: category.codePrefix
        });
        const name =
          request.quantity === 1 ? input.assetName : `${input.assetName} ${index + 1}`;
        const asset = await tx.asset.create({
          data: {
            assetCode,
            publicToken: newPublicToken(),
            name,
            categoryId: category.id,
            departmentId: department.id,
            building: input.building,
            room: input.room,
            purchaseDate: new Date(`${input.purchaseDate}T00:00:00.000Z`),
            purchaseCost: new Prisma.Decimal(input.unitCost.toFixed(2)),
            vendor: input.vendor,
            procurementRequestId: id,
            createdByUserId: user.id
          }
        });
        await writeHistory(tx, {
          assetId: asset.id,
          eventType: 'REGISTERED',
          actorUserId: user.id,
          toStatus: asset.status,
          departmentId: department.id,
          summary: `Received against ${request.requestNumber}`
        });
        created.push({ id: asset.id, assetCode: asset.assetCode, name: asset.name });
      }
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PROCUREMENT_RECEIVED',
        entityType: 'ProcurementRequest',
        entityId: id,
        summary: `${request.requestNumber} received with ${created.length} asset(s)`,
        metadata: { assetIds: created.map((asset) => asset.id) }
      });
      await notify(tx, {
        userId: request.requestedByUserId,
        type: 'PROCUREMENT',
        title: 'Procurement received',
        body: `${request.requestNumber} has been received and registered.`,
        linkUrl: '/procurement'
      });
      return created;
    });
    res.json({ data: { assets, status: 'RECEIVED' } });
  }),
);

procurementRouter.post(
  '/procurement/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const request = await loadRequest(id);
    if (!canView(user, request)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel this request.');
    }
    if (user.role === 'STAFF' && request.requestedByUserId !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel this request.');
    }
    if (['RECEIVED', 'REJECTED', 'CANCELLED'].includes(request.status)) {
      throw new AppError(409, 'INVALID_STATUS', 'This request can no longer be cancelled.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.procurementRequest.updateMany({
        where: { id, status: { notIn: ['RECEIVED', 'REJECTED', 'CANCELLED'] } },
        data: { status: 'CANCELLED' }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This request can no longer be cancelled.');
      }
      const result = await tx.procurementRequest.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'PROCUREMENT_CANCELLED',
        entityType: 'ProcurementRequest',
        entityId: id,
        summary: `${request.requestNumber} cancelled`
      });
      if (request.requestedByUserId !== user.id) {
        await notify(tx, {
          userId: request.requestedByUserId,
          type: 'PROCUREMENT',
          title: 'Procurement request cancelled',
          body: `${request.requestNumber} was cancelled.`,
          linkUrl: '/procurement'
        });
      }
      return result;
    });
    res.json({ data: { request: updated } });
  }),
);
