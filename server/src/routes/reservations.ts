import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { notify, notifyDepartment, writeAudit } from '../lib/audit';
import { requireAuth } from '../lib/auth';
import { asyncHandler, body, param, requireUser } from '../lib/http';
import { settingEnabled } from '../lib/settings';
import { AppError } from '../utils/app-error';

export const reservationRouter = Router();

const reservationCreateSchema = z
  .object({
    assetId: z.string().uuid(),
    purpose: z.string().trim().min(4).max(500),
    startAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid start time'),
    endAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid end time')
  })
  .refine((value) => new Date(value.endAt) > new Date(value.startAt), {
    message: 'End time must be after start time',
    path: ['endAt']
  });

const blockingStatuses = ['APPROVED', 'CHECKED_OUT', 'OVERDUE'] as const;

async function loadReservation(id: string) {
  const reservation = await prisma.assetReservation.findUnique({
    where: { id },
    include: {
      asset: {
        include: { department: { select: { name: true, code: true } } }
      }
    }
  });
  if (!reservation) {
    throw new AppError(404, 'NOT_FOUND', 'Reservation not found.');
  }
  return reservation;
}

function canManageReservation(
  user: { id: string; role: string; departmentId: string | null },
  reservation: { departmentId: string; asset: { departmentId: string }; requestedByUserId: string },
) {
  return (
    user.role === 'ADMIN' ||
    (user.role === 'DEPARTMENT_HEAD' &&
      (reservation.departmentId === user.departmentId || reservation.asset.departmentId === user.departmentId))
  );
}

export async function markOverdueReservations(): Promise<number> {
  let changedCount = 0;
  const overdue = await prisma.assetReservation.findMany({
    where: { status: 'APPROVED', endAt: { lt: new Date() } },
    select: { id: true, requestedByUserId: true, asset: { select: { name: true, assetCode: true } } }
  });
  for (const reservation of overdue) {
    const changed = await prisma.$transaction(async (tx) => {
      const result = await tx.assetReservation.updateMany({
        where: { id: reservation.id, status: 'APPROVED' },
        data: { status: 'OVERDUE' }
      });
      if (result.count !== 1) {
        return false;
      }
      await notify(tx, {
        userId: reservation.requestedByUserId,
        type: 'RESERVATION',
        title: 'Reservation overdue',
        body: `${reservation.asset.name} (${reservation.asset.assetCode}) was not returned on time.`,
        linkUrl: '/reservations',
        dedupeKey: `reservation-overdue:${reservation.id}`
      });
      return true;
    });
    if (changed) {
      changedCount += 1;
    }
  }
  const checkedOutOverdue = await prisma.assetReservation.findMany({
    where: { status: 'CHECKED_OUT', endAt: { lt: new Date() } },
    select: { id: true, requestedByUserId: true, asset: { select: { name: true, assetCode: true } } }
  });
  for (const reservation of checkedOutOverdue) {
    const changed = await prisma.$transaction(async (tx) => {
      const result = await tx.assetReservation.updateMany({
        where: { id: reservation.id, status: 'CHECKED_OUT' },
        data: { status: 'OVERDUE' }
      });
      if (result.count !== 1) {
        return false;
      }
      await notify(tx, {
        userId: reservation.requestedByUserId,
        type: 'RESERVATION',
        title: 'Equipment overdue',
        body: `${reservation.asset.name} (${reservation.asset.assetCode}) is overdue for return.`,
        linkUrl: '/reservations',
        dedupeKey: `reservation-overdue-checkedout:${reservation.id}`
      });
      return true;
    });
    if (changed) {
      changedCount += 1;
    }
  }
  return changedCount;
}

reservationRouter.get(
  '/reservations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const where: Prisma.AssetReservationWhereInput = {};
    if (user.role === 'STAFF') {
      where.requestedByUserId = user.id;
    } else if (user.role === 'DEPARTMENT_HEAD') {
      where.OR = [
        { departmentId: user.departmentId ?? '__none__' },
        { asset: { departmentId: user.departmentId ?? '__none__' } }
      ];
    }
    const records = await prisma.assetReservation.findMany({
      where,
      orderBy: { startAt: 'desc' },
      take: 250,
      include: {
        asset: {
          select: {
            id: true,
            assetCode: true,
            name: true,
            department: { select: { id: true, name: true, code: true } }
          }
        }
      }
    });
    const requesterIds = [...new Set(records.map((record) => record.requestedByUserId))];
    const users = await prisma.user.findMany({
      where: { id: { in: requesterIds } },
      select: { id: true, fullName: true, email: true, employeeId: true }
    });
    const userMap = new Map(users.map((member) => [member.id, member]));
    res.json({
      data: {
        reservations: records.map((record) => ({
          ...record,
          requestedBy: userMap.get(record.requestedByUserId) ?? null
        }))
      }
    });
  }),
);

