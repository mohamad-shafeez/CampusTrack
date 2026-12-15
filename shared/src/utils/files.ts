import { toIsoDate } from './time';

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizeFilename(input: string, fallback = 'download'): string {
  const base = input
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 120);

  const stem = base.split('.')[0] ?? '';

  if (!base || WINDOWS_RESERVED_NAMES.test(stem)) {
    return fallback;
  }

  return base;
}

export function buildExportFilename(prefix: string, date: Date = new Date()): string {
  return `${sanitizeFilename(prefix, 'export')}-${toIsoDate(date)}.csv`;
}
