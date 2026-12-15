import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@campustrack/shared';
import { ArrowLeftRight, Check, Plus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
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
  Textarea
} from '@/components/ui';
import { DepartmentSelect } from '@/components/EntitySelects';
import { useDirectory } from '@/hooks/useEntityOptions';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Asset, Transfer } from '@/types';
import { transferLabel, transferTone } from '@/lib/ui';

const statuses = ['REQUESTED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;

export function TransfersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [targetType, setTargetType] = useState<'user' | 'department'>('user');
  const [targetDepartmentId, setTargetDepartmentId] = useState('');
  const [targetUserId, setTargetUserId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [decision, setDecision] = useState<{ transfer: Transfer; action: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = useState('');

  const transfers = useQuery({
    queryKey: ['transfers'],
    queryFn: () => apiFetch<{ transfers: Transfer[] }>('/transfers')
  });
  const assets = useQuery({
    queryKey: ['assets', 'transfer-options'],
    queryFn: () => apiFetch<{ items: Asset[] }>('/assets?status=IN_USE&pageSize=100&sort=name&direction=asc')
  });
  const directory = useDirectory();

  const rows = useMemo(() => {
    const list = transfers.data?.transfers ?? [];
    return statusFilter ? list.filter((transfer) => transfer.status === statusFilter) : list;
  }, [transfers.data?.transfers, statusFilter]);

  const openCount = (transfers.data?.transfers ?? []).filter((transfer) => transfer.status === 'REQUESTED').length;
  const completedCount = (transfers.data?.transfers ?? []).filter((transfer) => transfer.status === 'COMPLETED').length;

  const targetUsers = (directory.data?.users ?? []).filter(
    (person) =>
      person.id !== user?.id &&
      (!targetDepartmentId || person.departmentId === targetDepartmentId) &&
      (user?.role === 'ADMIN' || person.departmentId === user?.departmentId)
  );

  function resetForm() {
    setAssetId('');
    setTargetType('user');
    setTargetDepartmentId('');
    setTargetUserId('');
    setReason('');
    setError('');
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/transfers', {
        method: 'POST',
        body: JSON.stringify({
          assetId,
          ...(targetType === 'department'
            ? { targetDepartmentId }
            : { targetUserId, ...(targetDepartmentId ? { targetDepartmentId } : {}) }),
          reason
        })
      });
      toast.success('Transfer request submitted');
      setRequestOpen(false);
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ['transfers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notification-count'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The transfer request could not be submitted.');
    } finally {
      setSaving(false);
    }
  }

  async function submitDecision(event: FormEvent) {
    event.preventDefault();
    if (!decision) return;
    setSaving(true);
    try {
      await apiFetch(`/transfers/${decision.transfer.id}/${decision.action}`, {
        method: 'POST',
        body: JSON.stringify({ note })
      });
      toast.success(decision.action === 'approve' ? 'Transfer approved' : 'Transfer rejected');
      setDecision(null);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['transfers'] });
      await queryClient.invalidateQueries({ queryKey: ['assets'] });
      await queryClient.invalidateQueries({ queryKey: ['asset'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The transfer could not be processed.');
    } finally {
      setSaving(false);
    }
  }

  async function cancel(transfer: Transfer) {
    try {
      await apiFetch(`/transfers/${transfer.id}/cancel`, { method: 'POST' });
      toast.success('Transfer cancelled');
      await queryClient.invalidateQueries({ queryKey: ['transfers'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The transfer could not be cancelled.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Movement control"
        title="Transfers"
        description="Move an allotted asset between people or departments. Approval is atomic and updates the holder, department, and permanent history."
        actions={
          <Button size="sm" onClick={() => { resetForm(); setRequestOpen(true); }} leftIcon={<Plus className="h-3.5 w-3.5" />}>
            New transfer request
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Open requests" value={openCount} hint="Awaiting approval" icon={<ArrowLeftRight className="h-5 w-5" />} tone="warning" />
        <StatCard label="Completed transfers" value={completedCount} hint="Asset ownership moved" icon={<Check className="h-5 w-5" />} tone="success" />
        <StatCard label="Visible records" value={transfers.data?.transfers.length ?? 0} hint="Scoped to your role" icon={<ArrowLeftRight className="h-5 w-5" />} tone="neutral" />
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <div className="w-full max-w-xs">
            <Select label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>{transferLabel(status)}</option>
              ))}
            </Select>
          </div>
          <p className="pb-2 text-xs text-slate-500">Department Heads can decide transfers involving their department.</p>
        </div>

        {transfers.isLoading ? <div className="p-4"><LoadingState label="Loading transfers…" /></div> : transfers.isError ? (
          <div className="p-4"><ErrorState description="Transfers could not be loaded." onRetry={() => void transfers.refetch()} /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No transfer requests"
            description="Open an allotted asset and choose Request transfer, or start a new request here."
            icon={<ArrowLeftRight className="h-5 w-5" />}
            action={<Button size="sm" onClick={() => { resetForm(); setRequestOpen(true); }}>New transfer request</Button>}
          />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Asset</TableHeaderCell>
                <TableHeaderCell>From</TableHeaderCell>
                <TableHeaderCell>To</TableHeaderCell>
                <TableHeaderCell>Requested</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((transfer) => {
                const canDecide = transfer.status === 'REQUESTED' && (user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD');
                const canCancel = transfer.status === 'REQUESTED' && (user?.role === 'ADMIN' || transfer.requestedByUserId === user?.id);
                return (
                  <TableRow key={transfer.id}>
                    <TableCell>
                      <Link to={`/assets/${transfer.assetId}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{transfer.asset?.name ?? 'Asset'}</span>
                        <span className="font-mono text-[11px] text-slate-500">{transfer.asset?.assetCode}</span>
                      </Link>
                      <span className="mt-1 block max-w-xs text-[11px] text-slate-400">{transfer.reason}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{transfer.requester?.fullName ?? transfer.currentHolder?.fullName ?? '—'}</span>
                      <span className="block text-[11px] text-slate-400">{transfer.asset?.department?.name}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{transfer.targetUser?.fullName ?? (transfer.targetDepartmentId ? 'Receiving department' : '—')}</span>
                      {transfer.targetUser?.email ? <span className="block text-[11px] text-slate-400">{transfer.targetUser.email}</span> : null}
                    </TableCell>
                    <TableCell><span className="text-xs text-slate-500">{formatDateTime(transfer.createdAt)}</span></TableCell>
                    <TableCell>
                      <Badge tone={transferTone(transfer.status)}>{transferLabel(transfer.status)}</Badge>
                      {transfer.decisionNote ? <span className="mt-1 block max-w-xs text-[10px] text-slate-400">{transfer.decisionNote}</span> : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        {canDecide ? (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => { setDecision({ transfer, action: 'approve' }); setNote(''); }} leftIcon={<Check className="h-3.5 w-3.5" />}>Approve</Button>
                            <Button variant="ghost" size="sm" onClick={() => { setDecision({ transfer, action: 'reject' }); setNote(''); }} leftIcon={<X className="h-3.5 w-3.5" />}>Reject</Button>
                          </>
                        ) : null}
                        {canCancel ? (
                          <Button variant="ghost" size="sm" onClick={() => void cancel(transfer)}>Cancel</Button>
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
        title="New transfer request"
        description="Choose an allotted asset and the receiving person or department."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRequestOpen(false)}>Cancel</Button>
            <Button form="transfer-request-form" type="submit" loading={saving}>Submit request</Button>
          </>
        }
      >
        <form id="transfer-request-form" className="space-y-4" onSubmit={submitRequest}>
          <Select label="Asset" value={assetId} onChange={(event) => setAssetId(event.target.value)} required>
            <option value="">Choose an allotted asset</option>
            {(assets.data?.items ?? []).map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.assetCode} · {asset.name} · {asset.currentHolder?.fullName ?? 'No holder'}
              </option>
            ))}
          </Select>
          <Select label="Transfer to" value={targetType} onChange={(event) => setTargetType(event.target.value as 'user' | 'department')}>
            <option value="user">A specific person</option>
            {user?.role !== 'STAFF' ? <option value="department">A department</option> : null}
          </Select>
          {targetType === 'department' ? (
            <DepartmentSelect value={targetDepartmentId} onChange={setTargetDepartmentId} label="Receiving department" publicOnly required />
          ) : (
            <>
              {user?.role !== 'STAFF' ? (
                <DepartmentSelect value={targetDepartmentId} onChange={setTargetDepartmentId} label="Receiving department (filter)" publicOnly includeAll />
              ) : null}
              <Select label="Receiving person" value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} required>
                <option value="">Choose an active user</option>
                {targetUsers.map((person) => (
                  <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>
                ))}
              </Select>
            </>
          )}
          <Textarea label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is this asset moving?" required />
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(decision)}
        onClose={() => setDecision(null)}
        title={decision?.action === 'approve' ? 'Approve transfer' : 'Reject transfer'}
        description={
          decision?.action === 'approve'
            ? 'Approval closes the current assignment and creates the receiving assignment immediately.'
            : 'The transfer stays closed and the requester is notified.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)}>Cancel</Button>
            <Button variant={decision?.action === 'approve' ? 'primary' : 'danger'} form="decision-form" type="submit" loading={saving}>
              {decision?.action === 'approve' ? 'Approve transfer' : 'Reject transfer'}
            </Button>
          </>
        }
      >
        <form id="decision-form" className="space-y-4" onSubmit={submitDecision}>
          <Textarea
            label={decision?.action === 'approve' ? 'Approval note (optional)' : 'Rejection reason'}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            required={decision?.action === 'reject'}
          />
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
            {decision ? `${decision.transfer.asset?.assetCode} · ${decision.transfer.asset?.name}` : ''}
          </div>
        </form>
      </Dialog>
    </div>
  );
}
