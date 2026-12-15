import {
  ASSET_STATUS_LABELS,
  PROCUREMENT_STATUS_LABELS,
  RESERVATION_STATUS_LABELS,
  TRANSFER_STATUS_LABELS,
  type AssetStatus,
  type ProcurementStatus,
  type ReservationStatus,
  type TransferStatus
} from '@campustrack/shared';
import type { BadgeTone } from '@/components/ui';
import type { Asset, UserSummary } from '@/types';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function assetStatusTone(status: AssetStatus): BadgeTone {
  switch (status) {
    case 'IN_USE':
      return 'info';
    case 'IN_STORE':
      return 'success';
    case 'UNDER_REPAIR':
      return 'warning';
    case 'DISPOSED':
      return 'muted';
    default:
      return 'neutral';
  }
}

export function assetStatusLabel(status: AssetStatus): string {
  return ASSET_STATUS_LABELS[status] ?? status;
}

export function transferTone(status: TransferStatus): BadgeTone {
  switch (status) {
    case 'REQUESTED':
      return 'warning';
    case 'APPROVED':
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    default:
      return 'muted';
  }
}

export function transferLabel(status: TransferStatus): string {
  return TRANSFER_STATUS_LABELS[status] ?? status;
}

export function reservationTone(status: ReservationStatus): BadgeTone {
  switch (status) {
    case 'REQUESTED':
      return 'warning';
    case 'APPROVED':
    case 'CHECKED_OUT':
      return 'info';
    case 'RETURNED':
      return 'success';
    case 'REJECTED':
    case 'OVERDUE':
      return 'danger';
    default:
      return 'muted';
  }
}

export function reservationLabel(status: ReservationStatus): string {
  return RESERVATION_STATUS_LABELS[status] ?? status;
}

export function procurementTone(status: ProcurementStatus): BadgeTone {
  switch (status) {
    case 'SUBMITTED':
    case 'ADMIN_REVIEW':
      return 'warning';
    case 'DEPARTMENT_APPROVED':
    case 'APPROVED':
    case 'ORDERED':
      return 'info';
    case 'RECEIVED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    default:
      return 'muted';
  }
}

export function procurementLabel(status: ProcurementStatus): string {
  return PROCUREMENT_STATUS_LABELS[status] ?? status;
}

export function currentHolder(asset: Asset | undefined | null): UserSummary | null {
  if (!asset) {
    return null;
  }
  if (asset.currentHolder) {
    return asset.currentHolder;
  }
  return asset.assignments?.find((assignment) => !assignment.endedAt)?.assignedTo ?? null;
}

export function humanize(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function downloadText(filename: string, content: string, type = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function safeError(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}
