import { useQuery } from '@tanstack/react-query';
import { formatDate, formatInrWhole } from '@campustrack/shared';
import { Boxes, ChevronRight, PackageCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AssetStatusBadge,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard
} from '@/components/ui';
import { apiFetch } from '@/services/api-client';
import type { Assignment } from '@/types';

export function MyAssetsPage() {
  const query = useQuery({
    queryKey: ['my-assets'],
    queryFn: () => apiFetch<{ items: Assignment[] }>('/assets/mine')
  });

  const items = query.data?.items ?? [];
  const totalValue = items.reduce((sum, item) => sum + Number(item.asset?.purchaseCost ?? 0), 0);
  const pendingHandover = items.filter((item) => !item.handoverConfirmedAt).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personal accountability"
        title="My Assets"
        description="Equipment currently allotted to you. Confirm handovers, review locations, and request transfers."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Assets allotted" value={items.length} hint="Current assignments" icon={<PackageCheck className="h-5 w-5" />} />
        <StatCard label="Recorded value" value={formatInrWhole(totalValue)} hint="Purchase value under your care" icon={<Boxes className="h-5 w-5" />} tone="neutral" />
        <StatCard label="Handovers pending" value={pendingHandover} hint="Confirm receipt from asset detail" icon={<PackageCheck className="h-5 w-5" />} tone={pendingHandover > 0 ? 'warning' : 'success'} />
      </div>

      {query.isLoading ? (
        <LoadingState label="Loading your assets…" />
      ) : query.isError ? (
        <ErrorState description="Your allotted assets could not be loaded." onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            title="No assets allotted to you"
            description="When your department assigns equipment to you, it will appear here with location and accountability details."
            icon={<PackageCheck className="h-5 w-5" />}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((assignment) => {
            const asset = assignment.asset;
            if (!asset) {
              return null;
            }
            return (
              <Link
                key={assignment.id}
                to={`/assets/${asset.id}`}
                className="group rounded-2xl border border-slate-200 bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-float"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <PackageCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <AssetStatusBadge status={asset.status} />
                </div>
                <h2 className="mt-4 line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-brand-700">{asset.name}</h2>
                <p className="mt-0.5 font-mono text-xs text-slate-500">{asset.assetCode}</p>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <p className="text-slate-400">Location</p>
                    <p className="mt-0.5 font-medium text-slate-700">{[asset.building, asset.room].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Assigned</p>
                    <p className="mt-0.5 font-medium text-slate-700">{formatDate(assignment.assignedAt)}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <Badge tone={assignment.handoverConfirmedAt ? 'success' : 'warning'}>
                    {assignment.handoverConfirmedAt ? 'Handover confirmed' : 'Confirm handover'}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
