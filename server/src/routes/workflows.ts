import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { assignmentCreateSchema, transferRequestSchema } from '@campustrack/shared';
import { prisma } from '../lib/prisma';
import { notify, notifyDepartment, notifyRoles, writeAudit, writeHistory } from '../lib/audit';
import {
  asyncHandler,
  body,
  param,
  requireUser
} from '../lib/http';
import { requireAuth, requireRole } from '../lib/auth';
import { AppError } from '../utils/app-error';

export const workflowRouter = Router();

async function loadAssetForWorkflow(assetId: string) {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      assignments: { where: { endedAt: null }, orderBy: { assignedAt: 'desc' }, take: 1 },
      department: true
    }
  });
  if (!asset) {
    throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
  }
  return asset;
}

function canManageAsset(
  user: { id: string; role: string; departmentId: string | null },
  asset: { departmentId: string },
) {
  return (
    user.role === 'ADMIN' ||
    (user.role === 'DEPARTMENT_HEAD' && user.departmentId === asset.departmentId)
  );
}

workflowRouter.get(
  '/assignments',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const where: Prisma.AssetAssignmentWhereInput = {};
    if (user.role === 'DEPARTMENT_HEAD') {
      where.departmentId = user.departmentId ?? '__none__';
    } else if (user.role === 'STAFF') {
      where.assignedToUserId = user.id;
    }
    const assignments = await prisma.assetAssignment.findMany({
      where,
      orderBy: { assignedAt: 'desc' },
      take: 200,
      include: {
        asset: {
          select: {
            id: true,
            assetCode: true,
            name: true,
            status: true,
            department: { select: { name: true, code: true } }
          }
        }
      }
    });
    const ids = [...new Set(assignments.flatMap((assignment) => [assignment.assignedToUserId, assignment.assignedByUserId]))];
    const users = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true, email: true, employeeId: true }
    });
    const map = new Map(users.map((person) => [person.id, person]));
    res.json({
      data: {
        assignments: assignments.map((assignment) => ({
          ...assignment,
          assignedTo: map.get(assignment.assignedToUserId) ?? null,
          assignedBy: map.get(assignment.assignedByUserId) ?? null
        }))
      }
    });
  }),
);

