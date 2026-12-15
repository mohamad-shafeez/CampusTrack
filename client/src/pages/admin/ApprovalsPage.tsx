import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import { CheckCircle2, ClipboardCheck, Copy, MailPlus, XCircle } from 'lucide-react';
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
import { apiFetch, ApiClientError } from '@/services/api-client';

interface RegistrationRequest {
  id: string;
  fullName: string;
  employeeId: string;
  requestedRole: 'DEPARTMENT_HEAD' | 'STAFF';
  departmentId: string;
  email: string;
  phone: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
}

interface DepartmentOption {
  id: string;
  name: string;
  code: string;
}

const roleLabel = { DEPARTMENT_HEAD: 'Department Head', STAFF: 'Staff' } as const;

export function ApprovalsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [approveTarget, setApproveTarget] = useState<RegistrationRequest | null>(null);
  const [role, setRole] = useState<'DEPARTMENT_HEAD' | 'STAFF'>('STAFF');
  const [departmentId, setDepartmentId] = useState('');
  const [note, setNote] = useState('');
  const [rejectTarget, setRejectTarget] = useState<RegistrationRequest | null>(null);
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [invitationLink, setInvitationLink] = useState('');

  const requests = useQuery({
    queryKey: ['registrations'],
    queryFn: () =>
      apiFetch<{ requests: RegistrationRequest[]; departments: DepartmentOption[] }>('/admin/registrations')
  });

  const pending = useMemo(
    () => (requests.data?.requests ?? []).filter((request) => request.status === 'PENDING'),
    [requests.data?.requests]
  );
  const history = useMemo(
    () => (requests.data?.requests ?? []).filter((request) => request.status !== 'PENDING'),
    [requests.data?.requests]
  );
  const rows = tab === 'pending' ? pending : history;

  function openApprove(request: RegistrationRequest) {
    setApproveTarget(request);
    setRole(request.requestedRole);
    setDepartmentId(request.departmentId);
    setNote('');
    setError('');
  }

  async function approve(event: FormEvent) {
    event.preventDefault();
    if (!approveTarget) return;
    setWorking(true);
    setError('');
    try {
      const result = await apiFetch<{ devLink?: string }>(`/admin/registrations/${approveTarget.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ assignedRole: role, departmentId, note: note || undefined })
      });
      setApproveTarget(null);
      if (result.devLink) {
        setInvitationLink(result.devLink);
      } else {
        toast.success('Registration approved and invitation sent');
      }
      await queryClient.invalidateQueries({ queryKey: ['registrations'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The registration could not be approved.');
    } finally {
      setWorking(false);
    }
  }

  async function reject(event: FormEvent) {
    event.preventDefault();
    if (!rejectTarget) return;
    setWorking(true);
    try {
      await apiFetch(`/admin/registrations/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      toast.success('Registration rejected');
      setRejectTarget(null);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['registrations'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The registration could not be rejected.');
    } finally {
      setWorking(false);
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(invitationLink);
    toast.success('Invitation link copied');
  }

  function departmentName(id: string): string {
    return requests.data?.departments.find((department) => department.id === id)?.name ?? 'Unknown department';
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account access"
        title="Approvals"
        description="Review registration requests, assign the official role and department, and issue a one-time activation invitation."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Pending requests" value={pending.length} hint="Awaiting your decision" icon={<ClipboardCheck className="h-5 w-5" />} tone="warning" />
        <StatCard label="Processed" value={history.length} hint="Approved, rejected, or invited" icon={<CheckCircle2 className="h-5 w-5" />} tone="success" />
        <StatCard label="Departments" value={requests.data?.departments.length ?? 0} hint="Available when assigning access" icon={<MailPlus className="h-5 w-5" />} tone="neutral" />
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-surface p-1">
        {(['pending', 'history'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium ${tab === value ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            {value === 'pending' ? 'Pending review' : 'Processed'}
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${tab === value ? 'bg-white/20' : 'bg-slate-100'}`}>
              {value === 'pending' ? pending.length : history.length}
            </span>
          </button>
        ))}
      </div>

      <Card>
        {requests.isLoading ? <div className="p-4"><LoadingState label="Loading registration requests…" /></div> : requests.isError ? (
          <div className="p-4"><ErrorState description="Requests could not be loaded." onRetry={() => void requests.refetch()} /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={tab === 'pending' ? 'No pending requests' : 'No processed requests'}
            description={tab === 'pending' ? 'New account requests will appear here for review.' : 'Approved and rejected requests will appear here.'}
            icon={<ClipboardCheck className="h-5 w-5" />}
          />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Applicant</TableHeaderCell>
                <TableHeaderCell>Requested role</TableHeaderCell>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Submitted</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((request) => (
                <TableRow key={request.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{request.fullName}</span>
                    <span className="block text-xs text-slate-500">{request.email}</span>
                    <span className="font-mono text-[10px] text-slate-400">{request.employeeId}</span>
                  </TableCell>
                  <TableCell>{roleLabel[request.requestedRole]}</TableCell>
                  <TableCell>{departmentName(request.departmentId)}</TableCell>
                  <TableCell><span className="text-xs text-slate-500">{formatDate(request.createdAt)}</span></TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        request.status === 'PENDING' ? 'warning' : request.status === 'REJECTED' ? 'danger' : 'success'
                      }
                    >
                      {request.status.replaceAll('_', ' ')}
                    </Badge>
                    {request.rejectionReason ? <span className="mt-1 block max-w-xs text-[10px] text-slate-400">{request.rejectionReason}</span> : null}
                  </TableCell>
                  <TableCell>
                    {request.status === 'PENDING' ? (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openApprove(request)} leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}>Approve</Button>
                        <Button variant="ghost" size="sm" onClick={() => { setRejectTarget(request); setReason(''); }} leftIcon={<XCircle className="h-3.5 w-3.5" />}>Reject</Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Approve registration"
        description="Confirm the assigned role and department. An invitation link is generated immediately."
        footer={
          <>
            <Button variant="secondary" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button form="approve-form" type="submit" loading={working}>Approve & invite</Button>
          </>
        }
      >
        {approveTarget ? (
          <form id="approve-form" className="space-y-4" onSubmit={approve}>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-800">{approveTarget.fullName}</p>
              <p className="text-xs text-slate-500">{approveTarget.email} · {approveTarget.employeeId}</p>
            </div>
            <Select label="Assigned role" value={role} onChange={(event) => setRole(event.target.value as 'DEPARTMENT_HEAD' | 'STAFF')}>
              <option value="STAFF">Staff</option>
              <option value="DEPARTMENT_HEAD">Department Head</option>
            </Select>
            <Select label="Department" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} required>
              <option value="">Choose a department</option>
              {(requests.data?.departments ?? []).map((department) => (
                <option key={department.id} value={department.id}>{department.name} ({department.code})</option>
              ))}
            </Select>
            <Textarea label="Review note (optional)" value={note} onChange={(event) => setNote(event.target.value)} />
            {error ? <p className="text-xs text-danger-700">{error}</p> : null}
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject registration"
        description="The applicant will not receive an activation link. The reason is stored in the review record."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" form="reject-form" type="submit" loading={working}>Reject request</Button>
          </>
        }
      >
        <form id="reject-form" className="space-y-4" onSubmit={reject}>
          <Input label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} required />
        </form>
      </Dialog>

      <Dialog
        open={Boolean(invitationLink)}
        onClose={() => setInvitationLink('')}
        title="Invitation ready"
        description="SMTP is not configured locally, so copy this one-time activation link and deliver it securely."
        footer={<Button onClick={() => setInvitationLink('')}>Done</Button>}
      >
        <div className="space-y-3">
          <p className="break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700">{invitationLink}</p>
          <Button variant="secondary" className="w-full" onClick={() => void copyLink()} leftIcon={<Copy className="h-4 w-4" />}>Copy activation link</Button>
        </div>
      </Dialog>
    </div>
  );
}
