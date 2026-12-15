import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatInrWhole } from '@campustrack/shared';
import { Check, PackageCheck, Plus, ShoppingCart, Truck, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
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
import { CategorySelect, DepartmentSelect } from '@/components/EntitySelects';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Category, Department, ProcurementRequest } from '@/types';
import { procurementLabel, procurementTone } from '@/lib/ui';

interface ProcurementResponse {
  requests: ProcurementRequest[];
  departments: Department[];
  categories: Category[];
}

const priorityTone = {
  LOW: 'muted',
  NORMAL: 'neutral',
  HIGH: 'warning',
  URGENT: 'danger'
} as const;

const today = new Date().toISOString().slice(0, 10);

export function ProcurementPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestType, setRequestType] = useState<'NEW_PURCHASE' | 'REPLACEMENT'>('NEW_PURCHASE');
  const [departmentId, setDepartmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [decision, setDecision] = useState<{ request: ProcurementRequest; kind: 'department' | 'final'; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [receiveTarget, setReceiveTarget] = useState<ProcurementRequest | null>(null);
  const [receiveForm, setReceiveForm] = useState({
    assetName: '',
    building: '',
    room: '',
    purchaseDate: today,
    unitCost: '',
    vendor: '',
    note: ''
  });

  const procurement = useQuery({
    queryKey: ['procurement'],
    queryFn: () => apiFetch<ProcurementResponse>('/procurement')
  });

  const rows = useMemo(() => {
    const requests = procurement.data?.requests ?? [];
    return statusFilter ? requests.filter((request) => request.status === statusFilter) : requests;
  }, [procurement.data?.requests, statusFilter]);

  const pending = (procurement.data?.requests ?? []).filter((request) => ['SUBMITTED', 'DEPARTMENT_APPROVED', 'ADMIN_REVIEW'].includes(request.status)).length;
  const approved = (procurement.data?.requests ?? []).filter((request) => ['APPROVED', 'ORDERED'].includes(request.status)).length;
  const received = (procurement.data?.requests ?? []).filter((request) => request.status === 'RECEIVED').length;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['procurement'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['assets'] });
  }

  function openRequest() {
    setRequestType('NEW_PURCHASE');
    setDepartmentId(user?.role === 'ADMIN' ? '' : user?.departmentId ?? '');
    setCategoryId('');
    setQuantity('1');
    setReason('');
    setPriority('NORMAL');
    setEstimatedCost('');
    setError('');
    setRequestOpen(true);
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/procurement', {
        method: 'POST',
        body: JSON.stringify({
          requestType,
          ...(user?.role === 'ADMIN' ? { departmentId } : {}),
          categoryId,
          quantity: Number(quantity),
          reason,
          priority,
          ...(estimatedCost ? { estimatedCost: Number(estimatedCost) } : {})
        })
      });
      toast.success('Procurement request submitted');
      setRequestOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The request could not be submitted.');
    } finally {
      setSaving(false);
    }
  }

  async function submitDecision(event: FormEvent) {
    event.preventDefault();
    if (!decision) return;
    setSaving(true);
    try {
      const path =
        decision.kind === 'department'
          ? `/procurement/${decision.request.id}/department-review`
          : `/procurement/${decision.request.id}/final-review`;
      await apiFetch(path, {
        method: 'POST',
        body: JSON.stringify({ decision: decision.approve ? 'APPROVE' : 'REJECT', note: note || undefined })
      });
      toast.success(decision.approve ? 'Request approved' : 'Request rejected');
      setDecision(null);
      setNote('');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The request could not be reviewed.');
    } finally {
      setSaving(false);
    }
  }

  async function order(request: ProcurementRequest) {
    try {
      await apiFetch(`/procurement/${request.id}/order`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Purchase order placed' })
      });
      toast.success('Marked as ordered');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The request could not be ordered.');
    }
  }

  async function cancel(request: ProcurementRequest) {
    try {
      await apiFetch(`/procurement/${request.id}/cancel`, { method: 'POST' });
      toast.success('Request cancelled');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The request could not be cancelled.');
    }
  }

  function openReceive(request: ProcurementRequest) {
    setReceiveTarget(request);
    setReceiveForm({
      assetName: '',
      building: '',
      room: '',
      purchaseDate: today,
      unitCost: request.estimatedCost ? String(Number(request.estimatedCost) / request.quantity) : '',
      vendor: '',
      note: ''
    });
  }

  async function receive(event: FormEvent) {
    event.preventDefault();
    if (!receiveTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/procurement/${receiveTarget.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          assetName: receiveForm.assetName,
          building: receiveForm.building || undefined,
          room: receiveForm.room,
          purchaseDate: receiveForm.purchaseDate,
          unitCost: Number(receiveForm.unitCost),
          vendor: receiveForm.vendor || undefined,
          note: receiveForm.note || undefined
        })
      });
      toast.success('Purchase received and assets registered');
      setReceiveTarget(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The purchase could not be received.');
    } finally {
      setSaving(false);
    }
  }

  const isManager = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Purchase workflow"
        title="Procurement"
        description="Request purchases and replacements, review within the department, approve centrally, and receive stock into the asset register."
        actions={
          <Button size="sm" onClick={openRequest} leftIcon={<Plus className="h-3.5 w-3.5" />}>
            New request
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Awaiting review" value={pending} hint="Department or administrator" icon={<ShoppingCart className="h-5 w-5" />} tone="warning" />
        <StatCard label="Approved / ordered" value={approved} hint="Ready to receive" icon={<Truck className="h-5 w-5" />} tone="brand" />
        <StatCard label="Received" value={received} hint="Assets created in the register" icon={<PackageCheck className="h-5 w-5" />} tone="success" />
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <div className="w-full max-w-xs">
            <Select label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {['SUBMITTED', 'DEPARTMENT_APPROVED', 'ADMIN_REVIEW', 'APPROVED', 'ORDERED', 'RECEIVED', 'REJECTED', 'CANCELLED'].map((status) => (
                <option key={status} value={status}>{procurementLabel(status as ProcurementRequest['status'])}</option>
              ))}
            </Select>
          </div>
          <p className="pb-2 text-xs text-slate-500">{rows.length} requests</p>
        </div>

        {procurement.isLoading ? <div className="p-4"><LoadingState label="Loading procurement requests…" /></div> : procurement.isError ? (
          <div className="p-4"><ErrorState description="Procurement requests could not be loaded." onRetry={() => void procurement.refetch()} /></div>
        ) : rows.length === 0 ? (
          <EmptyState title="No procurement requests" description="Submit a purchase or replacement request for your department." icon={<ShoppingCart className="h-5 w-5" />} action={<Button size="sm" onClick={openRequest}>New request</Button>} />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Request</TableHeaderCell>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Item</TableHeaderCell>
                <TableHeaderCell>Quantity / cost</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((request) => {
                const canDepartment = request.status === 'SUBMITTED' && user?.role === 'DEPARTMENT_HEAD' && request.requestedByUserId !== user.id;
                const canFinal = user?.role === 'ADMIN' && ['DEPARTMENT_APPROVED', 'ADMIN_REVIEW'].includes(request.status);
                const canOrder = user?.role === 'ADMIN' && request.status === 'APPROVED';
                const canReceive = user?.role === 'ADMIN' && request.status === 'ORDERED';
                const canCancel = !['RECEIVED', 'REJECTED', 'CANCELLED'].includes(request.status) && (isManager || request.requestedByUserId === user?.id);
                return (
                  <TableRow key={request.id}>
                    <TableCell>
                      <span className="font-mono text-xs font-semibold text-slate-800">{request.requestNumber}</span>
                      <span className="mt-0.5 block text-[11px] text-slate-400">{formatDate(request.createdAt)} · {request.requestType === 'REPLACEMENT' ? 'Replacement' : 'New purchase'}</span>
                      <span className="mt-1 block max-w-xs text-[11px] text-slate-500">{request.reason}</span>
                    </TableCell>
                    <TableCell>{request.department?.name ?? '—'}</TableCell>
                    <TableCell>{request.category?.name ?? '—'}</TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{request.quantity} unit{request.quantity === 1 ? '' : 's'}</span>
                      <span className="block text-[11px] text-slate-400">{request.estimatedCost ? formatInrWhole(Number(request.estimatedCost)) : 'No estimate'}</span>
                    </TableCell>
                    <TableCell>
                      <Badge tone={procurementTone(request.status)}>{procurementLabel(request.status)}</Badge>
                      <Badge tone={priorityTone[request.priority]} className="ml-1">{request.priority}</Badge>
                      {request.adminReviewNote ? <span className="mt-1 block max-w-xs text-[10px] text-slate-400">{request.adminReviewNote}</span> : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        {canDepartment ? (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => { setDecision({ request, kind: 'department', approve: true }); setNote(''); }} leftIcon={<Check className="h-3.5 w-3.5" />}>Review</Button>
                            <Button variant="ghost" size="sm" onClick={() => { setDecision({ request, kind: 'department', approve: false }); setNote(''); }} leftIcon={<X className="h-3.5 w-3.5" />}>Reject</Button>
                          </>
                        ) : null}
                        {canFinal ? (
                          <Button variant="ghost" size="sm" onClick={() => { setDecision({ request, kind: 'final', approve: true }); setNote(''); }} leftIcon={<Check className="h-3.5 w-3.5" />}>Final review</Button>
                        ) : null}
                        {canOrder ? <Button variant="ghost" size="sm" onClick={() => void order(request)} leftIcon={<Truck className="h-3.5 w-3.5" />}>Mark ordered</Button> : null}
                        {canReceive ? <Button variant="ghost" size="sm" onClick={() => openReceive(request)} leftIcon={<PackageCheck className="h-3.5 w-3.5" />}>Receive</Button> : null}
                        {canCancel ? <Button variant="ghost" size="sm" onClick={() => void cancel(request)}>Cancel</Button> : null}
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
        title="New procurement request"
        description="Requests require department review and final administrator approval before ordering."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRequestOpen(false)}>Cancel</Button>
            <Button form="procurement-form" type="submit" loading={saving}>Submit request</Button>
          </>
        }
      >
        <form id="procurement-form" className="space-y-4" onSubmit={submitRequest}>
          <Select label="Request type" value={requestType} onChange={(event) => setRequestType(event.target.value as 'NEW_PURCHASE' | 'REPLACEMENT')}>
            <option value="NEW_PURCHASE">New purchase</option>
            <option value="REPLACEMENT">Replacement</option>
          </Select>
          {user?.role === 'ADMIN' ? (
            <DepartmentSelect value={departmentId} onChange={setDepartmentId} required />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
              Department: <span className="font-medium text-slate-700">{user?.department?.name}</span>
            </div>
          )}
          <CategorySelect value={categoryId} onChange={setCategoryId} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Quantity" type="number" min="1" max="100" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
            <Select label="Priority" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </Select>
          </div>
          <Input label="Estimated cost (INR, optional)" type="number" min="0" step="0.01" value={estimatedCost} onChange={(event) => setEstimatedCost(event.target.value)} />
          <Textarea label="Justification" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is this purchase needed?" required />
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(decision)}
        onClose={() => setDecision(null)}
        title={decision?.approve ? 'Approve procurement' : 'Reject procurement'}
        description={decision?.kind === 'department' ? 'This is the department review step.' : 'This is the final administrator decision.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)}>Cancel</Button>
            <Button variant={decision?.approve ? 'primary' : 'danger'} form="procurement-decision" type="submit" loading={saving}>
              {decision?.approve ? 'Approve' : 'Reject'}
            </Button>
          </>
        }
      >
        <form id="procurement-decision" className="space-y-4" onSubmit={submitDecision}>
          <Textarea label={decision?.approve ? 'Note (optional)' : 'Rejection reason'} value={note} onChange={(event) => setNote(event.target.value)} required={!decision?.approve} />
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
            {decision?.request.requestNumber} · {decision?.request.category?.name} · {decision?.request.quantity} unit(s)
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        title="Receive purchase"
        description="Receiving creates one registered asset per ordered quantity and links each to this request."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReceiveTarget(null)}>Cancel</Button>
            <Button form="receive-form" type="submit" loading={saving}>Receive & register</Button>
          </>
        }
      >
        <form id="receive-form" className="space-y-4" onSubmit={receive}>
          <Input label="Asset name" value={receiveForm.assetName} onChange={(event) => setReceiveForm((value) => ({ ...value, assetName: event.target.value }))} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Building" value={receiveForm.building} onChange={(event) => setReceiveForm((value) => ({ ...value, building: event.target.value }))} />
            <Input label="Room" value={receiveForm.room} onChange={(event) => setReceiveForm((value) => ({ ...value, room: event.target.value }))} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Purchase date" type="date" value={receiveForm.purchaseDate} onChange={(event) => setReceiveForm((value) => ({ ...value, purchaseDate: event.target.value }))} required />
            <Input label="Unit cost (INR)" type="number" min="0" step="0.01" value={receiveForm.unitCost} onChange={(event) => setReceiveForm((value) => ({ ...value, unitCost: event.target.value }))} required />
          </div>
          <Input label="Vendor" value={receiveForm.vendor} onChange={(event) => setReceiveForm((value) => ({ ...value, vendor: event.target.value }))} />
          <Textarea label="Receiving note" value={receiveForm.note} onChange={(event) => setReceiveForm((value) => ({ ...value, note: event.target.value }))} />
        </form>
      </Dialog>
    </div>
  );
}