workflowRouter.post(
  '/assets/:id/assign',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetId = param(req, 'id');
    const input = body(assignmentCreateSchema, req);
    const asset = await loadAssetForWorkflow(assetId);
    if (!canManageAsset(user, asset)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot assign this asset.');
    }
    if (asset.status === 'DISPOSED') {
      throw new AppError(409, 'ASSET_DISPOSED', 'A disposed asset cannot be assigned.');
    }
    if (asset.status === 'UNDER_REPAIR') {
      throw new AppError(409, 'ASSET_REPAIR', 'An asset under repair cannot be assigned.');
    }
    const assignee = await prisma.user.findUnique({ where: { id: input.assignedToUserId } });
    if (!assignee || assignee.accountStatus !== 'ACTIVE') {
      throw new AppError(422, 'INACTIVE_USER', 'Choose an active user.');
    }
    if (assignee.departmentId !== asset.departmentId) {
      throw new AppError(422, 'DEPARTMENT_MISMATCH', 'Assets can be assigned only within their department.');
    }
    if (asset.assignments.length > 0) {
      throw new AppError(409, 'ALREADY_ASSIGNED', 'Return the asset before assigning it again.');
    }

    try {
      const assignment = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM assets WHERE id = ${assetId}::uuid FOR UPDATE`;
        const lockedAsset = await tx.asset.findUnique({
          where: { id: assetId },
          select: { status: true, departmentId: true }
        });
        if (!lockedAsset) {
          throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
        }
        if (lockedAsset.status === 'DISPOSED') {
          throw new AppError(409, 'ASSET_DISPOSED', 'A disposed asset cannot be assigned.');
        }
        if (lockedAsset.status === 'UNDER_REPAIR') {
          throw new AppError(409, 'ASSET_REPAIR', 'An asset under repair cannot be assigned.');
        }
        if (assignee.departmentId !== lockedAsset.departmentId) {
          throw new AppError(422, 'DEPARTMENT_MISMATCH', 'Assets can be assigned only within their department.');
        }
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${assignee.id}::uuid FOR SHARE`;
        const lockedAssignee = await tx.user.findUnique({
          where: { id: assignee.id },
          select: { id: true, accountStatus: true, departmentId: true }
        });
        if (!lockedAssignee || lockedAssignee.accountStatus !== 'ACTIVE') {
          throw new AppError(422, 'INACTIVE_USER', 'Choose an active user.');
        }
        if (lockedAssignee.departmentId !== lockedAsset.departmentId) {
          throw new AppError(422, 'DEPARTMENT_MISMATCH', 'Assets can be assigned only within their department.');
        }
        const current = await tx.assetAssignment.findFirst({ where: { assetId, endedAt: null } });
        if (current) {
          throw new AppError(409, 'ALREADY_ASSIGNED', 'This asset already has a holder.');
        }
        const activeReservation = await tx.assetReservation.findFirst({
          where: {
            assetId,
            OR: [
              { status: 'APPROVED', endAt: { gt: new Date() } },
              { status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
            ]
          }
        });
        if (activeReservation) {
          throw new AppError(409, 'RESERVED', 'This asset has an active or upcoming reservation.');
        }
        const created = await tx.assetAssignment.create({
          data: {
            assetId,
            departmentId: lockedAsset.departmentId,
            assignedToUserId: lockedAssignee.id,
            assignedByUserId: user.id,
            purposeNotes: input.notes
          }
        });
        await tx.asset.update({
          where: { id: assetId },
          data: { status: 'IN_USE', rowVersion: { increment: 1 } }
        });
        await writeHistory(tx, {
          assetId,
          eventType: 'ASSIGNED',
          actorUserId: user.id,
          fromStatus: lockedAsset.status,
          toStatus: 'IN_USE',
          departmentId: lockedAsset.departmentId,
          assignedToUserId: assignee.id,
          summary: `Assigned to ${assignee.fullName}`
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'ASSET_ASSIGNED',
          entityType: 'Asset',
          entityId: assetId,
          summary: `${asset.assetCode} assigned to ${assignee.fullName}`
        });
        await notify(tx, {
          userId: assignee.id,
          type: 'ASSET_ASSIGNED',
          title: 'Asset allotted to you',
          body: `${asset.name} (${asset.assetCode}) has been allotted to you.`,
          linkUrl: `/assets/${assetId}`
        });
        return created;
      });
      res.status(201).json({ data: { assignment } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'ALREADY_ASSIGNED', 'This asset already has a holder.');
      }
      throw error;
    }
  }),
);

workflowRouter.post(
  '/assignments/:id/confirm',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const assignment = await prisma.assetAssignment.findUnique({ where: { id } });
    if (!assignment) {
      throw new AppError(404, 'NOT_FOUND', 'Assignment not found.');
    }
    if (
      user.role !== 'ADMIN' &&
      user.id !== assignment.assignedToUserId &&
      !(user.role === 'DEPARTMENT_HEAD' && user.departmentId === assignment.departmentId)
    ) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot confirm this handover.');
    }
    if (assignment.endedAt) {
      throw new AppError(409, 'ASSIGNMENT_ENDED', 'This assignment is no longer active.');
    }
    if (assignment.handoverConfirmedAt) {
      throw new AppError(409, 'ALREADY_CONFIRMED', 'This handover has already been confirmed.');
    }
    const checklist = body(
      z.object({ checklist: z.record(z.string(), z.boolean()).optional(), note: z.string().max(500).optional() }),
      req,
    );
    const updated = await prisma.$transaction(async (tx) => {
      const confirmed = await tx.assetAssignment.updateMany({
        where: { id, endedAt: null, handoverConfirmedAt: null },
        data: {
          handoverConfirmedAt: new Date(),
          handoverConfirmedByUserId: user.id,
          handoverChecklist: checklist.checklist ?? { received: true },
          returnCondition: checklist.note ?? assignment.returnCondition
        }
      });
      if (confirmed.count !== 1) {
        const fresh = await tx.assetAssignment.findUnique({ where: { id } });
        if (!fresh || fresh.endedAt) {
          throw new AppError(409, 'ASSIGNMENT_ENDED', 'This assignment is no longer active.');
        }
        throw new AppError(409, 'ALREADY_CONFIRMED', 'This handover has already been confirmed.');
      }
      const result = await tx.assetAssignment.findUniqueOrThrow({ where: { id } });
      await writeHistory(tx, {
        assetId: assignment.assetId,
        eventType: 'ASSIGNED',
        actorUserId: user.id,
        departmentId: assignment.departmentId,
        assignedToUserId: assignment.assignedToUserId,
        summary: 'Handover confirmed by receiver'
      });
      return result;
    });
    res.json({ data: { assignment: updated } });
  }),
);

