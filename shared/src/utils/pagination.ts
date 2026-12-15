import type { PaginatedResult } from '../types/api';
import type { PaginationQuery } from '../pagination';

export function normalizePage(page: number): number {
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function normalizePageSize(pageSize: number, max = 100): number {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    return 25;
  }
  return Math.min(pageSize, max);
}

export function paginationOffset(page: number, pageSize: number): number {
  return (normalizePage(page) - 1) * normalizePageSize(pageSize);
}

export function buildPaginatedResult<T>(
  items: T[],
  total: number,
  query: Pick<PaginationQuery, 'page' | 'pageSize'>,
): PaginatedResult<T> {
  const page = normalizePage(query.page);
  const pageSize = normalizePageSize(query.pageSize);
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;

  return {
    items,
    pagination: {
      page,
      pageSize,
      total: safeTotal,
      totalPages: safeTotal === 0 ? 0 : Math.ceil(safeTotal / pageSize)
    }
  };
}