reservationRouter.get(
  '/reservations/calendar',
  requireAuth,
  asyncHandler(async (req, res) => {
    const assetId = typeof req.query.assetId === 'string' ? req.query.assetId : undefined;
    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : new Date();
    const to = typeof req.query.to === 'string' ? new Date(req.query.to) : new Date(Date.now() + 30 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new AppError(400, 'INVALID_RANGE', 'Choose a valid calendar range.');
    }
    if (to.getTime() <= from.getTime() || to.getTime() - from.getTime() > 366 * 86_400_000) {
      throw new AppError(400, 'INVALID_RANGE', 'Choose a calendar range of up to one year.');
    }
    if (assetId && !z.string().uuid().safeParse(assetId).success) {
      throw new AppError(400, 'INVALID_ASSET', 'Choose a valid asset.');
    }
    const user = requireUser(req);
    const departmentId = user.departmentId ?? '__none__';
    const scope =
      user.role === 'ADMIN'
        ? {}
        : {
            OR: [
              { departmentId },
              { asset: { departmentId } }
            ]
          };
    const records = await prisma.assetReservation.findMany({
      where: {
        ...scope,
        ...(assetId ? { assetId } : {}),
        status: { in: ['APPROVED', 'CHECKED_OUT', 'OVERDUE'] },
        startAt: { lt: to },
        endAt: { gt: from }
      },
      orderBy: { startAt: 'asc' },
      include: {
        asset: { select: { id: true, assetCode: true, name: true } }
      },
      take: 1_000
    });
    res.json({ data: { reservations: records, from, to } });
  }),
);