workflowRouter.post(
  '/assets/:id/return',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const assetId = param(req, 'id');
    const input = body(
      z.object({
        condition: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(500).optional()
      }),
      req,
    );
    const asset = await loadAssetForWorkflow(assetId);
    if (!canManageAsset(user, asset)) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot return this asset.');
    }
    if (asset.assignments.length === 0) {
      throw new AppError(409, 'NOT_ASSIGNED', 'This asset is already in store.');
    }
    const current = asset.assignments[0];
    if (!current) {
      throw new AppError(409, 'NOT_ASSIGNED', 'This asset is already in store.');
    }
    const assignment = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM assets WHERE id = ${assetId}::uuid FOR UPDATE`;
      const active = await tx.assetAssignment.findFirst({
        where: { assetId, endedAt: null },
        orderBy: { assignedAt: 'desc' }
      });
      if (!active || active.id !== current.id) {
        throw new AppError(409, 'ASSIGNMENT_CHANGED', 'This assignment changed while you were working. Refresh and try again.');
      }
      const returned = await tx.assetAssignment.update({
        where: { id: active.id },
        data: {
          endedAt: new Date(),
          endReason: 'RETURNED',
          returnCondition: input.condition,
          purposeNotes: input.notes ?? active.purposeNotes
        }
      });
      await tx.asset.update({
        where: { id: assetId },
        data: { status: 'IN_STORE', rowVersion: { increment: 1 } }
      });
      await writeHistory(tx, {
        assetId,
        eventType: 'RETURNED',
        actorUserId: user.id,
        fromStatus: asset.status,
        toStatus: 'IN_STORE',
        departmentId: asset.departmentId,
        assignedToUserId: current.assignedToUserId,
        summary: `Returned by ${current.assignedToUserId === user.id ? 'holder' : 'department'}${input.condition ? ` — ${input.condition}` : ''}`
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'ASSET_RETURNED',
        entityType: 'Asset',
        entityId: assetId,
        summary: `${asset.assetCode} returned to store`
      });
      await notify(tx, {
        userId: current.assignedToUserId,
        type: 'ASSET_ASSIGNED',
        title: 'Asset returned',
        body: `${asset.name} (${asset.assetCode}) has been returned to store.`,
        linkUrl: `/assets/${assetId}`
      });
      return returned;
    });
    res.json({ data: { assignment } });
  }),
);

const transferDecisionSchema = z.object({ note: z.string().trim().max(500).optional() });

async function transferPeople(transferIds: string[]) {
  const transfers = await prisma.assetTransferRequest.findMany({
    where: { id: { in: transferIds } },
    include: { asset: { select: { id: true, assetCode: true, name: true, department: { select: { name: true } } } } }
  });
  const ids = transfers.flatMap((transfer) => [
    transfer.requestedByUserId,
    transfer.currentHolderUserId,
    transfer.targetUserId,
    transfer.reviewedByUserId
  ]);
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(ids.filter((id): id is string => Boolean(id)))] } },
    select: { id: true, fullName: true, email: true, employeeId: true, departmentId: true }
  });
  const map = new Map(people.map((person) => [person.id, person]));
  return { transfers, map };
}

workflowRouter.get(
  '/transfers',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const where: Prisma.AssetTransferRequestWhereInput = {};
    if (user.role === 'STAFF') {
      where.OR = [{ requestedByUserId: user.id }, { targetUserId: user.id }];
    } else if (user.role === 'DEPARTMENT_HEAD') {
      where.OR = [
        { targetDepartmentId: user.departmentId ?? '__none__' },
        { asset: { departmentId: user.departmentId ?? '__none__' } }
      ];
    }
    const transfers = await prisma.assetTransferRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200
    });
    const { map } = await transferPeople(transfers.map((transfer) => transfer.id));
    const hydrated = await prisma.assetTransferRequest.findMany({
      where: { id: { in: transfers.map((transfer) => transfer.id) } },
      include: { asset: { select: { id: true, assetCode: true, name: true, department: { select: { name: true } } } } }
    });
    res.json({
      data: {
        transfers: hydrated.map((transfer) => ({
          ...transfer,
          requester: map.get(transfer.requestedByUserId) ?? null,
          currentHolder: transfer.currentHolderUserId ? map.get(transfer.currentHolderUserId) ?? null : null,
          targetUser: transfer.targetUserId ? map.get(transfer.targetUserId) ?? null : null
        }))
      }
    });
  }),
);

workflowRouter.post(
  '/transfers',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(transferRequestSchema, req);
    const asset = await loadAssetForWorkflow(input.assetId);
    if (asset.status === 'DISPOSED') {
      throw new AppError(409, 'ASSET_DISPOSED', 'A disposed asset cannot be transferred.');
    }
    const current = asset.assignments[0];
    if (!current) {
      throw new AppError(409, 'NOT_ASSIGNED', 'Only assigned assets can be transferred.');
    }
    if (user.role === 'STAFF' && current.assignedToUserId !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'You can request a transfer only for an asset allotted to you.');
    }
    if (user.role === 'DEPARTMENT_HEAD' && asset.departmentId !== user.departmentId) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'This asset is outside your department.');
    }
    if (input.targetUserId) {
      const target = await prisma.user.findUnique({
        where: { id: input.targetUserId },
        include: { department: { select: { isActive: true } } }
      });
      if (!target || target.accountStatus !== 'ACTIVE') {
        throw new AppError(422, 'INACTIVE_USER', 'Choose an active receiving user.');
      }
      if (target.role === 'ADMIN' || !target.departmentId || !target.department?.isActive) {
        throw new AppError(422, 'INVALID_USER', 'Choose an active department member as the receiving user.');
      }
      if (target.id === current.assignedToUserId) {
        throw new AppError(422, 'SELF_TRANSFER', 'The receiving user is already the holder.');
      }
      if (input.targetDepartmentId && target.departmentId !== input.targetDepartmentId) {
        throw new AppError(422, 'DEPARTMENT_MISMATCH', 'The receiving user is not in the selected department.');
      }
      if (user.role !== 'ADMIN' && target.departmentId !== asset.departmentId) {
        throw new AppError(403, 'DEPARTMENT_SCOPE', 'Department transfers must stay within your department.');
      }
    }
    if (input.targetDepartmentId) {
      if (user.role !== 'ADMIN' && input.targetDepartmentId !== asset.departmentId) {
        throw new AppError(403, 'DEPARTMENT_SCOPE', 'Department transfers must stay within your department.');
      }
      const department = await prisma.department.findFirst({ where: { id: input.targetDepartmentId, isActive: true } });
      if (!department) {
        throw new AppError(422, 'INVALID_DEPARTMENT', 'Choose an active receiving department.');
      }
    }
    const activeReservation = await prisma.assetReservation.findFirst({
      where: {
        assetId: asset.id,
        OR: [
          { status: 'APPROVED', endAt: { gt: new Date() } },
          { status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
        ]
      },
      select: { id: true }
    });
    if (activeReservation) {
      throw new AppError(409, 'RESERVED', 'This asset has an active or upcoming reservation.');
    }
    try {
      const transfer = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM assets WHERE id = ${asset.id}::uuid FOR UPDATE`;
        const assetNow = await tx.asset.findUnique({
          where: { id: asset.id },
          select: { status: true, departmentId: true }
        });
        if (!assetNow) {
          throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
        }
        if (assetNow.status === 'DISPOSED') {
          throw new AppError(409, 'ASSET_DISPOSED', 'A disposed asset cannot be transferred.');
        }
        if (
          user.role === 'DEPARTMENT_HEAD' &&
          assetNow.departmentId !== user.departmentId
        ) {
          throw new AppError(403, 'DEPARTMENT_SCOPE', 'This asset is outside your department.');
        }
        const currentNow = await tx.assetAssignment.findFirst({
          where: { assetId: asset.id, endedAt: null },
          orderBy: { assignedAt: 'desc' }
        });
        if (!currentNow || currentNow.id !== current.id) {
          throw new AppError(409, 'ASSIGNMENT_CHANGED', 'The asset holder changed while you were working. Refresh and try again.');
        }
        const reservedNow = await tx.assetReservation.findFirst({
          where: {
            assetId: asset.id,
            OR: [
              { status: 'APPROVED', endAt: { gt: new Date() } },
              { status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
            ]
          },
          select: { id: true }
        });
        if (reservedNow) {
          throw new AppError(409, 'RESERVED', 'This asset has an active or upcoming reservation.');
        }
        const pending = await tx.assetTransferRequest.findFirst({
          where: { assetId: asset.id, status: 'REQUESTED' }
        });
        if (pending) {
          throw new AppError(409, 'TRANSFER_PENDING', 'A transfer request is already open for this asset.');
        }
        const created = await tx.assetTransferRequest.create({
          data: {
            assetId: asset.id,
            requestedByUserId: user.id,
            currentHolderUserId: currentNow.assignedToUserId,
            targetUserId: input.targetUserId,
            targetDepartmentId: input.targetDepartmentId,
            reason: input.reason
          }
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'TRANSFER_REQUESTED',
          entityType: 'AssetTransferRequest',
          entityId: created.id,
          summary: `Transfer requested for ${asset.assetCode}`,
          metadata: { reason: input.reason }
        });
        await notifyRoles(tx, ['ADMIN'], {
          type: 'TRANSFER',
          title: 'Transfer request pending',
          body: `${asset.name} (${asset.assetCode}) has a transfer request awaiting approval.`,
          linkUrl: '/transfers',
          dedupeKey: `transfer:${created.id}:admin`
        });
        await notifyDepartment(tx, asset.departmentId, {
          type: 'TRANSFER',
          title: 'Transfer request submitted',
          body: `A transfer request was submitted for ${asset.name} (${asset.assetCode}).`,
          linkUrl: '/transfers',
          dedupeKey: `transfer:${created.id}:department`
        });
        return created;
      });
      res.status(201).json({ data: { transfer } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'TRANSFER_PENDING', 'A transfer request is already open for this asset.');
      }
      throw error;
    }
  }),
);

