import type { HTMLAttributes } from 'react';
import { ASSET_STATUS_LABELS, type AssetStatus } from '@campustrack/shared';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'muted';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  info: 'bg-brand-50 text-brand-700 ring-brand-200',
  success: 'bg-success-50 text-success-700 ring-success-100',
  warning: 'bg-warning-50 text-warning-700 ring-warning-100',
  danger: 'bg-danger-50 text-danger-700 ring-danger-100',
  muted: 'bg-slate-50 text-slate-500 ring-slate-200'
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
        toneClasses[tone],
        className
      )}
      {...props}
    />
  );
}

const assetTone: Record<AssetStatus, BadgeTone> = {
  IN_USE: 'success',
  IN_STORE: 'info',
  UNDER_REPAIR: 'warning',
  DISPOSED: 'muted'
};

export function AssetStatusBadge({ status }: { status: AssetStatus }) {
  return <Badge tone={assetTone[status]}>{ASSET_STATUS_LABELS[status]}</Badge>;
}
