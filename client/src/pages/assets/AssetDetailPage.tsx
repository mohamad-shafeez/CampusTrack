import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatDateTime, formatInrWhole } from '@campustrack/shared';
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  MapPin,
  PackageCheck,
  Printer,
  QrCode,
  RotateCcw,
  ShieldAlert,
  UserCheck,
  Wrench
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AssetStatusBadge,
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
  Input,
  LoadingState,
  PageHeader,
  Select,
  Textarea
} from '@/components/ui';
import { DepartmentSelect } from '@/components/EntitySelects';
import { useDirectory } from '@/hooks/useEntityOptions';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError, apiUrl } from '@/services/api-client';
import type { AssetDetail, Assignment } from '@/types';
import { humanize, reservationLabel, reservationTone } from '@/lib/ui';

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
        <div className="mt-0.5 text-sm text-slate-800">{value}</div>
      </div>
    </div>
  );
}

function HistoryTimeline({ history }: { history: AssetDetail['history'] }) {
  if (history.length === 0) {
    return <p className="text-sm text-slate-500">No history has been recorded for this asset.</p>;
  }
  return (
    <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-slate-200">
      {history.map((event) => (
        <li key={String(event.id)} className="relative flex gap-4">
          <span className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface text-slate-500">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-slate-800">{event.summary}</p>
              <Badge tone="muted">{humanize(event.eventType)}</Badge>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {event.actor?.fullName ?? 'System'} · {formatDateTime(event.occurredAt)}
              {event.toStatus ? ` · ${event.toStatus.replaceAll('_', ' ')}` : ''}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

type ActionModal = 'assign' | 'return' | 'transfer' | 'handover' | null;

export function AssetDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [modal, setModal] = useState<ActionModal>(null);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [condition, setCondition] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [targetType, setTargetType] = useState<'user' | 'department'>('user');
  const [targetDepartmentId, setTargetDepartmentId] = useState('');
  const [targetUserId, setTargetUserId] = useState('');
  const [reason, setReason] = useState('');

  const detail = useQuery({
    queryKey: ['asset', id],
    queryFn: () => apiFetch<AssetDetail>(`/assets/${id}`),
    enabled: Boolean(id)
  });

  const asset = detail.data?.asset;
  const directory = useDirectory();

  const canManage =
    user?.role === 'ADMIN' ||
    (user?.role === 'DEPARTMENT_HEAD' && user.departmentId === asset?.departmentId);
  const isHolder = Boolean(detail.data?.currentHolder?.assignedToUserId === user?.id);
  const current = detail.data?.currentHolder ?? null;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['asset', id] }),
      queryClient.invalidateQueries({ queryKey: ['assets'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['transfers'] }),
      queryClient.invalidateQueries({ queryKey: ['notification-count'] })
    ]);
  }

  async function submitAction(path: string, payload: Record<string, unknown>, message: string) {
    setActing(true);
    setActionError('');
    try {
      await apiFetch(path, { method: 'POST', body: JSON.stringify(payload) });
      toast.success(message);
      setModal(null);
      setAssigneeId('');
      setAssignNotes('');
      setCondition('');
      setReturnNotes('');
      setTargetUserId('');
      setReason('');
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'The action could not be completed.');
    } finally {
      setActing(false);
    }
  }

  function openTransfer() {
    setTargetType(user?.role === 'STAFF' ? 'user' : 'department');
    setTargetDepartmentId(asset?.departmentId ?? '');
    setTargetUserId('');
    setReason('');
    setActionError('');
    setModal('transfer');
  }

  if (detail.isLoading) {
    return <LoadingState label="Loading asset record…" />;
  }
  if (detail.isError || !detail.data || !asset) {
    return (
      <ErrorState
        title="Asset unavailable"
        description="The asset does not exist or is outside your permitted scope."
        onRetry={() => void detail.refetch()}
      />
    );
  }

  const holder = current?.holder ?? null;
  const activeAssignment = detail.data.assignments.find((assignment) => !assignment.endedAt);
  const targetUsers = (directory.data?.users ?? []).filter(
    (person) =>
      person.id !== user?.id &&
      (!targetDepartmentId || person.departmentId === targetDepartmentId) &&
      (user?.role === 'ADMIN' || person.departmentId === user?.departmentId)
  );

  async function onAssign(event: FormEvent) {
    event.preventDefault();
    await submitAction(`/assets/${asset!.id}/assign`, { assignedToUserId: assigneeId, notes: assignNotes || undefined }, 'Asset assigned');
  }

  async function onReturn(event: FormEvent) {
    event.preventDefault();
    await submitAction(`/assets/${asset!.id}/return`, { condition: condition || undefined, notes: returnNotes || undefined }, 'Asset returned to store');
  }

  async function onTransfer(event: FormEvent) {
    event.preventDefault();
    await submitAction(
      '/transfers',
      {
        assetId: asset!.id,
        ...(targetType === 'department' ? { targetDepartmentId } : { targetUserId }),
        reason
      },
      'Transfer request submitted'
    );
  }

  async function onHandover(event: FormEvent) {
    event.preventDefault();
    if (!activeAssignment) {
      return;
    }
    setActing(true);
    setActionError('');
    try {
      await apiFetch(`/assignments/${activeAssignment.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ checklist: { received: true, conditionChecked: true }, note: 'Handover confirmed by holder' })
      });
      toast.success('Handover confirmed');
      setModal(null);
      await refresh();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Handover confirmation failed.');
    } finally {
      setActing(false);
    }
  }

  async function copyPublicLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/a/${asset!.publicToken}`);
    toast.success('Public asset link copied');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={asset.assetCode}
        title={asset.name}
        description={`${asset.category?.name ?? 'Asset'} · ${asset.department?.name ?? 'Department'}`}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)} leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
              Back
            </Button>
            {canManage ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => void copyPublicLink()} leftIcon={<Copy className="h-3.5 w-3.5" />}>
                  Copy link
                </Button>
                <Button variant="secondary" size="sm" onClick={() => window.open(apiUrl(`/assets/${asset.id}/printable-label`), '_blank', 'noopener')} leftIcon={<Printer className="h-3.5 w-3.5" />}>
                  Print label
                </Button>
              </>
            ) : null}
            {canManage ? (
              <Button size="sm" onClick={() => navigate(`/assets/${asset.id}/edit`)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>
                Edit asset
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <AssetStatusBadge status={asset.status} />
        <Badge tone={asset.isBookable ? 'info' : 'muted'}>{asset.isBookable ? 'Reservable' : 'Not bookable'}</Badge>
        {asset.status === 'IN_USE' && holder ? (
          <Badge tone="success"><UserCheck className="h-3.5 w-3.5" /> Held by {holder.fullName}</Badge>
        ) : null}
        {detail.data.warranty?.warrantyEnd ? (
          <Badge tone={new Date(detail.data.warranty.warrantyEnd) < new Date() ? 'danger' : 'warning'}>
            <ShieldAlert className="h-3.5 w-3.5" /> Warranty {new Date(detail.data.warranty.warrantyEnd) < new Date() ? 'expired' : 'ends'} {formatDate(detail.data.warranty.warrantyEnd)}
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.85fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Asset profile</CardTitle>
                <CardDescription>Identity, location, and purchase details.</CardDescription>
              </div>
              <QrCode className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <InfoRow icon={<Building2 className="h-4 w-4" />} label="Department" value={asset.department?.name ?? '—'} />
              <InfoRow icon={<PackageCheck className="h-4 w-4" />} label="Category" value={asset.category?.name ?? '—'} />
              <InfoRow icon={<MapPin className="h-4 w-4" />} label="Location" value={[asset.building, asset.room].filter(Boolean).join(' · ') || asset.room} />
              <InfoRow icon={<FileText className="h-4 w-4" />} label="Serial number" value={<span className="font-mono text-xs">{asset.serialNumber ?? 'Not recorded'}</span>} />
              <InfoRow icon={<CalendarClock className="h-4 w-4" />} label="Purchase date" value={formatDate(asset.purchaseDate)} />
              <InfoRow icon={<FileText className="h-4 w-4" />} label="Purchase value" value={formatInrWhole(Number(asset.purchaseCost))} />
              <InfoRow icon={<Wrench className="h-4 w-4" />} label="Manufacturer / model" value={[asset.manufacturer, asset.model].filter(Boolean).join(' ') || '—'} />
              <InfoRow icon={<FileText className="h-4 w-4" />} label="Vendor" value={asset.vendor ?? '—'} />
            </CardContent>
            {asset.description ? (
              <div className="border-t border-slate-100 px-6 py-4">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Description</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{asset.description}</p>
              </div>
            ) : null}
            {asset.status === 'DISPOSED' && asset.disposalReason ? (
              <div className="border-t border-danger-100 bg-danger-50/40 px-6 py-4">
                <p className="text-[11px] font-medium uppercase tracking-wide text-danger-600">Disposal reason</p>
                <p className="mt-1 text-sm leading-6 text-danger-700">{asset.disposalReason}</p>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Accountability</CardTitle>
                <CardDescription>Current holder, assignment terms, and available actions.</CardDescription>
              </div>
              {current ? <Badge tone="success">Currently allotted</Badge> : <Badge tone="muted">In store</Badge>}
            </CardHeader>
            <CardContent className="space-y-4">
              {current && holder ? (
                <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{holder.fullName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{holder.email}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Assigned {formatDateTime(current.assignedAt)}
                        {current.handoverConfirmedAt ? ' · handover confirmed' : ' · handover pending'}
                      </p>
                    </div>
                    <Badge tone={current.handoverConfirmedAt ? 'success' : 'warning'}>
                      {current.handoverConfirmedAt ? 'Confirmed' : 'Awaiting confirmation'}
                    </Badge>
                  </div>
                  {current.purposeNotes ? <p className="mt-2 text-xs text-slate-600">{current.purposeNotes}</p> : null}
                  {isHolder && !current.handoverConfirmedAt ? (
                    <Button size="sm" className="mt-3" onClick={() => { setActionError(''); setModal('handover'); }} leftIcon={<BadgeCheck className="h-3.5 w-3.5" />}>
                      Confirm handover
                    </Button>
                  ) : null}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                  This asset is not currently allotted. A department manager can assign it to an active staff member.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {canManage && !current && asset.status !== 'DISPOSED' && asset.status !== 'UNDER_REPAIR' ? (
                  <Button size="sm" onClick={() => { setActionError(''); setModal('assign'); }} leftIcon={<UserCheck className="h-3.5 w-3.5" />}>
                    Assign asset
                  </Button>
                ) : null}
                {canManage && current ? (
                  <Button size="sm" variant="secondary" onClick={() => { setActionError(''); setModal('return'); }} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                    Record return
                  </Button>
                ) : null}
                {current && (canManage || isHolder) ? (
                  <Button size="sm" variant="secondary" onClick={openTransfer} leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}>
                    Request transfer
                  </Button>
                ) : null}
                {canManage ? (
                  <Button size="sm" variant="ghost" onClick={() => window.open(apiUrl(`/assets/${asset.id}/qr?format=png`), '_blank', 'noopener')} leftIcon={<Download className="h-3.5 w-3.5" />}>
                    Download QR
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Asset history</CardTitle>
              <CardDescription>Append-only timeline from registration to today.</CardDescription>
            </CardHeader>
            <CardContent>
              <HistoryTimeline history={detail.data.history} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>QR identity</CardTitle>
                <CardDescription>Public scan page and printable label.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-center">
                <div className="mx-auto w-full max-w-[220px] rounded-2xl border border-slate-200 bg-surface p-4">
                  <img src={apiUrl(`/assets/${asset.id}/qr`)} alt={`QR code for ${asset.assetCode}`} className="h-auto w-full" />
                  <p className="mt-3 font-mono text-xs font-semibold text-slate-800">{asset.assetCode}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">Scan for public asset details</p>
                </div>
                <Button variant="secondary" className="w-full" onClick={() => window.open(apiUrl(`/assets/${asset.id}/printable-label`), '_blank', 'noopener')} leftIcon={<Printer className="h-4 w-4" />}>
                  Open printable label
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div>
                <CardTitle>Warranty and service</CardTitle>
                <CardDescription>Coverage and next service date.</CardDescription>
              </div>
              {canManage ? (
                <Link to="/warranty" className="text-xs font-medium text-brand-700 hover:text-brand-800">
                  Manage
                </Link>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {detail.data.warranty ? (
                <>
                  <InfoRow icon={<ShieldAlert className="h-4 w-4" />} label="Warranty ends" value={detail.data.warranty.warrantyEnd ? formatDate(detail.data.warranty.warrantyEnd) : 'Not set'} />
                  <InfoRow icon={<Wrench className="h-4 w-4" />} label="Next service" value={detail.data.warranty.nextServiceAt ? formatDate(detail.data.warranty.nextServiceAt) : 'Not scheduled'} />
                  <InfoRow icon={<Building2 className="h-4 w-4" />} label="Service provider" value={detail.data.warranty.serviceProvider ?? 'Not recorded'} />
                </>
              ) : (
                <EmptyState
                  title="No warranty record"
                  description="Add coverage dates from the Warranty page to receive reminders."
                  icon={<ShieldAlert className="h-5 w-5" />}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reservations</CardTitle>
              <CardDescription>Bookings associated with this asset.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {detail.data.reservations.length === 0 ? (
                <p className="text-sm text-slate-500">No reservations have been made.</p>
              ) : (
                detail.data.reservations.slice(0, 5).map((reservation) => (
                  <div key={reservation.id} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-slate-800">{reservation.requestedBy?.fullName ?? 'Staff booking'}</p>
                      <Badge tone={reservationTone(reservation.status)}>{reservationLabel(reservation.status)}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {formatDateTime(reservation.startAt)} → {formatDateTime(reservation.endAt)}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Assignment history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {detail.data.assignments.length === 0 ? (
                <p className="text-sm text-slate-500">No assignments recorded.</p>
              ) : (
                detail.data.assignments.slice(0, 5).map((assignment: Assignment) => (
                  <div key={assignment.id} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-slate-800">{assignment.assignedTo?.fullName ?? 'Staff member'}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {formatDate(assignment.assignedAt)} → {assignment.endedAt ? formatDate(assignment.endedAt) : 'Present'}
                    </p>
                    {assignment.endReason ? <Badge tone="muted" className="mt-2">{humanize(assignment.endReason)}</Badge> : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={modal === 'assign'}
        onClose={() => setModal(null)}
        title="Assign this asset"
        description="The receiver must be an active member of the asset's department."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" form="assign-form" loading={acting}>Assign asset</Button>
          </>
        }
      >
        <form id="assign-form" className="space-y-4" onSubmit={onAssign}>
          <Select label="Assign to" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} required>
            <option value="">Choose a staff member</option>
            {(directory.data?.users ?? [])
              .filter((person) => person.departmentId === asset.departmentId)
              .map((person) => (
                <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>
              ))}
          </Select>
          <Textarea label="Purpose notes" value={assignNotes} onChange={(event) => setAssignNotes(event.target.value)} placeholder="Project, lab, or teaching use" />
          {actionError ? <p className="text-xs text-danger-700">{actionError}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={modal === 'return'}
        onClose={() => setModal(null)}
        title="Record asset return"
        description="The assignment closes immediately and the asset returns to store."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" form="return-form" loading={acting}>Record return</Button>
          </>
        }
      >
        <form id="return-form" className="space-y-4" onSubmit={onReturn}>
          <Input label="Condition" value={condition} onChange={(event) => setCondition(event.target.value)} placeholder="Good, minor wear, damaged…" />
          <Textarea label="Return notes" value={returnNotes} onChange={(event) => setReturnNotes(event.target.value)} />
          {actionError ? <p className="text-xs text-danger-700">{actionError}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={modal === 'transfer'}
        onClose={() => setModal(null)}
        title="Request an asset transfer"
        description="A transfer keeps a single accountable holder and records the move in history."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" form="transfer-form" loading={acting}>Submit request</Button>
          </>
        }
      >
        <form id="transfer-form" className="space-y-4" onSubmit={onTransfer}>
          <Select label="Transfer to" value={targetType} onChange={(event) => setTargetType(event.target.value as 'user' | 'department')}>
            <option value="user">A specific person</option>
            {user?.role !== 'STAFF' ? <option value="department">A department</option> : null}
          </Select>
          {targetType === 'department' ? (
            <DepartmentSelect value={targetDepartmentId} onChange={setTargetDepartmentId} label="Receiving department" publicOnly required />
          ) : (
            <>
              <DepartmentSelect
                value={targetDepartmentId}
                onChange={setTargetDepartmentId}
                label="Receiving department (filter)"
                publicOnly
                includeAll
              />
              <Select label="Receiving person" value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} required>
                <option value="">Choose an active user</option>
                {targetUsers.map((person) => (
                  <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>
                ))}
              </Select>
            </>
          )}
          <Textarea label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this asset is moving" required />
          {actionError ? <p className="text-xs text-danger-700">{actionError}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={modal === 'handover'}
        onClose={() => setModal(null)}
        title="Confirm handover"
        description="Confirm that you have received this asset and checked its condition."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" form="handover-form" loading={acting}>Confirm receipt</Button>
          </>
        }
      >
        <form id="handover-form" className="space-y-4" onSubmit={onHandover}>
          <div className="rounded-xl border border-warning-100 bg-warning-50 p-4 text-sm text-warning-700">
            By confirming, you accept accountability for this asset until it is returned or transferred.
          </div>
          {actionError ? <p className="text-xs text-danger-700">{actionError}</p> : null}
        </form>
      </Dialog>
    </div>
  );
}