workflowRouter.post(
  '/transfers/:id/approve',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(transferDecisionSchema, req);
    const transfer = await prisma.assetTransferRequest.findUnique({ where: { id } });
    if (!transfer) {
      throw new AppError(404, 'NOT_FOUND', 'Transfer request not found.');
    }
    if (transfer.status !== 'REQUESTED') {
      throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
    }
    const asset = await loadAssetForWorkflow(transfer.assetId);
    const current = asset.assignments[0];
    if (!current) {
      throw new AppError(409, 'NOT_ASSIGNED', 'The asset no longer has a holder.');
    }
    if (
      user.role === 'DEPARTMENT_HEAD' &&
      (user.departmentId !== asset.departmentId ||
        (transfer.targetDepartmentId !== null && user.departmentId !== transfer.targetDepartmentId))
    ) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot approve this transfer.');
    }
    let targetUser: {
      id: string;
      fullName: string;
      departmentId: string | null;
      accountStatus: string;
      role: string;
      department: { isActive: boolean } | null;
    } | null = null;
    if (transfer.targetUserId) {
      targetUser = await prisma.user.findUnique({
        where: { id: transfer.targetUserId },
        select: {
          id: true,
          fullName: true,
          departmentId: true,
          accountStatus: true,
          role: true,
          department: { select: { isActive: true } }
        }
      });
      if (!targetUser) {
        throw new AppError(422, 'INVALID_USER', 'The receiving user no longer exists.');
      }
      if (targetUser.accountStatus !== 'ACTIVE') {
        throw new AppError(422, 'INACTIVE_USER', 'The receiving user is not active.');
      }
      if (
        targetUser.role === 'ADMIN' ||
        !targetUser.departmentId ||
        !targetUser.department?.isActive
      ) {
        throw new AppError(422, 'INVALID_USER', 'The receiving user is not an active department member.');
      }
      if (
        user.role === 'DEPARTMENT_HEAD' &&
        targetUser.departmentId !== user.departmentId
      ) {
        throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot approve a transfer outside your department.');
      }
    }

    const completed = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM assets WHERE id = ${transfer.assetId}::uuid FOR UPDATE`;
      const lockedAsset = await tx.asset.findUnique({
        where: { id: transfer.assetId },
        select: { departmentId: true }
      });
      if (!lockedAsset) {
        throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
      }
      if (
        user.role === 'DEPARTMENT_HEAD' &&
        (user.departmentId !== lockedAsset.departmentId ||
          (transfer.targetDepartmentId !== null && user.departmentId !== transfer.targetDepartmentId))
      ) {
        throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot approve this transfer.');
      }
      const fresh = await tx.assetTransferRequest.findUnique({ where: { id } });
      if (!fresh || fresh.status !== 'REQUESTED') {
        throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
      }
      if (transfer.targetUserId) {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${transfer.targetUserId}::uuid FOR SHARE`;
        const currentTarget = await tx.user.findUnique({
          where: { id: transfer.targetUserId },
          select: {
            id: true,
            fullName: true,
            departmentId: true,
            accountStatus: true,
            role: true,
            department: { select: { isActive: true } }
          }
        });
        if (!currentTarget) {
          throw new AppError(422, 'INVALID_USER', 'The receiving user no longer exists.');
        }
        if (currentTarget.accountStatus !== 'ACTIVE') {
          throw new AppError(422, 'INACTIVE_USER', 'The receiving user is not active.');
        }
        if (
          currentTarget.role === 'ADMIN' ||
          !currentTarget.departmentId ||
          !currentTarget.department?.isActive
        ) {
          throw new AppError(422, 'INVALID_USER', 'The receiving user is not an active department member.');
        }
        if (fresh.targetDepartmentId && currentTarget.departmentId !== fresh.targetDepartmentId) {
          throw new AppError(422, 'DEPARTMENT_MISMATCH', 'The receiving user is no longer in the requested department.');
        }
        if (
          user.role === 'DEPARTMENT_HEAD' &&
          currentTarget.departmentId !== user.departmentId
        ) {
          throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot approve a transfer outside your department.');
        }
        targetUser = currentTarget;
      }
      const activeAssignment = await tx.assetAssignment.findFirst({
        where: { assetId: transfer.assetId, endedAt: null }
      });
      if (!activeAssignment) {
        throw new AppError(409, 'NOT_ASSIGNED', 'The asset no longer has a holder.');
      }
      if (activeAssignment.assignedToUserId !== transfer.currentHolderUserId) {
        throw new AppError(409, 'TRANSFER_STALE', 'The asset holder changed after this request was submitted.');
      }
      const activeReservation = await tx.assetReservation.findFirst({
        where: {
          assetId: transfer.assetId,
          OR: [
            { status: 'APPROVED', endAt: { gt: new Date() } },
            { status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
          ]
        }
      });
      if (activeReservation) {
        throw new AppError(409, 'RESERVED', 'This asset has an active or upcoming reservation.');
      }
      const targetDepartmentId = targetUser?.departmentId ?? transfer.targetDepartmentId ?? asset.departmentId;
      const targetDepartment = await tx.department.findUnique({
        where: { id: targetDepartmentId },
        select: { name: true, isActive: true }
      });
      if (!targetDepartment?.isActive) {
        throw new AppError(422, 'INVALID_DEPARTMENT', 'The receiving department is no longer active.');
      }
      await tx.assetAssignment.update({
        where: { id: activeAssignment.id },
        data: { endedAt: new Date(), endReason: 'TRANSFERRED' }
      });
      let resultingAssignmentId: string | null = null;
      if (targetUser) {
        const assignment = await tx.assetAssignment.create({
          data: {
            assetId: transfer.assetId,
            departmentId: targetDepartmentId,
            assignedToUserId: targetUser.id,
            assignedByUserId: user.id,
            purposeNotes: `Transfer approved: ${transfer.reason}`
          }
        });
        resultingAssignmentId = assignment.id;
      }
      await tx.asset.update({
        where: { id: transfer.assetId },
        data: {
          departmentId: targetDepartmentId,
          status: targetUser ? 'IN_USE' : 'IN_STORE',
          rowVersion: { increment: 1 }
        }
      });
      const updated = await tx.assetTransferRequest.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          reviewedByUserId: user.id,
          reviewedAt: new Date(),
          decisionNote: input.note,
          resultingAssignmentId
        }
      });
      const receivingDepartment = targetUser ? null : targetDepartment;
      await writeHistory(tx, {
        assetId: transfer.assetId,
        eventType: 'TRANSFERRED',
        actorUserId: user.id,
        fromStatus: asset.status,
        toStatus: targetUser ? 'IN_USE' : 'IN_STORE',
        departmentId: targetDepartmentId,
        assignedToUserId: targetUser?.id ?? null,
        summary: targetUser
          ? `Transferred from ${asset.department.name} to ${targetUser.fullName}`
          : `Transferred to ${receivingDepartment?.name ?? 'receiving department'}`,
        metadata: { reason: transfer.reason }
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'TRANSFER_APPROVED',
        entityType: 'AssetTransferRequest',
        entityId: id,
        summary: `Transfer completed for ${asset.assetCode}`
      });
      await notify(tx, {
        userId: transfer.requestedByUserId,
        type: 'TRANSFER',
        title: 'Transfer approved',
        body: `The transfer of ${asset.name} (${asset.assetCode}) was approved.`,
        linkUrl: `/assets/${asset.id}`
      });
      if (targetUser) {
        await notify(tx, {
          userId: targetUser.id,
          type: 'TRANSFER',
          title: 'Asset transferred to you',
          body: `${asset.name} (${asset.assetCode}) has been transferred to you.`,
          linkUrl: `/assets/${asset.id}`
        });
      }
      return updated;
    });
    res.json({ data: { transfer: completed } });
  }),
);

