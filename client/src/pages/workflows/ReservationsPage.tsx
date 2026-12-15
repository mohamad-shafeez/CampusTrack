import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@campustrack/shared';
import { CalendarClock, Check, LogOut, Plus, RotateCcw, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Select,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  Input
} from '@/components/ui';
import { useBookableAssets } from '@/hooks/useEntityOptions';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Reservation } from '@/types';
import { reservationLabel, reservationTone } from '@/lib/ui';

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function defaultStart(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return toLocalInput(date);
}

function defaultEnd(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return toLocalInput(date);
}

interface CalendarReservation {
  id: string;
  assetId: string;
  startAt: string;
  endAt: string;
  asset?: { name: string; assetCode: string };
}

export function ReservationsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [startAt, setStartAt] = useState(defaultStart());
  const [endAt, setEndAt] = useState(defaultEnd());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [rejectTarget, setRejectTarget] = useState<Reservation | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const reservations = useQuery({
    queryKey: ['reservations'],
    queryFn: () => apiFetch<{ reservations: Reservation[] }>('/reservations')
  });
  const bookable = useBookableAssets();
  const calendar = useQuery({
    queryKey: ['reservation-calendar'],
    queryFn: () => {
      const from = new Date();
      const to = new Date(Date.now() + 21 * 86_400_000);
      return apiFetch<{ reservations: CalendarReservation[] }>(
        `/reservations/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
      );
    }
  });

  const rows = useMemo(() => {
    const list = reservations.data?.reservations ?? [];
    return statusFilter ? list.filter((reservation) => reservation.status === statusFilter) : list;
  }, [reservations.data?.reservations, statusFilter]);

  const requested = (reservations.data?.reservations ?? []).filter((reservation) => reservation.status === 'REQUESTED').length;
  const checkedOut = (reservations.data?.reservations ?? []).filter((reservation) => ['CHECKED_OUT', 'OVERDUE'].includes(reservation.status)).length;
  const active = (reservations.data?.reservations ?? []).filter((reservation) => ['APPROVED', 'CHECKED_OUT', 'OVERDUE'].includes(reservation.status)).length;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['reservations'] }),
      queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['notification-count'] })
    ]);
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/reservations', {
        method: 'POST',
        body: JSON.stringify({
          assetId,
          purpose,
          startAt: new Date(startAt).toISOString(),
          endAt: new Date(endAt).toISOString()
        })
      });
      toast.success('Reservation request submitted');
      setRequestOpen(false);
      setAssetId('');
      setPurpose('');
      setStartAt(defaultStart());
      setEndAt(defaultEnd());
      await refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The reservation could not be submitted.');
    } finally {
      setSaving(false);
    }
  }

  async function act(reservation: Reservation, action: string, label: string) {
    try {
      await apiFetch(`/reservations/${reservation.id}/${action}`, { method: 'POST' });
      toast.success(label);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The reservation could not be updated.');
    }
  }

  async function reject(event: FormEvent) {
    event.preventDefault();
    if (!rejectTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/reservations/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason })
      });
      toast.success('Reservation rejected');
      setRejectTarget(null);
      setRejectReason('');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The reservation could not be rejected.');
    } finally {
      setSaving(false);
    }
  }

  const manager = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return date;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Shared equipment"
        title="Reservations"
        description="Book bookable assets for a defined window. Overlapping approved reservations are rejected by a database exclusion constraint."
        actions={
          <Button size="sm" onClick={() => setRequestOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" />}>
            New reservation
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Requests awaiting approval" value={requested} hint="Department decision needed" icon={<CalendarClock className="h-5 w-5" />} tone="warning" />
        <StatCard label="Active bookings" value={active} hint="Approved or checked out" icon={<CalendarClock className="h-5 w-5" />} tone="brand" />
        <StatCard label="Out now" value={checkedOut} hint="Checked out or overdue" icon={<LogOut className="h-5 w-5" />} tone="danger" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Next 14 days</CardTitle>
          <CardDescription>Approved, checked-out, and overdue bookings across your scope.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="app-scrollbar flex gap-2 overflow-x-auto pb-2">
            {days.map((day) => {
              const items = (calendar.data?.reservations ?? []).filter((reservation) => {
                const start = new Date(reservation.startAt);
                const end = new Date(reservation.endAt);
                return start < new Date(day.getTime() + 86_400_000) && end > day;
              });
              return (
                <div key={day.toISOString()} className="min-w-[140px] flex-1 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {day.toLocaleDateString('en-IN', { weekday: 'short' })}
                  </p>
                  <p className="text-sm font-semibold text-slate-800">{day.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</p>
                  <div className="mt-2 space-y-1">
                    {items.slice(0, 3).map((reservation) => (
                      <p key={reservation.id} className="truncate rounded-md bg-brand-50 px-1.5 py-1 text-[10px] font-medium text-brand-700">
                        {reservation.asset?.name}
                      </p>
                    ))}
                    {items.length > 3 ? <p className="text-[10px] text-slate-400">+{items.length - 3} more</p> : null}
                    {items.length === 0 ? <p className="text-[10px] text-slate-400">Available</p> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <div className="w-full max-w-xs">
            <Select label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All reservations</option>
              <option value="REQUESTED">Requested</option>
              <option value="APPROVED">Approved</option>
              <option value="CHECKED_OUT">Checked out</option>
              <option value="OVERDUE">Overdue</option>
              <option value="RETURNED">Returned</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </div>
          <p className="pb-2 text-xs text-slate-500">{rows.length} records</p>
        </div>

        {reservations.isLoading ? <div className="p-4"><LoadingState label="Loading reservations…" /></div> : reservations.isError ? (
          <div className="p-4"><ErrorState description="Reservations could not be loaded." onRetry={() => void reservations.refetch()} /></div>
        ) : rows.length === 0 ? (
          <EmptyState title="No reservations" description="Create a request for a bookable asset." icon={<CalendarClock className="h-5 w-5" />} />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Asset</TableHeaderCell>
                <TableHeaderCell>Requested by</TableHeaderCell>
                <TableHeaderCell>Window</TableHeaderCell>
                <TableHeaderCell>Purpose</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((reservation) => {
                const isOwner = reservation.requestedByUserId === user?.id;
                const canDecide = reservation.status === 'REQUESTED' && manager;
                return (
                  <TableRow key={reservation.id}>
                    <TableCell>
                      <Link to={`/assets/${reservation.assetId}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{reservation.asset?.name}</span>
                        <span className="font-mono text-[11px] text-slate-500">{reservation.asset?.assetCode}</span>
                      </Link>
                    </TableCell>
                    <TableCell>{reservation.requestedBy?.fullName ?? '—'}</TableCell>
                    <TableCell>
                      <span className="text-xs text-slate-700">{formatDateTime(reservation.startAt)}</span>
                      <span className="block text-[11px] text-slate-400">to {formatDateTime(reservation.endAt)}</span>
                    </TableCell>
                    <TableCell><span className="block max-w-xs text-xs text-slate-600">{reservation.purpose}</span></TableCell>
                    <TableCell>
                      <Badge tone={reservationTone(reservation.status)}>{reservationLabel(reservation.status)}</Badge>
                      {reservation.rejectionReason ? <span className="mt-1 block max-w-xs text-[10px] text-slate-400">{reservation.rejectionReason}</span> : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        {canDecide ? (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => void act(reservation, 'approve', 'Reservation approved')} leftIcon={<Check className="h-3.5 w-3.5" />}>Approve</Button>
                            <Button variant="ghost" size="sm" onClick={() => { setRejectTarget(reservation); setRejectReason(''); }} leftIcon={<X className="h-3.5 w-3.5" />}>Reject</Button>
                          </>
                        ) : null}
                        {reservation.status === 'APPROVED' && manager ? (
                          <Button variant="ghost" size="sm" onClick={() => void act(reservation, 'checkout', 'Equipment checked out')} leftIcon={<LogOut className="h-3.5 w-3.5" />}>Check out</Button>
                        ) : null}
                        {['CHECKED_OUT', 'OVERDUE'].includes(reservation.status) && (isOwner || manager) ? (
                          <Button variant="ghost" size="sm" onClick={() => void act(reservation, 'return', 'Equipment returned')} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>Return</Button>
                        ) : null}
                        {['REQUESTED', 'APPROVED'].includes(reservation.status) && (isOwner || manager) ? (
                          <Button variant="ghost" size="sm" onClick={() => void act(reservation, 'cancel', 'Reservation cancelled')}>Cancel</Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title="Request a reservation"
        description="Choose a bookable asset and a future window. A department manager must approve it."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRequestOpen(false)}>Cancel</Button>
            <Button form="reservation-form" type="submit" loading={saving}>Request reservation</Button>
          </>
        }
      >
        <form id="reservation-form" className="space-y-4" onSubmit={submitRequest}>
          <Select label="Bookable asset" value={assetId} onChange={(event) => setAssetId(event.target.value)} required>
            <option value="">Choose equipment</option>
            {(bookable.data?.assets ?? []).map((asset) => (
              <option key={asset.id} value={asset.id}>{asset.name} · {asset.assetCode} · {asset.department?.name}</option>
            ))}
          </Select>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Start" type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required />
            <Input label="End" type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} required />
          </div>
          <Textarea label="Purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Class, workshop, event, or project" required />
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject reservation"
        description="The requester is notified immediately."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" form="reject-reservation-form" type="submit" loading={saving}>Reject</Button>
          </>
        }
      >
        <form id="reject-reservation-form" className="space-y-4" onSubmit={reject}>
          <Input label="Reason" value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} required />
        </form>
      </Dialog>
    </div>
  );
}
