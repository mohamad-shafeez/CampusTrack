import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { assetCodeSchema } from '@campustrack/shared';
import { prisma } from '../lib/prisma';
import { nextAssetCode, newPublicToken } from '../lib/asset-code';
import { writeAudit, writeHistory } from '../lib/audit';
import { requireAuth, requireRole } from '../lib/auth';
import { asyncHandler, body, requireUser } from '../lib/http';
import { AppError } from '../utils/app-error';

export const importRouter = Router();

const csvHeaders = [
  'name',
  'categoryCode',
  'departmentCode',
  'building',
  'room',
  'purchaseDate',
  'purchaseCost',
  'vendor',
  'serialNumber',
  'description',
  'isBookable',
  'assetCode'
] as const;

interface ParsedRow {
  rowNumber: number;
  values: Record<string, string>;
}

interface PreviewRow {
  rowNumber: number;
  data: Record<string, string>;
  errors: string[];
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function parseCsv(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows.filter((candidate) => candidate.some((value) => value.trim().length > 0));
}

function extractRows(csv: string): ParsedRow[] {
  if (csv.length > 1_000_000) {
    throw new AppError(413, 'CSV_TOO_LARGE', 'The CSV must be 1 MB or smaller.');
  }
  const parsed = parseCsv(csv);
  const headerRow = parsed[0];
  if (!headerRow) {
    throw new AppError(422, 'CSV_EMPTY', 'The CSV file is empty.');
  }
  const headers = headerRow.map((header) => header.trim());
  const missing = csvHeaders.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    throw new AppError(422, 'CSV_HEADERS', `Missing columns: ${missing.join(', ')}.`);
  }
  if (parsed.length > 501) {
    throw new AppError(422, 'CSV_TOO_MANY_ROWS', 'Import at most 500 assets at a time.');
  }
  return parsed.slice(1).map((values, index) => {
    const record: Record<string, string> = {};
    for (const header of headers) {
      record[header] = values[headers.indexOf(header)]?.trim() ?? '';
    }
    return { rowNumber: index + 2, values: record };
  });
}

async function validateRows(csv: string, user: { id: string; role: string; departmentId: string | null }) {
  const rawRows = extractRows(csv);
  if (rawRows.length === 0) {
    throw new AppError(422, 'CSV_EMPTY', 'The CSV has no data rows.');
  }
  const departments = await prisma.department.findMany({ where: { isActive: true } });
  const categories = await prisma.assetCategory.findMany({ where: { isActive: true } });
  const departmentMap = new Map(departments.map((department) => [department.code.toUpperCase(), department]));
  const categoryMap = new Map(categories.map((category) => [category.codePrefix.toUpperCase(), category]));
  const serialNumbers = rawRows
    .map((row) => row.values.serialNumber)
    .filter((value): value is string => Boolean(value));
  const assetCodes = rawRows
    .map((row) => row.values.assetCode?.toUpperCase())
    .filter((value): value is string => Boolean(value));
  const serials = await prisma.asset.findMany({
    where: { serialNumber: { in: serialNumbers } },
    select: { serialNumber: true }
  });
  const existingSerials = new Set(serials.map((asset) => asset.serialNumber));
  const codes = await prisma.asset.findMany({
    where: { assetCode: { in: assetCodes } },
    select: { assetCode: true }
  });
  const existingCodes = new Set(codes.map((asset) => asset.assetCode));
  const seenSerials = new Set<string>();
  const seenCodes = new Set<string>();

  return rawRows.map((row): PreviewRow => {
    const errors: string[] = [];
    const values = row.values;
    if (!values.name || values.name.length < 2) {
      errors.push('name is required (at least 2 characters)');
    }
    if (!values.room) {
      errors.push('room is required');
    }
    const department = departmentMap.get((values.departmentCode ?? '').toUpperCase());
    if (!department) {
      errors.push('departmentCode must match an active department');
    } else if (user.role === 'DEPARTMENT_HEAD' && department.id !== user.departmentId) {
      errors.push('departmentCode must be your own department');
    }
    const category = categoryMap.get((values.categoryCode ?? '').toUpperCase());
    if (!category) {
      errors.push('categoryCode must match an active category');
    }
    if (!isCalendarDate(values.purchaseDate ?? '')) {
      errors.push('purchaseDate must be a real calendar date in YYYY-MM-DD format');
    }
    const cost = Number(values.purchaseCost);
    if (!values.purchaseCost) {
      errors.push('purchaseCost is required');
    } else if (!Number.isFinite(cost) || cost < 0 || cost > 999_999_999.99) {
      errors.push('purchaseCost must be a non-negative number');
    }
    const bookableInput = (values.isBookable ?? '').toLowerCase();
    const bookableValues = ['true', 'yes', '1', 'false', 'no', '0', ''];
    if (!bookableValues.includes(bookableInput)) {
      errors.push('isBookable must be true or false');
    }
    if (values.serialNumber) {
      if (existingSerials.has(values.serialNumber)) {
        errors.push('serialNumber already exists');
      }
      if (seenSerials.has(values.serialNumber)) {
        errors.push('serialNumber is duplicated in this file');
      }
      seenSerials.add(values.serialNumber);
    }
    if (values.assetCode) {
      if (!assetCodeSchema.safeParse(values.assetCode).success) {
        errors.push('assetCode must look like DEPT-CAT-001');
      }
      if (existingCodes.has(values.assetCode.toUpperCase())) {
        errors.push('assetCode already exists');
      }
      if (seenCodes.has(values.assetCode.toUpperCase())) {
        errors.push('assetCode is duplicated in this file');
      }
      seenCodes.add(values.assetCode.toUpperCase());
    }
    return {
      rowNumber: row.rowNumber,
      data: {
        ...values,
        departmentId: department?.id ?? '',
        categoryId: category?.id ?? '',
        isBookable: ['true', 'yes', '1'].includes(bookableInput) ? 'true' : 'false'
      },
      errors
    };
  });
}