reservationRouter.post(
  '/reservations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(reservationCreateSchema, req);
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (startAt.getTime() < Date.now() - 60_000) {
      throw new AppError(422, 'PAST_START', 'Reservations must start in the future.');
    }
    if (endAt.getTime() - startAt.getTime() > 30 * 86_400_000) {
      throw new AppError(422, 'TOO_LONG', 'A reservation may be at most 30 days long.');
    }
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId } });
    if (!asset) {
      throw new AppError(404, 'NOT_FOUND', 'Asset not found.');
    }
    if (user.role === 'STAFF' && !(await settingEnabled('allowStaffReservations'))) {
      throw new AppError(403, 'STAFF_RESERVATIONS_DISABLED', 'Staff reservations are currently disabled.');
    }
    if (!asset.isBookable) {
      throw new AppError(422, 'NOT_BOOKABLE', 'This asset is not marked for shared booking.');
    }
    if (asset.status === 'DISPOSED' || asset.status === 'UNDER_REPAIR') {
      throw new AppError(409, 'NOT_AVAILABLE', 'This asset is not available for booking.');
    }
    if (user.role !== 'ADMIN' && asset.departmentId !== user.departmentId) {
      throw new AppError(403, 'DEPARTMENT_SCOPE', 'This asset is outside your department.');
    }
    const departmentId = user.role === 'ADMIN' ? asset.departmentId : user.departmentId;
    if (!departmentId) {
      throw new AppError(422, 'DEPARTMENT_REQUIRED', 'Your account is not assigned to a department.');
    }
    const [activeAssignment, checkedOut] = await Promise.all([
      prisma.assetAssignment.findFirst({ where: { assetId: asset.id, endedAt: null } }),
      prisma.assetReservation.findFirst({
        where: { assetId: asset.id, status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
      })
    ]);
    if (activeAssignment) {
      throw new AppError(409, 'ASSET_ASSIGNED', 'This asset is individually allotted and cannot be booked.');
    }
    if (checkedOut) {
      throw new AppError(409, 'ASSET_CHECKED_OUT', 'This asset is currently checked out on another booking.');
    }
    const conflict = await prisma.assetReservation.findFirst({
      where: {
        assetId: asset.id,
        status: { in: [...blockingStatuses] },
        startAt: { lt: endAt },
        endAt: { gt: startAt }
      }
    });
    if (conflict) {
      throw new AppError(409, 'RESERVATION_CONFLICT', 'That time range overlaps an existing reservation.');
    }
    try {
      const reservation = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM assets WHERE id = ${asset.id}::uuid FOR UPDATE`;
        const assetNow = await tx.asset.findUnique({
          where: { id: asset.id },
          select: { status: true, isBookable: true }
        });
        if (!assetNow?.isBookable || assetNow.status === 'DISPOSED' || assetNow.status === 'UNDER_REPAIR') {
          throw new AppError(409, 'NOT_AVAILABLE', 'This asset is no longer available for booking.');
        }
        const assignedNow = await tx.assetAssignment.findFirst({
          where: { assetId: asset.id, endedAt: null }
        });
        if (assignedNow) {
          throw new AppError(409, 'ASSET_ASSIGNED', 'This asset is individually allotted and cannot be booked.');
        }
        const checkedOutNow = await tx.assetReservation.findFirst({
          where: { assetId: asset.id, status: { in: ['CHECKED_OUT', 'OVERDUE'] } }
        });
        if (checkedOutNow) {
          throw new AppError(409, 'ASSET_CHECKED_OUT', 'This asset is currently checked out on another booking.');
        }
        const created = await tx.assetReservation.create({
          data: {
            assetId: asset.id,
            requestedByUserId: user.id,
            departmentId,
            purpose: input.purpose,
            startAt,
            endAt
          }
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'RESERVATION_REQUESTED',
          entityType: 'AssetReservation',
          entityId: created.id,
          summary: `Reservation requested for ${asset.assetCode}`
        });
        await notifyDepartment(tx, asset.departmentId, {
          type: 'RESERVATION',
          title: 'Reservation requested',
          body: `${asset.name} has a new booking request.`,
          linkUrl: '/reservations',
          dedupeKey: `reservation-request:${created.id}`
        });
        return created;
      });
      res.status(201).json({ data: { reservation } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && String(error.message).includes('no_overlapping_reservations')) {
        throw new AppError(409, 'RESERVATION_CONFLICT', 'That time range overlaps an existing reservation.');
      }
      throw error;
    }
  }),
);

reservationRouter.post(
  '/reservations/:id/approve',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const reservation = await loadReservation(id);
    if (reservation.status !== 'REQUESTED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only requested reservations can be approved.');
    }
    if (!canManageReservation(user, reservation)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot approve this reservation.');
    }
    if (user.role !== 'ADMIN' && reservation.requestedByUserId === user.id) {
      throw new AppError(403, 'SELF_APPROVAL', 'Ask another department head or an administrator to approve your booking.');
    }
    if (
      !reservation.asset.isBookable ||
      reservation.asset.status === 'DISPOSED' ||
      reservation.asset.status === 'UNDER_REPAIR'
    ) {
      throw new AppError(409, 'NOT_AVAILABLE', 'This asset is no longer available for booking.');
    }
    const activeAssignment = await prisma.assetAssignment.findFirst({
      where: { assetId: reservation.assetId, endedAt: null }
    });
    if (activeAssignment) {
      throw new AppError(409, 'ASSET_ASSIGNED', 'This asset is individually allotted and cannot be booked.');
    }
    try {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM assets WHERE id = ${reservation.assetId}::uuid FOR UPDATE`;
        const assetNow = await tx.asset.findUnique({
          where: { id: reservation.assetId },
          select: { status: true, isBookable: true }
        });
        if (!assetNow?.isBookable || assetNow.status === 'DISPOSED' || assetNow.status === 'UNDER_REPAIR') {
          throw new AppError(409, 'NOT_AVAILABLE', 'This asset is no longer available for booking.');
        }
        const assignedNow = await tx.assetAssignment.findFirst({
          where: { assetId: reservation.assetId, endedAt: null }
        });
        if (assignedNow) {
          throw new AppError(409, 'ASSET_ASSIGNED', 'This asset is individually allotted and cannot be booked.');
        }
        const status = await tx.assetReservation.updateMany({
          where: { id, status: 'REQUESTED' },
          data: { status: 'APPROVED', approvedByUserId: user.id, approvedAt: new Date() }
        });
        if (status.count !== 1) {
          throw new AppError(409, 'INVALID_STATUS', 'Only requested reservations can be approved.');
        }
        const result = await tx.assetReservation.findUniqueOrThrow({ where: { id } });
        await notify(tx, {
          userId: reservation.requestedByUserId,
          type: 'RESERVATION',
          title: 'Reservation approved',
          body: `${reservation.asset.name} is booked from ${reservation.startAt.toLocaleString()}.`,
          linkUrl: '/reservations'
        });
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'RESERVATION_APPROVED',
          entityType: 'AssetReservation',
          entityId: id,
          summary: `Reservation for ${reservation.asset.assetCode} approved`
        });
        return result;
      });
      res.json({ data: { reservation: updated } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && String(error.message).includes('no_overlapping_reservations')) {
        throw new AppError(409, 'RESERVATION_CONFLICT', 'Another reservation was approved for this time range.');
      }
      throw error;
    }
  }),
);

