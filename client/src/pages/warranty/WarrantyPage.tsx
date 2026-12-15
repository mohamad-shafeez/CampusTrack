import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import { BellRing, CalendarClock, Edit3, Plus, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Asset, Warranty } from '@/types';

interface MissingAsset {
  id: string;
  assetCode: string;
  name: string;
  department?: { name: string } | null;
}

interface WarrantyAlerts {
  expiring: Warranty[];
  expired: Warranty[];
  serviceDue: Warranty[];
  missing: MissingAsset[];
  counts: { expiring: number; expired: number; serviceDue: number; missing: number };
}

interface WarrantyForm {
  assetId: string;
  vendor: string;
  warrantyStart: string;
  warrantyEnd: string;
  serviceProvider: string;
  serviceContractRef: string;
  serviceContractDetails: string;
  nextServiceAt: string;
  reminderDays: string;
  isActive: boolean;
}

const emptyForm: WarrantyForm = {
  assetId: '',
  vendor: '',
  warrantyStart: '',
  warrantyEnd: '',
  serviceProvider: '',
  serviceContractRef: '',
  serviceContractDetails: '',
  nextServiceAt: '',
  reminderDays: '30, 15, 7',
  isActive: true
};

function toDateInput(value?: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function coverageTone(record: Warranty): 'success' | 'warning' | 'danger' | 'muted' {
  if (!record.isActive) return 'muted';
  if (!record.warrantyEnd) return 'muted';
  const end = new Date(record.warrantyEnd).getTime();
  const now = Date.now();
  if (end < now) return 'danger';
  if (end < now + 30 * 86_400_000) return 'warning';
  return 'success';
}

function coverageLabel(record: Warranty): string {
  if (!record.isActive) return 'Inactive';
  if (!record.warrantyEnd) return 'No end date';
  const end = new Date(record.warrantyEnd).getTime();
  if (end < Date.now()) return 'Expired';
  if (end < Date.now() + 30 * 86_400_000) return 'Expiring soon';
  return 'Covered';
}

export function WarrantyPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState('all');
  const [form, setForm] = useState<WarrantyForm>(emptyForm);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  const records = useQuery({
    queryKey: ['warranty'],
    queryFn: () => apiFetch<{ records: Warranty[] }>('/warranty')
  });
  const alerts = useQuery({
    queryKey: ['warranty-alerts'],
    queryFn: () => apiFetch<WarrantyAlerts>('/warranty/alerts')
  });
  const assets = useQuery({
    queryKey: ['assets', 'warranty-options'],
    queryFn: () => apiFetch<{ items: Asset[] }>('/assets?pageSize=100&sort=name&direction=asc')
  });

  const canManage = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (records.data?.records ?? []).filter((record) => {
      if (!term) return true;
      return [record.asset?.name, record.asset?.assetCode, record.vendor, record.serviceProvider, record.asset?.department?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [records.data?.records, search]);

  function openCreate(assetId = '') {
    setForm({ ...emptyForm, assetId });
    setError('');
    setDialogOpen(true);
  }

  function openEdit(record: Warranty) {
    setForm({
      assetId: record.assetId,
      vendor: record.vendor ?? '',
      warrantyStart: toDateInput(record.warrantyStart),
      warrantyEnd: toDateInput(record.warrantyEnd),
      serviceProvider: record.serviceProvider ?? '',
      serviceContractRef: record.serviceContractRef ?? '',
      serviceContractDetails: record.serviceContractDetails ?? '',
      nextServiceAt: toDateInput(record.nextServiceAt),
      reminderDays: record.reminderDays.join(', '),
      isActive: record.isActive
    });
    setError('');
    setDialogOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form.assetId) {
      setError('Choose an asset for this warranty record.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/assets/${form.assetId}/warranty`, {
        method: 'PUT',
        body: JSON.stringify({
          vendor: form.vendor || undefined,
          warrantyStart: form.warrantyStart || undefined,
          warrantyEnd: form.warrantyEnd || undefined,
          serviceProvider: form.serviceProvider || undefined,
          serviceContractRef: form.serviceContractRef || undefined,
          serviceContractDetails: form.serviceContractDetails || undefined,
          nextServiceAt: form.nextServiceAt || undefined,
          reminderDays: form.reminderDays
            .split(',')
            .map((value) => Number(value.trim()))
            .filter((value) => Number.isInteger(value) && value >= 1 && value <= 365),
          isActive: form.isActive
        })
      });
      toast.success('Warranty record saved');
      setDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['warranty'] }),
        queryClient.invalidateQueries({ queryKey: ['warranty-alerts'] }),
        queryClient.invalidateQueries({ queryKey: ['asset'] })
      ]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The warranty record could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function runReminders() {
    setRunning(true);
    try {
      const result = await apiFetch<{ sent: number }>('/warranty/run-reminders', { method: 'POST' });
      toast.success(`${result.sent} reminder group(s) processed`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['warranty-alerts'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notification-count'] })
      ]);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Reminders could not be run.');
    } finally {
      setRunning(false);
    }
  }

  const counts = alerts.data?.counts;
  const visibleRows = scope === 'attention'
    ? rows.filter((record) => coverageTone(record) === 'danger' || coverageTone(record) === 'warning')
    : rows;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Coverage and service"
        title="Warranty"
        description="Track warranty cover, service contracts, next service dates, and reminder lead times. Alerts are delivered through notifications."
        actions={
          canManage ? (
            <>
              {user?.role === 'ADMIN' ? (
                <Button variant="secondary" size="sm" onClick={() => void runReminders()} loading={running} leftIcon={<BellRing className="h-3.5 w-3.5" />}>
                  Run reminders
                </Button>
              ) : null}
              <Button size="sm" onClick={() => openCreate()} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add warranty
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Expiring in 30 days" value={counts?.expiring ?? 0} hint="Renewal decision needed" icon={<CalendarClock className="h-5 w-5" />} tone="warning" />
        <StatCard label="Expired cover" value={counts?.expired ?? 0} hint="Warranty period ended" icon={<ShieldAlert className="h-5 w-5" />} tone="danger" />
        <StatCard label="Service due" value={counts?.serviceDue ?? 0} hint="Within 30 days" icon={<Wrench className="h-5 w-5" />} tone="brand" />
        <StatCard label="No warranty record" value={counts?.missing ?? 0} hint="Assets missing coverage data" icon={<ShieldCheck className="h-5 w-5" />} tone="neutral" />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-end">
          <div className="flex-1">
            <Input label="Search warranty records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Asset, code, vendor, or department" />
          </div>
          <div className="w-full sm:w-52">
            <Select label="Show" value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="all">All records</option>
              <option value="attention">Expired and expiring</option>
            </Select>
          </div>
        </div>

        {records.isLoading ? <div className="p-4"><LoadingState label="Loading warranty records…" /></div> : records.isError ? (
          <div className="p-4"><ErrorState description="Warranty records could not be loaded." onRetry={() => void records.refetch()} /></div>
        ) : visibleRows.length === 0 ? (
          <EmptyState
            title="No warranty records"
            description={canManage ? 'Add coverage details to start receiving reminders.' : 'No warranty records are available for your assets.'}
            icon={<ShieldAlert className="h-5 w-5" />}
            action={canManage ? <Button size="sm" onClick={() => openCreate()}>Add warranty</Button> : undefined}
          />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Asset</TableHeaderCell>
                <TableHeaderCell>Coverage</TableHeaderCell>
                <TableHeaderCell>Warranty ends</TableHeaderCell>
                <TableHeaderCell>Next service</TableHeaderCell>
                <TableHeaderCell>Provider</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleRows.map((record) => (
                <TableRow key={record.id}>
                  <TableCell>
                    <Link to={`/assets/${record.assetId}`} className="group block">
                      <span className="font-medium text-slate-900 group-hover:text-brand-700">{record.asset?.name ?? 'Asset'}</span>
                      <span className="font-mono text-[11px] text-slate-500">{record.asset?.assetCode}</span>
                      <span className="block text-[10px] text-slate-400">{record.asset?.department?.name}</span>
                    </Link>
                  </TableCell>
                  <TableCell><span className="text-xs text-slate-600">{record.vendor ?? 'Unknown vendor'}</span></TableCell>
                  <TableCell><span className="text-xs text-slate-600">{record.warrantyEnd ? formatDate(record.warrantyEnd) : 'Not set'}</span></TableCell>
                  <TableCell>
                    <span className="text-xs text-slate-600">{record.nextServiceAt ? formatDate(record.nextServiceAt) : 'Not scheduled'}</span>
                    <span className="block text-[10px] text-slate-400">{record.reminderDays.join(', ')} day reminders</span>
                  </TableCell>
                  <TableCell><span className="text-xs text-slate-600">{record.serviceProvider ?? 'Not recorded'}</span></TableCell>
                  <TableCell><Badge tone={coverageTone(record)}>{coverageLabel(record)}</Badge></TableCell>
                  <TableCell>
                    {canManage ? (
                      <div className="flex justify-end">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(record)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>Edit</Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {canManage && (alerts.data?.missing.length ?? 0) > 0 ? (
        <Card>
          <div className="border-b border-slate-100 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Assets without warranty records</h2>
            <p className="mt-1 text-xs text-slate-500">Add coverage and service details so reminders can be scheduled.</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {(alerts.data?.missing ?? []).map((asset) => (
              <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">{asset.name}</p>
                  <p className="font-mono text-[11px] text-slate-500">{asset.assetCode} · {asset.department?.name}</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => openCreate(asset.id)} leftIcon={<Plus className="h-3.5 w-3.5" />}>Add warranty</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Warranty record"
        description="Coverage dates and reminder lead times are used by the scheduled reminder job."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button form="warranty-form" type="submit" loading={saving}>Save warranty</Button>
          </>
        }
      >
        <form id="warranty-form" className="space-y-4" onSubmit={save}>
          <Select label="Asset" value={form.assetId} onChange={(event) => setForm((value) => ({ ...value, assetId: event.target.value }))} required>
            <option value="">Choose an asset</option>
            {(assets.data?.items ?? []).map((asset) => (
              <option key={asset.id} value={asset.id}>{asset.assetCode} · {asset.name}</option>
            ))}
          </Select>
          <Input label="Vendor" value={form.vendor} onChange={(event) => setForm((value) => ({ ...value, vendor: event.target.value }))} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Warranty start" type="date" value={form.warrantyStart} onChange={(event) => setForm((value) => ({ ...value, warrantyStart: event.target.value }))} />
            <Input label="Warranty end" type="date" value={form.warrantyEnd} onChange={(event) => setForm((value) => ({ ...value, warrantyEnd: event.target.value }))} />
          </div>
          <Input label="Service provider" value={form.serviceProvider} onChange={(event) => setForm((value) => ({ ...value, serviceProvider: event.target.value }))} />
          <Input label="Service contract reference" value={form.serviceContractRef} onChange={(event) => setForm((value) => ({ ...value, serviceContractRef: event.target.value }))} />
          <Input label="Next service" type="date" value={form.nextServiceAt} onChange={(event) => setForm((value) => ({ ...value, nextServiceAt: event.target.value }))} />
          <Input label="Reminder days" value={form.reminderDays} onChange={(event) => setForm((value) => ({ ...value, reminderDays: event.target.value }))} hint="Comma-separated offsets before the due date." />
          <Textarea label="Contract details" value={form.serviceContractDetails} onChange={(event) => setForm((value) => ({ ...value, serviceContractDetails: event.target.value }))} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(event) => setForm((value) => ({ ...value, isActive: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
            Active coverage and reminders
          </label>
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>
    </div>
  );
}
