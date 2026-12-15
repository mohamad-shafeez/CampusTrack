import { Router } from 'express';
import qrcode from 'qrcode';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { asyncHandler, param } from '../lib/http';
import { AppError } from '../utils/app-error';

export const publicRouter = Router();

publicRouter.get(
  '/assets/:token',
  asyncHandler(async (req, res) => {
    const token = param(req, 'token');
    const asset = await prisma.asset.findUnique({
      where: { publicToken: token },
      include: {
        category: { select: { name: true } },
        department: { select: { name: true, code: true } },
        warranty: { select: { warrantyEnd: true, nextServiceAt: true } }
      }
    });
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'This asset link is not recognized.');
    }
    res.json({
      data: {
        asset: {
          assetCode: asset.assetCode,
          name: asset.name,
          category: asset.category.name,
          department: asset.department.name,
          departmentCode: asset.department.code,
          status: asset.status,
          building: asset.building,
          room: asset.room,
          locationNotes: asset.locationNotes,
          description: asset.description,
          manufacturer: asset.manufacturer,
          model: asset.model,
          isBookable: asset.isBookable,
          warrantyEnd: asset.warranty?.warrantyEnd ?? null,
          nextServiceAt: asset.warranty?.nextServiceAt ?? null,
          retired: asset.status === 'DISPOSED'
        }
      }
    });
  }),
);

publicRouter.get(
  '/assets/:token/qr',
  asyncHandler(async (req, res) => {
    const token = param(req, 'token');
    const asset = await prisma.asset.findUnique({
      where: { publicToken: token },
      select: { publicToken: true }
    });
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'This asset link is not recognized.');
    }
    const svg = await qrcode.toString(`${env.APP_ORIGIN}/a/${asset.publicToken}`, {
      type: 'svg',
      margin: 1,
      width: 320,
      color: { dark: '#111d33', light: '#ffffff' }
    });
    res.type('image/svg+xml').send(svg);
  }),
);
