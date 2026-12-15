import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { writeAudit } from '../lib/audit';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, requireAdmin } from '../lib/http';
import { readSystemSettings } from '../lib/settings';

export const settingsRouter = Router();

settingsRouter.get(
  '/settings/public',
  asyncHandler(async (_req, res) => {
    const settings = await readSystemSettings();
    res.json({
      data: {
        collegeName: settings.collegeName,
        collegeShortName: settings.collegeShortName,
        supportEmail: settings.supportEmail,
        timezone: settings.timezone
      }
    });
  }),
);

settingsRouter.get(
  '/settings',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const settings = await readSystemSettings();
    res.json({ data: { settings } });
  }),
);

const settingsSchema = z.object({
  collegeName: z.string().trim().min(2).max(160).optional(),
  collegeShortName: z.string().trim().min(2).max(60).optional(),
  supportEmail: z.string().trim().email().max(254).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  defaultReminderDays: z.array(z.number().int().min(1).max(365)).min(1).max(10).optional(),
  allowStaffReservations: z.boolean().optional(),
  allowStaffProcurement: z.boolean().optional()
});

settingsRouter.patch(
  '/settings',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const admin = requireAdmin(req);
    const input = body(settingsSchema, req);
    const entries = Object.entries(input).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
      res.json({ data: { settings: await readSystemSettings() } });
      return;
    }
    await prisma.$transaction(async (tx) => {
      for (const [key, value] of entries) {
        await tx.systemSetting.upsert({
          where: { key },
          update: { value: value as Prisma.InputJsonValue, updatedByUserId: admin.id },
          create: { key, value: value as Prisma.InputJsonValue, updatedByUserId: admin.id }
        });
      }
      await writeAudit(tx, {
        actorUserId: admin.id,
        action: 'SETTINGS_UPDATED',
        entityType: 'SystemSetting',
        summary: 'College settings updated',
        metadata: { keys: entries.map(([key]) => key) }
      });
    });
    res.json({ data: { settings: await readSystemSettings() } });
  }),
);