workflowRouter.post(
  '/transfers/:id/reject',
  requireAuth,
  requireRole('ADMIN', 'DEPARTMENT_HEAD'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(z.object({ note: z.string().trim().min(3).max(500) }), req);
    const transfer = await prisma.assetTransferRequest.findUnique({
      where: { id },
      include: { asset: true }
    });
    if (!transfer) {
      throw new AppError(404, 'NOT_FOUND', 'Transfer request not found.');
    }
    if (transfer.status !== 'REQUESTED') {
      throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
    }
    if (
      user.role === 'DEPARTMENT_HEAD' &&
      (user.departmentId !== transfer.asset.departmentId ||
        (transfer.targetDepartmentId !== null && user.departmentId !== transfer.targetDepartmentId))
    ) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'You cannot reject this transfer.');
    }
    const rejected = await prisma.$transaction(async (tx) => {
      const changed = await tx.assetTransferRequest.updateMany({
        where: { id, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          reviewedByUserId: user.id,
          reviewedAt: new Date(),
          decisionNote: input.note
        }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
      }
      const updated = await tx.assetTransferRequest.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'TRANSFER_REJECTED',
        entityType: 'AssetTransferRequest',
        entityId: id,
        summary: `Transfer rejected for ${transfer.asset.assetCode}`,
        metadata: { note: input.note }
      });
      await notify(tx, {
        userId: transfer.requestedByUserId,
        type: 'TRANSFER',
        title: 'Transfer rejected',
        body: `The transfer request for ${transfer.asset.name} was rejected. ${input.note}`,
        linkUrl: '/transfers'
      });
      return updated;
    });
    res.json({ data: { transfer: rejected } });
  }),
);

