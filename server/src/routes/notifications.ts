import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '@campustrack/shared';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, param, query, requireUser } from '../lib/http';
import { AppError } from '../utils/app-error';

export const notificationRouter = Router();

notificationRouter.get(
  '/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const unreadOnly = req.query.unread === 'true';
    const notifications = await prisma.notification.findMany({
      where: { userId: user.id, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
    const unreadCount = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
    res.json({ data: { notifications, unreadCount } });
  }),
);

notificationRouter.get(
  '/notifications/unread-count',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const unreadCount = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
    res.json({ data: { unreadCount } });
  }),
);

notificationRouter.post(
  '/notifications/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = param(req, 'id');
    const result = await prisma.notification.updateMany({
      where: { id, userId: user.id },
      data: { readAt: new Date() }
    });
    if (result.count !== 1) {
      throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
    }
    const notification = await prisma.notification.findUniqueOrThrow({ where: { id } });
    res.json({ data: { notification } });
  }),
);

notificationRouter.post(
  '/notifications/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const result = await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() }
    });
    res.json({ data: { updated: result.count } });
  }),
);

notificationRouter.get(
  '/activity',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const input = query(
      paginationQuerySchema.extend({
        action: z.string().trim().max(80).optional(),
        entityType: z.string().trim().max(80).optional()
      }),
      req,
    );
    const where: Prisma.AuditLogWhereInput = {};
    if (input.action) {
      where.action = { contains: input.action, mode: 'insensitive' };
    }
    if (input.entityType) {
      where.entityType = input.entityType;
    }
    if (input.search) {
      where.summary = { contains: input.search, mode: 'insensitive' };
    }
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize
      }),
      prisma.auditLog.count({ where })
    ]);
    const actorIds = [...new Set(logs.map((log) => log.actorUserId).filter((id): id is string => Boolean(id)))];
    const actors = await prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, fullName: true, email: true }
    });
    const actorMap = new Map(actors.map((actor) => [actor.id, actor]));
    res.json({
      data: {
        items: logs.map((log) => ({
          ...log,
          actor: log.actorUserId ? actorMap.get(log.actorUserId) ?? null : null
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

notificationRouter.get(
  '/activity/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = Number(param(req, 'id'));
    if (!Number.isInteger(id)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid activity identifier.');
    }
    const log = await prisma.auditLog.findUnique({ where: { id } });
    if (!log) {
      throw new AppError(404, 'NOT_FOUND', 'Activity entry not found.');
    }
    const actor = log.actorUserId
      ? await prisma.user.findUnique({ where: { id: log.actorUserId }, select: { fullName: true, email: true } })
      : null;
    res.json({ data: { log: { ...log, actor } } });
  }),
);

notificationRouter.post(
  '/activity/:id/note',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = Number(param(req, 'id'));
    const input = body(z.object({ note: z.string().trim().min(2).max(500) }), req);
    if (!Number.isInteger(id)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid activity identifier.');
    }
    const log = await prisma.auditLog.findUnique({ where: { id } });
    if (!log) {
      throw new AppError(404, 'NOT_FOUND', 'Activity entry not found.');
    }
    const created = await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: 'ACTIVITY_NOTE',
        entityType: 'AuditLog',
        entityId: String(id),
        summary: input.note,
        metadata: { parentAuditId: id }
      }
    });
    res.status(201).json({ data: { log: created } });
  }),
);
