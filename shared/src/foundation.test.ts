import { describe, expect, it } from 'vitest';
import {
  assetCreateSchema,
  buildExportFilename,
  buildPaginatedResult,
  formatDate,
  formatInr,
  paginationQuerySchema,
  registrationRequestSchema,
  sanitizeFilename
} from './index';

describe('pagination contracts', () => {
  it('applies safe defaults', () => {
    expect(paginationQuerySchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 25,
      direction: 'desc'
    });
  });

  it('rejects an oversized page size', () => {
    expect(paginationQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });

  it('builds pagination metadata', () => {
    const result = buildPaginatedResult(['a'], 51, { page: 2, pageSize: 25 });
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 25,
      total: 51,
      totalPages: 3
    });
  });
});

describe('formatting utilities', () => {
  it('formats INR amounts', () => {
    expect(formatInr(55_000)).toContain('55,000');
  });

  it('formats dates in the application time zone', () => {
    const formatted = formatDate(new Date('2026-05-10T12:00:00Z'));
    expect(formatted).toContain('2026');
    expect(formatted).toContain('10');
  });

  it('sanitizes unsafe filenames', () => {
    expect(sanitizeFilename('CS/LAP:001 report.csv')).toBe('CS-LAP-001-report.csv');
    expect(sanitizeFilename('CON')).toBe('download');
  });

  it('builds date-stamped export filenames', () => {
    expect(buildExportFilename('Assets', new Date('2026-05-10T12:00:00Z'))).toBe(
      'Assets-2026-05-10.csv'
    );
  });
});

describe('core input schemas', () => {
  it('rejects negative asset cost and invalid dates', () => {
    const result = assetCreateSchema.safeParse({
      name: 'Dell Laptop',
      categoryId: '5b5a5f3e-6f4f-4b3e-9d4c-52c3a4e6f123',
      departmentId: '0f0f5f3e-6f4f-4b3e-9d4c-52c3a4e6f456',
      room: 'Lab 01',
      purchaseDate: 'not-a-date',
      purchaseCost: -1
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-existent calendar dates', () => {
    const result = assetCreateSchema.safeParse({
      name: 'Dell Laptop',
      categoryId: '5b5a5f3e-6f4f-4b3e-9d4c-52c3a4e6f123',
      departmentId: '0f0f5f3e-6f4f-4b3e-9d4c-52c3a4e6f456',
      room: 'Lab 01',
      purchaseDate: '2026-02-30',
      purchaseCost: 100
    });
    expect(result.success).toBe(false);
  });

  it('prevents applicants from requesting the Admin role', () => {
    const result = registrationRequestSchema.safeParse({
      fullName: 'Test Applicant',
      employeeId: 'EMP-001',
      requestedRole: 'ADMIN',
      departmentId: '0f0f5f3e-6f4f-4b3e-9d4c-52c3a4e6f456',
      email: 'applicant@campus.demo',
      phone: '+919876543210'
    });
    expect(result.success).toBe(false);
  });
});