reservationRouter.post(
  '/reservations/:id/reject',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const input = body(z.object({ reason: z.string().trim().min(3).max(500) }), req);
    const reservation = await loadReservation(id);
    if (reservation.status !== 'REQUESTED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only requested reservations can be rejected.');
    }
    if (!canManageReservation(user, reservation)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot reject this reservation.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.assetReservation.updateMany({
        where: { id, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          approvedByUserId: user.id,
          approvedAt: new Date(),
          rejectionReason: input.reason
        }
      });
      if (result.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'Only requested reservations can be rejected.');
      }
      const reservationRecord = await tx.assetReservation.findUniqueOrThrow({ where: { id } });
      await notify(tx, {
        userId: reservation.requestedByUserId,
        type: 'RESERVATION',
        title: 'Reservation rejected',
        body: `${reservation.asset.name}: ${input.reason}`,
        linkUrl: '/reservations'
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'RESERVATION_REJECTED',
        entityType: 'AssetReservation',
        entityId: id,
        summary: `Reservation for ${reservation.asset.assetCode} rejected`,
        metadata: { reason: input.reason }
      });
      return reservationRecord;
    });
    res.json({ data: { reservation: updated } });
  }),
);

reservationRouter.post(
  '/reservations/:id/checkout',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const reservation = await loadReservation(id);
    if (reservation.status !== 'APPROVED') {
      throw new AppError(409, 'INVALID_STATUS', 'Only approved reservations can be checked out.');
    }
    if (!canManageReservation(user, reservation)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot check out this reservation.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM assets WHERE id = ${reservation.assetId}::uuid FOR UPDATE`;
      const asset = await tx.asset.findUnique({
        where: { id: reservation.assetId },
        select: { status: true, isBookable: true }
      });
      if (!asset || !asset.isBookable || asset.status === 'DISPOSED' || asset.status === 'UNDER_REPAIR') {
        throw new AppError(409, 'NOT_AVAILABLE', 'This asset is no longer available for checkout.');
      }
      const assignedNow = await tx.assetAssignment.findFirst({
        where: { assetId: reservation.assetId, endedAt: null }
      });
      if (assignedNow) {
        throw new AppError(409, 'ASSET_ASSIGNED', 'This asset is individually allotted and cannot be checked out.');
      }
      const status = await tx.assetReservation.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'CHECKED_OUT', checkedOutByUserId: user.id, checkedOutAt: new Date() }
      });
      if (status.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'Only approved reservations can be checked out.');
      }
      const result = await tx.assetReservation.findUniqueOrThrow({ where: { id } });
      await notify(tx, {
        userId: reservation.requestedByUserId,
        type: 'RESERVATION',
        title: 'Equipment checked out',
        body: `${reservation.asset.name} is checked out. Due ${reservation.endAt.toLocaleString()}.`,
        linkUrl: '/reservations'
      });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'RESERVATION_CHECKED_OUT',
        entityType: 'AssetReservation',
        entityId: id,
        summary: `${reservation.asset.assetCode} checked out`
      });
      return result;
    });
    res.json({ data: { reservation: updated } });
  }),
);

reservationRouter.post(
  '/reservations/:id/return',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const reservation = await loadReservation(id);
    if (!['CHECKED_OUT', 'OVERDUE'].includes(reservation.status)) {
      throw new AppError(409, 'INVALID_STATUS', 'This reservation is not checked out.');
    }
    if (!canManageReservation(user, reservation) && reservation.requestedByUserId !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot return this reservation.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const status = await tx.assetReservation.updateMany({
        where: { id, status: { in: ['CHECKED_OUT', 'OVERDUE'] } },
        data: { status: 'RETURNED', returnedByUserId: user.id, returnedAt: new Date() }
      });
      if (status.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This reservation is not checked out.');
      }
      const result = await tx.assetReservation.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'RESERVATION_RETURNED',
        entityType: 'AssetReservation',
        entityId: id,
        summary: `${reservation.asset.assetCode} returned`
      });
      return result;
    });
    res.json({ data: { reservation: updated } });
  }),
);

reservationRouter.post(
  '/reservations/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const reservation = await loadReservation(id);
    if (!['REQUESTED', 'APPROVED'].includes(reservation.status)) {
      throw new AppError(409, 'INVALID_STATUS', 'This reservation can no longer be cancelled.');
    }
    if (reservation.requestedByUserId !== user.id && !canManageReservation(user, reservation)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot cancel this reservation.');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.assetReservation.updateMany({
        where: { id, status: { in: ['REQUESTED', 'APPROVED'] } },
        data: { status: 'CANCELLED', cancelledAt: new Date() }
      });
      if (changed.count !== 1) {
        throw new AppError(409, 'INVALID_STATUS', 'This reservation can no longer be cancelled.');
      }
      const result = await tx.assetReservation.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, {
        actorUserId: user.id,
        action: 'RESERVATION_CANCELLED',
        entityType: 'AssetReservation',
        entityId: id,
        summary: `Reservation for ${reservation.asset.assetCode} cancelled`
      });
      return result;
    });
    res.json({ data: { reservation: updated } });
  }),
);

reservationRouter.post(
  '/reservations/run-overdue',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (user.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Administrator access required.');
    }
    const updated = await markOverdueReservations();
    res.json({ data: { updated } });
  }),
);
