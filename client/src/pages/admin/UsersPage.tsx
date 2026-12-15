import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import { Copy, Edit3, MailPlus, Power, Search, ShieldOff, UserCheck, Users } from 'lucide-react';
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
  TableRow
} from '@/components/ui';
import { useDepartments } from '@/hooks/useEntityOptions';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { UserSummary } from '@/types';
import { humanize, initials } from '@/lib/ui';

const statusTone = {
  ACTIVE: 'success',
  PENDING_ACTIVATION: 'warning',
  SUSPENDED: 'danger'
} as const;

const roleLabel = {
  ADMIN: 'Administrator',
  DEPARTMENT_HEAD: 'Department Head',
  STAFF: 'Staff'
} as const;

interface EditForm {
  id: string;
  fullName: string;
  role: 'ADMIN' | 'DEPARTMENT_HEAD' | 'STAFF';
  departmentId: string;
  accountStatus: 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED';
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<UserSummary | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ fullName: '', email: '' });
  const [inviteLink, setInviteLink] = useState('');
  const [inviting, setInviting] = useState(false);
  const [resendLink, setResendLink] = useState('');
  const [resendingId, setResendingId] = useState('');

  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: UserSummary[] }>('/users')
  });
  const departments = useDepartments();

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (users.data?.users ?? []).filter((person) => {
      if (statusFilter && person.accountStatus !== statusFilter) return false;
      if (roleFilter && person.role !== roleFilter) return false;
      if (!term) return true;
      return [person.fullName, person.email, person.employeeId, person.department?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [users.data?.users, search, statusFilter, roleFilter]);

  async function reload() {
    await queryClient.invalidateQueries({ queryKey: ['users'] });
    await queryClient.invalidateQueries({ queryKey: ['user-directory'] });
  }

  function openEdit(person: UserSummary) {
    setEditForm({
      id: person.id,
      fullName: person.fullName,
      role: person.role,
      departmentId: person.departmentId ?? '',
      accountStatus: person.accountStatus
    });
    setError('');
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault();
    if (!editForm) return;
    if (editForm.role !== 'ADMIN' && !editForm.departmentId) {
      setError('Department Heads and Staff need a department.');
      return;
    }
    setEditing(true);
    setError('');
    try {
      await apiFetch(`/users/${editForm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName,
          role: editForm.role,
          departmentId: editForm.role === 'ADMIN' ? null : editForm.departmentId,
          accountStatus: editForm.accountStatus
        })
      });
      toast.success('User updated');
      setEditForm(null);
      await reload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The user could not be updated.');
    } finally {
      setEditing(false);
    }
  }

  async function activate(person: UserSummary) {
    try {
      await apiFetch(`/users/${person.id}/activate`, { method: 'POST' });
      toast.success(`${person.fullName} activated`);
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The account could not be activated.');
    }
  }

  async function suspend(event: FormEvent) {
    event.preventDefault();
    if (!suspendTarget) return;
    setEditing(true);
    try {
      await apiFetch(`/users/${suspendTarget.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason: suspendReason })
      });
      toast.success(`${suspendTarget.fullName} suspended`);
      setSuspendTarget(null);
      setSuspendReason('');
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The account could not be suspended.');
    } finally {
      setEditing(false);
    }
  }

  async function inviteAdmin(event: FormEvent) {
    event.preventDefault();
    setInviting(true);
    setInviteLink('');
    try {
      const result = await apiFetch<{ devLink?: string }>('/admin/invitations', {
        method: 'POST',
        body: JSON.stringify(inviteForm)
      });
      toast.success('Administrator invitation created');
      if (result.devLink) {
        setInviteLink(result.devLink);
      } else {
        setInviteOpen(false);
        setInviteForm({ fullName: '', email: '' });
      }
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The invitation could not be created.');
    } finally {
      setInviting(false);
    }
  }

  async function copyInvite() {
    await navigator.clipboard.writeText(inviteLink);
    toast.success('Invitation link copied');
  }

  async function resendInvite(person: UserSummary) {
    setResendingId(person.id);
    try {
      const result = await apiFetch<{ devLink?: string }>(`/admin/invitations/${person.id}/resend`, {
        method: 'POST'
      });
      toast.success(`Invitation reissued for ${person.fullName}`);
      if (result.devLink) {
        setResendLink(result.devLink);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The invitation could not be resent.');
    } finally {
      setResendingId('');
    }
  }

  async function copyResend() {
    await navigator.clipboard.writeText(resendLink);
    toast.success('Invitation link copied');
  }

  const activeCount = filtered.filter((person) => person.accountStatus === 'ACTIVE').length;
  const pendingCount = filtered.filter((person) => person.accountStatus === 'PENDING_ACTIVATION').length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access administration"
        title="Users"
        description="Admin-only account directory. Roles, departments, and account status are enforced by the server on every request."
        actions={
          <Button size="sm" onClick={() => { setInviteOpen(true); setInviteLink(''); }} leftIcon={<MailPlus className="h-3.5 w-3.5" />}>
            Invite administrator
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Accounts" value={users.data?.users.length ?? 0} hint="Active, invited, and suspended" icon={<Users className="h-5 w-5" />} />
        <StatCard label="Active accounts" value={activeCount} hint="Can sign in now" icon={<UserCheck className="h-5 w-5" />} tone="success" />
        <StatCard label="Pending activation" value={pendingCount} hint="Invitation not redeemed" icon={<MailPlus className="h-5 w-5" />} tone="warning" />
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_150px_170px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input label="Search users" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, or employee ID" className="pl-9" />
          </div>
          <Select label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING_ACTIVATION">Pending activation</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Select label="Role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
            <option value="">All roles</option>
            <option value="ADMIN">Administrator</option>
            <option value="DEPARTMENT_HEAD">Department Head</option>
            <option value="STAFF">Staff</option>
          </Select>
        </div>

        {users.isLoading ? <div className="p-4"><LoadingState label="Loading users…" /></div> : users.isError ? (
          <div className="p-4"><ErrorState description="Users could not be loaded." onRetry={() => void users.refetch()} /></div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No users match" description="Try clearing the filters." icon={<Users className="h-5 w-5" />} />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Person</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Created</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((person) => (
                <TableRow key={person.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {initials(person.fullName)}
                      </div>
                      <div>
                        <span className="font-medium text-slate-900">{person.fullName}</span>
                        <span className="block text-xs text-slate-500">{person.email}</span>
                        <span className="font-mono text-[10px] text-slate-400">{person.employeeId ?? 'No employee ID'}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><Badge tone={person.role === 'ADMIN' ? 'info' : 'neutral'}>{roleLabel[person.role]}</Badge></TableCell>
                  <TableCell>{person.department?.name ?? 'College-wide'}</TableCell>
                  <TableCell><Badge tone={statusTone[person.accountStatus]}>{humanize(person.accountStatus)}</Badge></TableCell>
                  <TableCell><span className="text-xs text-slate-500">{person.createdAt ? formatDate(person.createdAt) : '—'}</span></TableCell>
                  <TableCell>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(person)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>Edit</Button>
                      {person.accountStatus === 'SUSPENDED' ? (
                        <Button variant="ghost" size="sm" onClick={() => void activate(person)} leftIcon={<Power className="h-3.5 w-3.5" />}>Activate</Button>
                      ) : person.accountStatus === 'ACTIVE' ? (
                        <Button variant="ghost" size="sm" onClick={() => setSuspendTarget(person)} leftIcon={<ShieldOff className="h-3.5 w-3.5" />}>Suspend</Button>
                      ) : person.accountStatus === 'PENDING_ACTIVATION' ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={resendingId === person.id}
                          onClick={() => void resendInvite(person)}
                          leftIcon={<MailPlus className="h-3.5 w-3.5" />}
                        >
                          Resend invite
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog
        open={Boolean(editForm)}
        onClose={() => setEditForm(null)}
        title="Edit account"
        description="Changing a role or suspending an account revokes the affected person's active sessions."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditForm(null)}>Cancel</Button>
            <Button form="edit-user-form" type="submit" loading={editing}>Save changes</Button>
          </>
        }
      >
        {editForm ? (
          <form id="edit-user-form" className="space-y-4" onSubmit={saveUser}>
            <Input label="Full name" value={editForm.fullName} onChange={(event) => setEditForm((value) => value ? { ...value, fullName: event.target.value } : value)} required />
            <Select label="Role" value={editForm.role} onChange={(event) => setEditForm((value) => value ? { ...value, role: event.target.value as EditForm['role'] } : value)}>
              <option value="ADMIN">Administrator</option>
              <option value="DEPARTMENT_HEAD">Department Head</option>
              <option value="STAFF">Staff</option>
            </Select>
            {editForm.role !== 'ADMIN' ? (
              <Select label="Department" value={editForm.departmentId} onChange={(event) => setEditForm((value) => value ? { ...value, departmentId: event.target.value } : value)} required>
                <option value="">Choose a department</option>
                {(departments.data?.departments ?? []).map((department) => (
                  <option key={department.id} value={department.id}>{department.name} ({department.code})</option>
                ))}
              </Select>
            ) : null}
            <Select label="Account status" value={editForm.accountStatus} onChange={(event) => setEditForm((value) => value ? { ...value, accountStatus: event.target.value as EditForm['accountStatus'] } : value)}>
              <option value="ACTIVE">Active</option>
              <option value="PENDING_ACTIVATION">Pending activation</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
            {error ? <p className="text-xs text-danger-700">{error}</p> : null}
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title="Suspend account"
        description="The person will be signed out immediately and cannot sign in until reactivated."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSuspendTarget(null)}>Cancel</Button>
            <Button variant="danger" form="suspend-form" type="submit" loading={editing}>Suspend account</Button>
          </>
        }
      >
        <form id="suspend-form" className="space-y-4" onSubmit={suspend}>
          <Input label="Reason" value={suspendReason} onChange={(event) => setSuspendReason(event.target.value)} required />
        </form>
      </Dialog>

      <Dialog
        open={inviteOpen}
        onClose={() => { setInviteOpen(false); setInviteForm({ fullName: '', email: '' }); setInviteLink(''); }}
        title="Invite an administrator"
        description="The invitation creates a pending account. Share the one-time activation link securely."
        footer={
          inviteLink ? (
            <Button onClick={() => { setInviteOpen(false); setInviteLink(''); setInviteForm({ fullName: '', email: '' }); }}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
              <Button form="invite-form" type="submit" loading={inviting}>Create invitation</Button>
            </>
          )
        }
      >
        {inviteLink ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-warning-100 bg-warning-50 p-3 text-xs text-warning-700">
              SMTP is not configured, so the invitation link is shown here once. Copy and deliver it securely.
            </div>
            <p className="break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700">{inviteLink}</p>
            <Button variant="secondary" className="w-full" onClick={() => void copyInvite()} leftIcon={<Copy className="h-4 w-4" />}>Copy invitation link</Button>
          </div>
        ) : (
          <form id="invite-form" className="space-y-4" onSubmit={inviteAdmin}>
            <Input label="Full name" value={inviteForm.fullName} onChange={(event) => setInviteForm((value) => ({ ...value, fullName: event.target.value }))} required />
            <Input label="Email" type="email" value={inviteForm.email} onChange={(event) => setInviteForm((value) => ({ ...value, email: event.target.value }))} required />
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(resendLink)}
        onClose={() => setResendLink('')}
        title="Invitation reissued"
        description="The previous activation link is no longer valid. Share the new link securely."
        footer={<Button onClick={() => setResendLink('')}>Done</Button>}
      >
        <div className="space-y-3">
          <p className="break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700">{resendLink}</p>
          <Button variant="secondary" className="w-full" onClick={() => void copyResend()} leftIcon={<Copy className="h-4 w-4" />}>
            Copy invitation link
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