importRouter.get(
  '/imports/assets/template',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const categories = await prisma.assetCategory.findMany({ where: { isActive: true }, select: { codePrefix: true } });
    const department = await prisma.department.findFirst({ where: { isActive: true }, select: { code: true } });
    const exampleCategory = categories[0]?.codePrefix ?? 'LAP';
    const exampleDepartment = department?.code ?? 'CSE';
    const csv = [
      csvHeaders.join(','),
      `Dell Latitude 5540,${exampleCategory},${exampleDepartment},Main Block,Lab 204,2026-01-15,64000,Dell India,SN-DEMO-001,Staff laptop,false,`,
      `Epson Projector,${exampleCategory},${exampleDepartment},Main Block,Seminar Hall,2025-11-02,48000,Epson,SN-DEMO-002,Portable projector,true,`
    ].join('\r\n');
    res.attachment('campustrack-asset-import-template.csv');
    res.type('text/csv').send(`\uFEFF${csv}`);
  }),
);

importRouter.post(
  '/imports/assets/preview',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(z.object({ csv: z.string().min(1) }), req);
    const rows = await validateRows(input.csv, user);
    res.json({
      data: {
        rows,
        validCount: rows.filter((row) => row.errors.length === 0).length,
        invalidCount: rows.filter((row) => row.errors.length > 0).length,
        total: rows.length
      }
    });
  }),
);

importRouter.post(
  '/imports/assets/confirm',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const input = body(z.object({ csv: z.string().min(1) }), req);
    const rows = await validateRows(input.csv, user);
    const invalid = rows.filter((row) => row.errors.length > 0);
    if (invalid.length > 0) {
      throw new AppError(422, 'IMPORT_INVALID', 'Fix all row errors before importing.');
    }

    try {
      const imported = await prisma.$transaction(async (tx) => {
        const results: Array<{ rowNumber: number; assetCode: string; name: string }> = [];
        for (const row of rows) {
          const values = row.data;
          const department = await tx.department.findUniqueOrThrow({ where: { id: values.departmentId } });
          const category = await tx.assetCategory.findUniqueOrThrow({ where: { id: values.categoryId } });
          const assetCode = values.assetCode
            ? values.assetCode.toUpperCase()
            : await nextAssetCode(tx, {
                departmentId: department.id,
                categoryId: category.id,
                departmentCode: department.code,
                categoryPrefix: category.codePrefix
              });
          const asset = await tx.asset.create({
            data: {
              assetCode,
              publicToken: newPublicToken(),
              name: values.name ?? '',
              categoryId: category.id,
              departmentId: department.id,
              building: values.building || undefined,
              room: values.room ?? '',
              purchaseDate: new Date(`${values.purchaseDate}T00:00:00.000Z`),
              purchaseCost: new Prisma.Decimal(Number(values.purchaseCost).toFixed(2)),
              vendor: values.vendor || undefined,
              serialNumber: values.serialNumber || undefined,
              description: values.description || undefined,
              isBookable: values.isBookable === 'true',
              createdByUserId: user.id
            }
          });
          await writeHistory(tx, {
            assetId: asset.id,
            eventType: 'REGISTERED',
            actorUserId: user.id,
            toStatus: asset.status,
            departmentId: department.id,
            summary: `Imported asset ${asset.assetCode}`
          });
          results.push({ rowNumber: row.rowNumber, assetCode: asset.assetCode, name: asset.name });
        }
        await writeAudit(tx, {
          actorUserId: user.id,
          action: 'ASSETS_IMPORTED',
          entityType: 'Asset',
          summary: `${results.length} assets imported from CSV`,
          metadata: { count: results.length }
        });
        return results;
      });

      const resultCsv = [
        'rowNumber,assetCode,name',
        ...imported.map((row) => [csvCell(row.rowNumber), csvCell(row.assetCode), csvCell(row.name)].join(','))
      ].join('\r\n');
      res.status(201).json({ data: { importedCount: imported.length, results: imported, resultCsv } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'IMPORT_CONFLICT', 'A code or serial number collided with an existing asset. No rows were imported.');
      }
      throw error;
    }
  }),
);