workflowRouter.post(
  '/transfers/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const transfer = await prisma.assetTransferRequest.findUnique({ where: { id } });
    if (!transfer) {
      throw new AppError(404, 'NOT_FOUND', 'Transfer request not found.');
    }
    if (transfer.status !== 'REQUESTED') {
      throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
    }
    if (transfer.requestedByUserId !== user.id && user.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel this transfer.');
    }
    const cancelled = await prisma.$transaction(async (tx) => {
      const changed = await tx.assetTransferRequest.updateMany({
        where: { id, status: 'REQUESTED' },
        data: { status: 'CANCELLED', reviewedAt: new Date(), reviewedByUserId: user.id }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This transfer has already been processed.');
      }
      const updated = await tx.assetTransferRequest.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'TRANSFER_CANCELLED',
        entityType: 'AssetTransferRequest',
        entityId: id,
        summary: 'Transfer request cancelled'
      });
      if (transfer.requestedByUserId !== user.id) {
        await notify(tx, {
          userId: transfer.requestedByUserId,
          type: 'TRANSFER',
          title: 'Transfer request cancelled',
          body: 'A transfer request for your asset was cancelled.',
          linkUrl: '/transfers'
        });
      }
      return updated;
    });
    res.json({ data: { transfer: cancelled } });
  }),
);

export { canManageAsset };
