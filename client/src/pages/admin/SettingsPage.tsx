import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Building2, Save, Settings2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
  PageHeader
} from '@/components/ui';
import { apiFetch, ApiClientError } from '@/services/api-client';

interface SettingsShape {
  collegeName: string;
  collegeShortName: string;
  supportEmail: string;
  timezone: string;
  defaultReminderDays: number[];
  allowStaffReservations: boolean;
  allowStaffProcurement: boolean;
}

const fallback: SettingsShape = {
  collegeName: 'CampusTrack College',
  collegeShortName: 'CampusTrack',
  supportEmail: 'support@campustrack.local',
  timezone: 'Asia/Kolkata',
  defaultReminderDays: [30, 15, 7],
  allowStaffReservations: true,
  allowStaffProcurement: true
};

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsShape>(fallback);
  const [reminderDays, setReminderDays] = useState('30, 15, 7');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ settings: Record<string, unknown> }>('/settings')
  });

  useEffect(() => {
    const data = settings.data?.settings;
    if (!data) return;
    const next: SettingsShape = {
      collegeName: typeof data.collegeName === 'string' ? data.collegeName : fallback.collegeName,
      collegeShortName: typeof data.collegeShortName === 'string' ? data.collegeShortName : fallback.collegeShortName,
      supportEmail: typeof data.supportEmail === 'string' ? data.supportEmail : fallback.supportEmail,
      timezone: typeof data.timezone === 'string' ? data.timezone : fallback.timezone,
      defaultReminderDays: Array.isArray(data.defaultReminderDays)
        ? data.defaultReminderDays.filter((value): value is number => typeof value === 'number')
        : fallback.defaultReminderDays,
      allowStaffReservations: data.allowStaffReservations !== false,
      allowStaffProcurement: data.allowStaffProcurement !== false
    };
    setForm(next);
    setReminderDays(next.defaultReminderDays.join(', '));
  }, [settings.data?.settings]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const days = reminderDays
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0 && value <= 365);
    if (days.length === 0) {
      setError('Add at least one reminder day between 1 and 365.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ ...form, defaultReminderDays: days })
      });
      toast.success('College settings saved');
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      await queryClient.invalidateQueries({ queryKey: ['public-settings'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  if (settings.isLoading) {
    return <LoadingState label="Loading college settings…" />;
  }
  if (settings.isError) {
    return <ErrorState description="Settings could not be loaded." onRetry={() => void settings.refetch()} />;
  }

  return (
    <form className="space-y-6" onSubmit={save}>
      <PageHeader
        eyebrow="System administration"
        title="Settings"
        description="College identity, reminders, and staff workflow switches. Changes are audit logged."
        actions={<Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>Save settings</Button>}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <CardTitle>College identity</CardTitle>
            </div>
            <CardDescription>Shown on public verification pages and reports.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input label="College name" value={form.collegeName} onChange={(event) => setForm((value) => ({ ...value, collegeName: event.target.value }))} required />
            <Input label="Short name" value={form.collegeShortName} onChange={(event) => setForm((value) => ({ ...value, collegeShortName: event.target.value }))} required />
            <Input label="Support email" type="email" value={form.supportEmail} onChange={(event) => setForm((value) => ({ ...value, supportEmail: event.target.value }))} required />
            <Input label="Timezone" value={form.timezone} onChange={(event) => setForm((value) => ({ ...value, timezone: event.target.value }))} hint="IANA timezone, e.g. Asia/Kolkata." required />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <CardTitle>Warranty reminders</CardTitle>
            </div>
            <CardDescription>Default lead times for expiry and service reminders.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label="Reminder days before due date"
              value={reminderDays}
              onChange={(event) => setReminderDays(event.target.value)}
              hint="Comma-separated day offsets, for example 30, 15, 7."
              required
            />
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-500">
              Reminders are generated by the scheduled job and appear in the notification centre and warranty page.
            </div>
            {error ? <p role="alert" className="text-xs text-danger-700">{error}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <CardTitle>Staff workflows</CardTitle>
            </div>
            <CardDescription>Allow staff to start reservations and procurement requests.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={form.allowStaffReservations}
                onChange={(event) => setForm((value) => ({ ...value, allowStaffReservations: event.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">Staff reservations</span>
                <span className="text-xs text-slate-500">Staff can request bookable equipment in their department.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={form.allowStaffProcurement}
                onChange={(event) => setForm((value) => ({ ...value, allowStaffProcurement: event.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">Staff procurement requests</span>
                <span className="text-xs text-slate-500">Staff can submit purchase requests for department review.</span>
              </span>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <CardTitle>Security posture</CardTitle>
            </div>
            <CardDescription>Immutable records and role enforcement are always on.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <span>Append-only asset history</span>
              <Badge tone="success">Enabled</Badge>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <span>API audit log</span>
              <Badge tone="success">Enabled</Badge>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <span>Department isolation</span>
              <Badge tone="success">Enforced</Badge>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <span>Reservation overlap protection</span>
              <Badge tone="success">Database constraint</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
