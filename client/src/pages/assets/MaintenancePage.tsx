import { useQuery } from '@tanstack/react-query';
import { formatDate, formatInrWhole } from '@campustrack/shared';
import { ChevronRight, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AssetStatusBadge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow
} from '@/components/ui';
import { apiFetch } from '@/services/api-client';
import type { Asset } from '@/types';

export function MaintenancePage() {
  const query = useQuery({
    queryKey: ['assets', 'maintenance'],
    queryFn: () => apiFetch<{ items: Asset[]; pagination: { total: number } }>('/assets?status=UNDER_REPAIR&pageSize=100&sort=updatedAt&direction=desc')
  });

  const items = query.data?.items ?? [];
  const value = items.reduce((sum, asset) => sum + Number(asset.purchaseCost), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Repair register"
        title="Maintenance"
        description="Assets under repair are excluded from assignment and reservations until they return to store."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Under repair" value={items.length} hint="Currently unavailable" icon={<Wrench className="h-5 w-5" />} tone="warning" />
        <StatCard label="Purchase value" value={formatInrWhole(value)} hint="Value of items in repair" icon={<Wrench className="h-5 w-5" />} tone="neutral" />
        <StatCard label="Department scope" value="Own department" hint="Department Heads see their assets only" icon={<Wrench className="h-5 w-5" />} tone="brand" />
      </div>

      <Card>
        {query.isLoading ? (
          <div className="p-4"><LoadingState label="Loading maintenance list…" /></div>
        ) : query.isError ? (
          <div className="p-4"><ErrorState description="Repair assets could not be loaded." onRetry={() => void query.refetch()} /></div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No assets under repair"
            description="When an asset is sent for repair, change its status from the asset edit screen."
            icon={<Wrench className="h-5 w-5" />}
          />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Asset</TableHeaderCell>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Location</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Last updated</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Open</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((asset) => (
                <TableRow key={asset.id}>
                  <TableCell>
                    <Link to={`/assets/${asset.id}`} className="group block">
                      <span className="font-medium text-slate-900 group-hover:text-brand-700">{asset.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">{asset.assetCode}</span>
                    </Link>
                  </TableCell>
                  <TableCell>{asset.department?.name ?? '—'}</TableCell>
                  <TableCell>{[asset.building, asset.room].filter(Boolean).join(' · ')}</TableCell>
                  <TableCell><AssetStatusBadge status={asset.status} /></TableCell>
                  <TableCell><span className="text-xs text-slate-500">{formatDate(asset.updatedAt)}</span></TableCell>
                  <TableCell>
                    <Link to={`/assets/${asset.id}/edit`} aria-label={`Manage ${asset.name}`} className="inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <p className="text-xs text-slate-500">
        To resolve a repair, open the asset, choose Edit asset, set the status to In Store, and save. The change is written to the asset history automatically.
      </p>
    </div>
  );
}
