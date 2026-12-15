import type { ReactNode } from 'react';
import { Card } from './card';
import { cn } from '@/lib/cn';

export type StatTone = 'brand' | 'success' | 'warning' | 'danger' | 'neutral';

const iconToneClasses: Record<StatTone, string> = {
  brand: 'bg-brand-50 text-brand-600',
  success: 'bg-success-50 text-success-600',
  warning: 'bg-warning-50 text-warning-600',
  danger: 'bg-danger-50 text-danger-600',
  neutral: 'bg-slate-100 text-slate-600'
};

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
  className
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-950">{value}</p>
          {hint ? <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p> : null}
        </div>
        {icon ? (
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconToneClasses[tone])}>
            {icon}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
