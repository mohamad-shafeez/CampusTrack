import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatInrWhole } from '@campustrack/shared';
import {
  Activity,
  ArrowLeftRight,
  Boxes,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  PackageCheck,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShoppingCart,
  Users,
  Wrench
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api-client';
import type { DashboardData } from '@/types';
import { reservationLabel, reservationTone } from '@/lib/ui';

function StatusBars({ counts }: { counts: Record<string, number> }) {
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0) || 1;
  const rows = [
    { key: 'IN_USE', label: 'In use', color: 'bg-brand-500' },
    { key: 'IN_STORE', label: 'In store', color: 'bg-success-600' },
    { key: 'UNDER_REPAIR', label: 'Under repair', color: 'bg-warning-600' },
    { key: 'DISPOSED', label: 'Disposed', color: 'bg-slate-400' }
  ];
  return (
    <div className="space-y-4">
      {rows.map((row) => {
        const value = counts[row.key] ?? 0;
        return (
          <div key={row.key}>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">{row.label}</span>
              <span className="text-slate-500">
                {value} · {Math.round((value / total) * 100)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${row.color}`} style={{ width: `${(value / total) * 100}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecentActivity({ items }: { items: DashboardData['activity'] }) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-slate-500">No activity has been recorded yet.</p>;
  }
  return (
    <ol className="space-y-3">
      {items.slice(0, 6).map((item) => (
        <li key={String(item.id)} className="flex gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm leading-5 text-slate-700">{item.summary}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {item.actor?.fullName ?? 'System'} · {formatDateTime(item.createdAt)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function OverviewPage() {
  const { user } = useAuth();
  const dashboard = useQuery({
    queryKey: ['dashboard', user?.id],
    queryFn: () => apiFetch<DashboardData>('/dashboard'),
    enabled: Boolean(user),
    staleTime: 30_000
  });

  if (dashboard.isLoading) {
    return <LoadingState label="Preparing your workspace…" />;
  }
  if (dashboard.isError || !dashboard.data) {
    return (
      <ErrorState
        title="The workspace could not load"
        description="Check the API connection and try again."
        onRetry={() => void dashboard.refetch()}
      />
    );
  }

  const data = dashboard.data;
  const role = user?.role ?? data.role;
  const firstName = user?.fullName.split(' ')[0] ?? 'there';
  const statusCounts =
    role === 'ADMIN' ? data.snapshot?.totals.status ?? {} : data.status ?? {};

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow={role === 'ADMIN' ? 'Administration overview' : role === 'DEPARTMENT_HEAD' ? 'Department overview' : 'My workspace'}
        title={`Good to see you, ${firstName}`}
        description={
          role === 'ADMIN'
            ? 'A live view of college assets, approvals, transfers, reservations, and compliance reminders.'
            : role === 'DEPARTMENT_HEAD'
              ? 'Your department assets, people, and requests in one place.'
              : 'Your allotted assets, bookings, and updates from the asset office.'
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void dashboard.refetch()}
              loading={dashboard.isFetching}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
            <Button size="sm" onClick={() => (window.location.href = '/scan')} leftIcon={<QrCode className="h-3.5 w-3.5" />}>
              Scan QR
            </Button>
          </>
        }
      />

      {role === 'ADMIN' && data.snapshot ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="College asset summary">
          <StatCard label="Total assets" value={data.snapshot.totals.assets} hint="Registered, not deleted" icon={<Boxes className="h-5 w-5" />} />
          <StatCard label="Assets in use" value={data.snapshot.totals.allocated} hint="Currently allotted" icon={<PackageCheck className="h-5 w-5" />} tone="brand" />
          <StatCard label="In store" value={data.snapshot.totals.available} hint="Available to allot" icon={<Boxes className="h-5 w-5" />} tone="success" />
          <StatCard label="Under repair" value={data.snapshot.totals.repairs} hint="Temporarily unavailable" icon={<Wrench className="h-5 w-5" />} tone="warning" />
          <StatCard label="Purchase value" value={formatInrWhole(data.snapshot.totals.purchaseCost)} hint="Current registered assets" icon={<ShoppingCart className="h-5 w-5" />} tone="neutral" />
          <StatCard label="Pending transfers" value={data.pendingTransfers ?? 0} hint="Awaiting a decision" icon={<ArrowLeftRight className="h-5 w-5" />} tone="warning" />
          <StatCard label="Pending approvals" value={data.pendingRegistrations ?? 0} hint="Account requests" icon={<Users className="h-5 w-5" />} tone="brand" />
          <StatCard label="Warranty alerts" value={(data.snapshot.warranty.expiring ?? 0) + (data.snapshot.warranty.expired ?? 0)} hint="Expiring or expired" icon={<ShieldAlert className="h-5 w-5" />} tone="danger" />
        </section>
      ) : null}

      {role === 'DEPARTMENT_HEAD' ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Department summary">
          <StatCard label="Department assets" value={Object.values(data.status ?? {}).reduce((sum, value) => sum + value, 0)} hint="All statuses" icon={<Boxes className="h-5 w-5" />} />
          <StatCard label="Assets in use" value={data.status?.IN_USE ?? 0} hint="With staff" icon={<PackageCheck className="h-5 w-5" />} tone="brand" />
          <StatCard label="In store" value={data.status?.IN_STORE ?? 0} hint="Available to allot" icon={<Boxes className="h-5 w-5" />} tone="success" />
          <StatCard label="Department staff" value={data.staff ?? 0} hint="Active members" icon={<Users className="h-5 w-5" />} tone="neutral" />
          <StatCard label="Pending transfers" value={data.pendingTransfers ?? 0} hint="In or out of department" icon={<ArrowLeftRight className="h-5 w-5" />} tone="warning" />
          <StatCard label="Procurement queue" value={data.pendingProcurement ?? 0} hint="Needs review" icon={<ShoppingCart className="h-5 w-5" />} tone="brand" />
          <StatCard label="Warranty alerts" value={data.warrantyAlerts ?? 0} hint="Due within 30 days" icon={<ShieldAlert className="h-5 w-5" />} tone="danger" />
          <StatCard label="Under repair" value={data.status?.UNDER_REPAIR ?? 0} hint="Track repair status" icon={<Wrench className="h-5 w-5" />} tone="warning" />
        </section>
      ) : null}

      {role === 'STAFF' ? (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="My summary">
          <StatCard label="My assets" value={data.assignments?.length ?? 0} hint="Currently allotted" icon={<PackageCheck className="h-5 w-5" />} />
          <StatCard label="Upcoming bookings" value={data.reservations?.length ?? 0} hint="Requested or approved" icon={<CalendarClock className="h-5 w-5" />} tone="brand" />
          <StatCard label="Open transfers" value={data.transfers?.filter((transfer) => transfer.status === 'REQUESTED').length ?? 0} hint="Awaiting decision" icon={<ArrowLeftRight className="h-5 w-5" />} tone="warning" />
          <StatCard label="Unread updates" value={data.unread ?? 0} hint="Notifications" icon={<Activity className="h-5 w-5" />} tone="neutral" />
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-6">
          {role !== 'STAFF' ? (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>Asset mix</CardTitle>
                  <CardDescription>Current disposition across the asset register.</CardDescription>
                </div>
                <Link to="/assets" className="text-xs font-medium text-brand-700 hover:text-brand-800">
                  Open register
                </Link>
              </CardHeader>
              <CardContent>
                <StatusBars counts={statusCounts} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>My allotted assets</CardTitle>
                  <CardDescription>Equipment currently assigned to you.</CardDescription>
                </div>
                <Link to="/my-assets" className="text-xs font-medium text-brand-700 hover:text-brand-800">
                  View all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.assignments && data.assignments.length > 0 ? (
                  data.assignments.slice(0, 5).map((assignment) => (
                    <Link
                      key={assignment.id}
                      to={`/assets/${assignment.assetId}`}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 hover:border-brand-200 hover:bg-brand-50/40"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                        <PackageCheck className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{assignment.asset?.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{assignment.asset?.assetCode}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </Link>
                  ))
                ) : (
                  <EmptyState
                    title="No assets allotted"
                    description="When the department assigns equipment to you, it will appear here."
                    icon={<PackageCheck className="h-5 w-5" />}
                  />
                )}
              </CardContent>
            </Card>
          )}

          {role === 'STAFF' && data.reservations && data.reservations.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Upcoming bookings</CardTitle>
                <CardDescription>Shared equipment you have requested.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.reservations.slice(0, 5).map((reservation) => (
                  <div key={reservation.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{reservation.asset?.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(reservation.startAt)} → {formatDateTime(reservation.endAt)}
                      </p>
                    </div>
                    <Badge tone={reservationTone(reservation.status)}>{reservationLabel(reservation.status)}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {role !== 'STAFF' && data.snapshot?.byDepartment && data.snapshot.byDepartment.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Department footprint</CardTitle>
                <CardDescription>Asset counts and purchase value by department.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.snapshot.byDepartment.map((department) => {
                  const max = Math.max(...(data.snapshot?.byDepartment ?? []).map((row) => row.count), 1);
                  return (
                    <div key={department.id} className="grid grid-cols-[1fr_auto] gap-2">
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                          <span className="font-medium text-slate-700">{department.name}</span>
                          <span className="text-slate-500">{department.count}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-500" style={{ width: `${(department.count / max) * 100}%` }} />
                        </div>
                      </div>
                      <span className="pt-0.5 text-xs text-slate-400">{formatInrWhole(department.cost)}</span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>
                  {role === 'STAFF' ? 'Your updates' : role === 'DEPARTMENT_HEAD' ? 'Department activity' : 'Recent activity'}
                </CardTitle>
                <CardDescription>
                  {role === 'STAFF'
                    ? 'Notifications about your assets and requests.'
                    : role === 'DEPARTMENT_HEAD'
                      ? 'Latest accountable actions in your department.'
                      : 'Latest accountable actions across the college.'}
                </CardDescription>
              </div>
              {role === 'ADMIN' ? (
                <Link to="/activity" className="text-xs font-medium text-brand-700 hover:text-brand-800">
                  View log
                </Link>
              ) : null}
            </CardHeader>
            <CardContent>
              {role === 'ADMIN' ? (
                <RecentActivity items={data.activity} />
              ) : role === 'DEPARTMENT_HEAD' ? (
                <RecentActivity items={data.recentActivity} />
              ) : null}
              {role === 'STAFF' ? (
                <div className="space-y-2">
                  {(data.notifications ?? []).slice(0, 6).map((notification) => (
                    <Link
                      key={notification.id}
                      to={notification.linkUrl ?? '/notifications'}
                      className="block rounded-xl border border-slate-100 p-3 hover:bg-slate-50"
                    >
                      <p className="text-sm font-medium text-slate-800">{notification.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{notification.body}</p>
                    </Link>
                  ))}
                  {(data.notifications ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">You are all caught up.</p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
              <CardDescription>Common next steps for your role.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {role === 'STAFF' ? (
                <>
                  <Link to="/reservations" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <CalendarClock className="mb-2 h-4 w-4 text-brand-600" />
                    Reserve equipment
                  </Link>
                  <Link to="/procurement" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <ShoppingCart className="mb-2 h-4 w-4 text-brand-600" />
                    Request purchase
                  </Link>
                  <Link to="/transfers" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <ArrowLeftRight className="mb-2 h-4 w-4 text-brand-600" />
                    Transfer asset
                  </Link>
                  <Link to="/warranty" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <ShieldAlert className="mb-2 h-4 w-4 text-brand-600" />
                    Check warranty
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/assets/new" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <Boxes className="mb-2 h-4 w-4 text-brand-600" />
                    Register asset
                  </Link>
                  <Link to="/verification" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <ClipboardCheck className="mb-2 h-4 w-4 text-brand-600" />
                    Start verification
                  </Link>
                  <Link to="/transfers" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <ArrowLeftRight className="mb-2 h-4 w-4 text-brand-600" />
                    Review transfers
                  </Link>
                  <Link to="/reports" className="rounded-xl border border-slate-200 p-3 text-xs font-medium text-slate-700 hover:border-brand-200 hover:bg-brand-50/50">
                    <Clock3 className="mb-2 h-4 w-4 text-brand-600" />
                    Export report
                  </Link>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Workspace scope</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-5 text-slate-500">
              <p className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                {role === 'ADMIN' ? 'College-wide access' : role === 'DEPARTMENT_HEAD' ? 'Department-isolated access' : 'Personal asset access'}
              </p>
              <p className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-success-600" />
                Server-enforced permissions
              </p>
              <p className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-warning-600" />
                Append-only asset history
              </p>
              {user?.department ? <p className="pt-1 text-slate-400">{user.department.name}</p> : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
