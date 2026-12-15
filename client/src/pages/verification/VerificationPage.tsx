import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import { CheckCircle2, ClipboardCheck, Plus, Play, ScanLine } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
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
import { DepartmentSelect } from '@/components/EntitySelects';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { VerificationSession } from '@/types';
import { humanize } from '@/lib/ui';

const statusTone = {
  DRAFT: 'muted',
  IN_PROGRESS: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'danger'
} as const;

const today = new Date().toISOString().slice(0, 10);

export function VerificationPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'COLLEGE' | 'DEPARTMENT'>('DEPARTMENT');
  const [departmentId, setDepartmentId] = useState(user?.departmentId ?? '');
  const [sessionDate, setSessionDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const sessions = useQuery({
    queryKey: ['verification-sessions'],
    queryFn: () => apiFetch<{ sessions: VerificationSession[] }>('/verification/sessions')
  });

  const canManage = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';
  const rows = sessions.data?.sessions ?? [];
  const drafts = rows.filter((session) => session.status === 'DRAFT').length;
  const active = rows.filter((session) => session.status === 'IN_PROGRESS').length;
  const completed = rows.filter((session) => session.status === 'COMPLETED').length;

  function openCreate() {
    setName('');
    setScope(user?.role === 'ADMIN' ? 'COLLEGE' : 'DEPARTMENT');
    setDepartmentId(user?.departmentId ?? '');
    setSessionDate(today);
    setNotes('');
    setError('');
    setCreateOpen(true);
  }

  async function createSession(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await apiFetch<{ session: VerificationSession }>('/verification/sessions', {
        method: 'POST',
        body: JSON.stringify({
          name,
          scope,
          ...(scope === 'DEPARTMENT' ? { departmentId } : {}),
          sessionDate,
          notes: notes || undefined
        })
      });
      toast.success('Verification session created');
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['verification-sessions'] });
      navigate(`/verification/${result.session.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The verification session could not be created.');
    } finally {
      setSaving(false);
    }
  }

  async function startSession(session: VerificationSession) {
    try {
      await apiFetch(`/verification/sessions/${session.id}/start`, { method: 'POST' });
      toast.success('Verification started');
      await queryClient.invalidateQueries({ queryKey: ['verification-sessions'] });
      navigate(`/verification/${session.id}`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The session could not be started.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Physical audit"
        title="Physical verification"
        description="Count assets by scanning QR labels or entering codes. Expected assets are frozen when the session is created."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate} leftIcon={<Plus className="h-3.5 w-3.5" />}>
              New verification
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Draft sessions" value={drafts} hint="Ready to start" icon={<ClipboardCheck className="h-5 w-5" />} tone="neutral" />
        <StatCard label="In progress" value={active} hint="Scanning underway" icon={<ScanLine className="h-5 w-5" />} tone="warning" />
        <StatCard label="Completed" value={completed} hint="Audit records closed" icon={<CheckCircle2 className="h-5 w-5" />} tone="success" />
      </div>

      <Card>
        {sessions.isLoading ? <div className="p-4"><LoadingState label="Loading verification sessions…" /></div> : sessions.isError ? (
          <div className="p-4"><ErrorState description="Verification sessions could not be loaded." onRetry={() => void sessions.refetch()} /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No verification sessions"
            description={canManage ? 'Create a session to freeze the expected asset list and begin scanning.' : 'No verification sessions are available for your scope.'}
            icon={<ClipboardCheck className="h-5 w-5" />}
            action={canManage ? <Button size="sm" onClick={openCreate}>New verification</Button> : undefined}
          />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Session</TableHeaderCell>
                <TableHeaderCell>Scope</TableHeaderCell>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Progress</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((session) => {
                const percent = session.expectedCount > 0 ? Math.round((session.verifiedCount / session.expectedCount) * 100) : 0;
                return (
                  <TableRow key={session.id}>
                    <TableCell>
                      <Link to={`/verification/${session.id}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{session.name}</span>
                        <span className="text-[11px] text-slate-400">{session.notes ?? 'No notes'}</span>
                      </Link>
                    </TableCell>
                    <TableCell><Badge tone="neutral">{humanize(session.scope)}</Badge></TableCell>
                    <TableCell><span className="text-xs text-slate-500">{formatDate(session.sessionDate)}</span></TableCell>
                    <TableCell>
                      <div className="min-w-28">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>{session.verifiedCount} / {session.expectedCount}</span>
                          <span>{percent}%</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-success-500" style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><Badge tone={statusTone[session.status]}>{humanize(session.status)}</Badge></TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {session.status === 'DRAFT' && canManage ? (
                          <Button variant="ghost" size="sm" onClick={() => void startSession(session)} leftIcon={<Play className="h-3.5 w-3.5" />}>Start</Button>
                        ) : (
                          <Link to={`/verification/${session.id}`} className="inline-flex h-8 items-center rounded-lg px-2 text-xs font-medium text-brand-700 hover:bg-brand-50">
                            Open
                          </Link>
                        )}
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
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New verification session"
        description="The expected asset list is captured now. Disposed assets are excluded."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button form="verification-create-form" type="submit" loading={saving}>Create session</Button>
          </>
        }
      >
        <form id="verification-create-form" className="space-y-4" onSubmit={createSession}>
          <Input label="Session name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Semester 2 lab verification" required />
          <Select label="Scope" value={scope} onChange={(event) => setScope(event.target.value as 'COLLEGE' | 'DEPARTMENT')}>
            {user?.role === 'ADMIN' ? <option value="COLLEGE">Whole college</option> : null}
            <option value="DEPARTMENT">Department</option>
          </Select>
          {scope === 'DEPARTMENT' ? (
            <DepartmentSelect value={departmentId} onChange={setDepartmentId} disabled={user?.role === 'DEPARTMENT_HEAD'} required />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">All non-disposed assets across every department will be expected.</div>
          )}
          <Input label="Session date" type="date" value={sessionDate} onChange={(event) => setSessionDate(event.target.value)} required />
          <Textarea label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>
    </div>
  );
}
