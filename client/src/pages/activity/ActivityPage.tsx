import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@campustrack/shared';
import { Activity, FilePlus2, Search } from 'lucide-react';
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
  Pagination,
  Select,
  Textarea
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError, toQuery } from '@/services/api-client';
import type { AuditEvent } from '@/types';
import { humanize } from '@/lib/ui';

interface ActivityResult {
  items: AuditEvent[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

const entityTypes = [
  'Asset',
  'User',
  'Assignment',
  'AssetTransferRequest',
  'AssetReservation',
  'ProcurementRequest',
  'WarrantyRecord',
  'RegistrationRequest',
  'SystemSetting',
  'Auth',
  'AuditLog'
];

export function ActivityPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [noteTarget, setNoteTarget] = useState<AuditEvent | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const activity = useQuery({
    queryKey: ['activity', { search, action, entityType, page }],
    queryFn: () =>
      apiFetch<ActivityResult>(
        `/activity${toQuery({
          search: search.trim() || undefined,
          action: action.trim() || undefined,
          entityType: entityType || undefined,
          page,
          pageSize: 20
        })}`
      )
  });

  async function saveNote(event: FormEvent) {
    event.preventDefault();
    if (!noteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/activity/${noteTarget.id}/note`, {
        method: 'POST',
        body: JSON.stringify({ note })
      });
      toast.success('Audit note added');
      setNoteTarget(null);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['activity'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The note could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Immutable audit trail"
        title="Activity log"
        description="A chronological record of privileged actions. Entries are append-only and visible only to administrators."
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 lg:grid-cols-[1fr_180px_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input
              label="Search summaries"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder="Asset code, person, or action summary"
              className="pl-9"
            />
          </div>
          <Input
            label="Action contains"
            value={action}
            onChange={(event) => { setAction(event.target.value); setPage(1); }}
            placeholder="ASSET_"
          />
          <Select
            label="Entity type"
            value={entityType}
            onChange={(event) => { setEntityType(event.target.value); setPage(1); }}
          >
            <option value="">All entity types</option>
            {entityTypes.map((type) => <option key={type} value={type}>{humanize(type)}</option>)}
          </Select>
        </div>

        {activity.isLoading ? <div className="p-4"><LoadingState label="Loading audit activity…" /></div> : activity.isError ? (
          <div className="p-4"><ErrorState description="Activity could not be loaded." onRetry={() => void activity.refetch()} /></div>
        ) : (activity.data?.items.length ?? 0) === 0 ? (
          <EmptyState title="No activity found" description="Try clearing the filters." icon={<Activity className="h-5 w-5" />} />
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {(activity.data?.items ?? []).map((event) => (
                <li key={String(event.id)} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                    <Activity className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-900">{event.summary}</p>
                      <Badge tone="muted">{humanize(event.action)}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {event.actor?.fullName ?? 'System'} · {formatDateTime(event.createdAt)} · {event.entityType}
                      {event.entityId ? ` · ${event.entityId.slice(0, 12)}` : ''}
                    </p>
                    {event.metadata && Object.keys(event.metadata).length > 0 ? (
                      <pre className="mt-2 max-h-28 overflow-auto rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-500">
                        {JSON.stringify(event.metadata, null, 2)}
                      </pre>
                    ) : null}
                  </div>
                  {user?.role === 'ADMIN' ? (
                    <Button variant="ghost" size="sm" onClick={() => { setNoteTarget(event); setNote(''); }} leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}>
                      Add note
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-100 px-4 py-3">
              <Pagination
                page={activity.data?.pagination.page ?? 1}
                pageSize={activity.data?.pagination.pageSize ?? 20}
                total={activity.data?.pagination.total ?? 0}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </Card>

      <Dialog
        open={Boolean(noteTarget)}
        onClose={() => setNoteTarget(null)}
        title="Add an audit note"
        description="Notes are new append-only audit entries and cannot be edited later."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNoteTarget(null)}>Cancel</Button>
            <Button form="audit-note-form" type="submit" loading={saving}>Add note</Button>
          </>
        }
      >
        <form id="audit-note-form" className="space-y-4" onSubmit={saveNote}>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
            {noteTarget?.summary}
          </div>
          <Textarea label="Note" value={note} onChange={(event) => setNote(event.target.value)} required />
        </form>
      </Dialog>
    </div>
  );
}
