import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import { ClipboardList, PackageCheck, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AssetStatusBadge,
  Badge,
  Card,
  CardContent,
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
import type { Assignment } from '@/types';

export function AllotmentsPage() {
  const [view, setView] = useState<'active' | 'all'>('active');
  const query = useQuery({
    queryKey: ['assignments'],
    queryFn: () => apiFetch<{ assignments: Assignment[] }>('/assignments')
  });

  const assignments = useMemo(() => query.data?.assignments ?? [], [query.data?.assignments]);
  const active = useMemo(() => assignments.filter((assignment) => !assignment.endedAt), [assignments]);
  const rows = view === 'active' ? active : assignments;
  const recentReturns = assignments.filter((assignment) => assignment.endedAt && assignment.endReason === 'RETURNED').length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Allocation register"
        title="Allotments"
        description="Every current and historical assignment. An asset can have only one active holder at a time."
        actions={
          <Link to="/assets" className="inline-flex h-9 items-center gap-2 rounded-xl bg-brand-600 px-3 text-xs font-medium text-white hover:bg-brand-700">
            <PackageCheck className="h-3.5 w-3.5" /> Choose an asset to assign
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active allotments" value={active.length} hint="Equipment with a holder" icon={<PackageCheck className="h-5 w-5" />} tone="brand" />
        <StatCard label="Assignments on record" value={assignments.length} hint="Current and historical" icon={<ClipboardList className="h-5 w-5" />} tone="neutral" />
        <StatCard label="Returned" value={recentReturns} hint="Closed with a return" icon={<Undo2 className="h-5 w-5" />} tone="success" />
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pb-0">
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setView('active')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${view === 'active' ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              Active holders
            </button>
            <button
              type="button"
              onClick={() => setView('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${view === 'all' ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              All history
            </button>
          </div>
          <p className="text-xs text-slate-500">{rows.length} records</p>
        </CardContent>
        <div className="mt-4">
          {query.isLoading ? <div className="p-4"><LoadingState label="Loading allotments…" /></div> : query.isError ? (
            <div className="p-4"><ErrorState description="Allotments could not be loaded." onRetry={() => void query.refetch()} /></div>
          ) : rows.length === 0 ? (
            <EmptyState title={view === 'active' ? 'No active allotments' : 'No assignment history'} description="Assign an in-store asset from its detail page." icon={<ClipboardList className="h-5 w-5" />} />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Asset</TableHeaderCell>
                  <TableHeaderCell>Holder</TableHeaderCell>
                  <TableHeaderCell>Assigned by</TableHeaderCell>
                  <TableHeaderCell>Assigned</TableHeaderCell>
                  <TableHeaderCell>Ended</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((assignment) => (
                  <TableRow key={assignment.id}>
                    <TableCell>
                      <Link to={`/assets/${assignment.assetId}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{assignment.asset?.name ?? 'Asset'}</span>
                        <span className="font-mono text-[11px] text-slate-500">{assignment.asset?.assetCode}</span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{assignment.assignedTo?.fullName ?? '—'}</span>
                      <span className="block text-[11px] text-slate-400">{assignment.assignedTo?.email}</span>
                    </TableCell>
                    <TableCell>{assignment.assignedBy?.fullName ?? '—'}</TableCell>
                    <TableCell><span className="text-xs text-slate-500">{formatDate(assignment.assignedAt)}</span></TableCell>
                    <TableCell><span className="text-xs text-slate-500">{assignment.endedAt ? formatDate(assignment.endedAt) : '—'}</span></TableCell>
                    <TableCell>
                      {assignment.endedAt ? (
                        <Badge tone="muted">{assignment.endReason?.replaceAll('_', ' ') ?? 'Ended'}</Badge>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Badge tone="success">Active</Badge>
                          {assignment.asset ? <AssetStatusBadge status={assignment.asset.status} /> : null}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
