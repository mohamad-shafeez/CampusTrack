import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Boxes, Save } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Textarea
} from '@/components/ui';
import { CategorySelect, DepartmentSelect } from '@/components/EntitySelects';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Asset, AssetDetail } from '@/types';

function FormSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

const today = new Date().toISOString().slice(0, 10);

export function AssetFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    categoryId: '',
    departmentId: user?.role === 'DEPARTMENT_HEAD' ? user.departmentId ?? '' : '',
    building: '',
    room: '',
    locationNotes: '',
    status: 'IN_STORE',
    purchaseDate: today,
    purchaseCost: '',
    vendor: '',
    purchaseReference: '',
    manufacturer: '',
    model: '',
    serialNumber: '',
    description: '',
    disposalReason: '',
    isBookable: false,
    rowVersion: 0
  });

  const detail = useQuery({
    queryKey: ['asset', id],
    queryFn: () => apiFetch<AssetDetail>(`/assets/${id}`),
    enabled: editing
  });

  useEffect(() => {
    const asset = detail.data?.asset;
    if (!asset) {
      return;
    }
    setForm({
      name: asset.name,
      categoryId: asset.categoryId,
      departmentId: asset.departmentId,
      building: asset.building ?? '',
      room: asset.room,
      locationNotes: asset.locationNotes ?? '',
      status: asset.status,
      purchaseDate: asset.purchaseDate.slice(0, 10),
      purchaseCost: String(asset.purchaseCost),
      vendor: asset.vendor ?? '',
      purchaseReference: asset.purchaseReference ?? '',
      manufacturer: asset.manufacturer ?? '',
      model: asset.model ?? '',
      serialNumber: asset.serialNumber ?? '',
      description: asset.description ?? '',
      disposalReason: asset.disposalReason ?? '',
      isBookable: asset.isBookable,
      rowVersion: asset.rowVersion
    });
  }, [detail.data?.asset]);

  const statusOptions = useMemo(() => {
    if (!editing) {
      return [
        { value: 'IN_STORE', label: 'In Store' },
        { value: 'UNDER_REPAIR', label: 'Under Repair' }
      ];
    }
    if (detail.data?.asset.status === 'DISPOSED' && user?.role !== 'ADMIN') {
      return [{ value: 'DISPOSED', label: 'Disposed' }];
    }
    const base = [
      { value: 'IN_STORE', label: 'In Store' },
      { value: 'UNDER_REPAIR', label: 'Under Repair' },
      ...(user?.role === 'ADMIN' ? [{ value: 'DISPOSED', label: 'Disposed' }] : [])
    ];
    if (detail.data?.asset.status === 'IN_USE') {
      base.unshift({ value: 'IN_USE', label: 'In Use (managed by assignment)' });
    }
    return base;
  }, [detail.data?.asset.status, editing, user?.role]);

  if (editing && detail.isLoading) {
    return <LoadingState label="Loading asset…" />;
  }
  if (editing && (detail.isError || !detail.data)) {
    return <ErrorState description="This asset could not be loaded." onRetry={() => void detail.refetch()} />;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSaving(true);
    const payload: Record<string, unknown> = {
      name: form.name,
      categoryId: form.categoryId,
      departmentId: form.departmentId,
      building: form.building || undefined,
      room: form.room,
      locationNotes: form.locationNotes || undefined,
      ...(form.status === 'IN_USE' ? {} : { status: form.status }),
      purchaseDate: form.purchaseDate,
      purchaseCost: Number(form.purchaseCost),
      vendor: form.vendor || undefined,
      purchaseReference: form.purchaseReference || undefined,
      manufacturer: form.manufacturer || undefined,
      model: form.model || undefined,
      serialNumber: form.serialNumber || undefined,
      description: form.description || undefined,
      ...(form.status === 'DISPOSED' ? { disposalReason: form.disposalReason || undefined } : {}),
      isBookable: form.status === 'DISPOSED' ? false : form.isBookable,
      ...(editing ? { rowVersion: form.rowVersion } : {})
    };
    try {
      const result = await apiFetch<{ asset: Asset }>(editing ? `/assets/${id}` : '/assets', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      toast.success(editing ? 'Asset updated' : 'Asset registered');
      navigate(`/assets/${result.asset.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The asset could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={editing ? 'Asset record' : 'New asset'}
        title={editing ? `Edit ${detail.data?.asset.name ?? 'asset'}` : 'Register an asset'}
        description="The system generates the asset code and public QR identity. Every change is added to the asset timeline."
        actions={
          <Button variant="secondary" size="sm" onClick={() => navigate(-1)} leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            Back
          </Button>
        }
      />

      <form className="space-y-6" onSubmit={onSubmit}>
        <FormSection title="Identification" description="Name, category, and responsible department.">
          <Input
            label="Asset name"
            value={form.name}
            onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))}
            placeholder="Dell Latitude 5540 laptop"
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <CategorySelect
              value={form.categoryId}
              onChange={(value) => setForm((current) => ({ ...current, categoryId: value }))}
              required
            />
            <DepartmentSelect
              value={form.departmentId}
              onChange={(value) => setForm((current) => ({ ...current, departmentId: value }))}
              disabled={user?.role === 'DEPARTMENT_HEAD'}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Manufacturer"
              value={form.manufacturer}
              onChange={(event) => setForm((value) => ({ ...value, manufacturer: event.target.value }))}
              placeholder="Dell"
            />
            <Input
              label="Model"
              value={form.model}
              onChange={(event) => setForm((value) => ({ ...value, model: event.target.value }))}
              placeholder="Latitude 5540"
            />
          </div>
          <Input
            label="Serial number"
            value={form.serialNumber}
            onChange={(event) => setForm((value) => ({ ...value, serialNumber: event.target.value }))}
            hint="Unique when supplied. Useful for warranty and service matching."
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(event) => setForm((value) => ({ ...value, description: event.target.value }))}
            placeholder="Configuration, accessories, or identifying details"
          />
        </FormSection>

        <FormSection title="Location and availability" description="Where the asset is kept and whether it can be reserved.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Building"
              value={form.building}
              onChange={(event) => setForm((value) => ({ ...value, building: event.target.value }))}
              placeholder="Academic Block A"
            />
            <Input
              label="Room"
              value={form.room}
              onChange={(event) => setForm((value) => ({ ...value, room: event.target.value }))}
              placeholder="A-204"
              required
            />
          </div>
          <Input
            label="Location notes"
            value={form.locationNotes}
            onChange={(event) => setForm((value) => ({ ...value, locationNotes: event.target.value }))}
            placeholder="Locked cabinet, lab store, etc."
          />
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
            <input
              type="checkbox"
              checked={form.status === 'DISPOSED' ? false : form.isBookable}
              disabled={form.status === 'DISPOSED'}
              onChange={(event) => setForm((value) => ({ ...value, isBookable: event.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span>
              <span className="block font-medium text-slate-800">Allow staff reservations</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                Bookable assets in store can be requested for a date and time window. Reservations are checked for overlaps.
              </span>
            </span>
          </label>
        </FormSection>

        <FormSection title="Purchase and status" description="Financial reference details and the asset's current operating state.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Purchase date"
              type="date"
              value={form.purchaseDate}
              max={today}
              onChange={(event) => setForm((value) => ({ ...value, purchaseDate: event.target.value }))}
              required
            />
            <Input
              label="Purchase cost (INR)"
              type="number"
              min="0"
              step="0.01"
              value={form.purchaseCost}
              onChange={(event) => setForm((value) => ({ ...value, purchaseCost: event.target.value }))}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Vendor"
              value={form.vendor}
              onChange={(event) => setForm((value) => ({ ...value, vendor: event.target.value }))}
            />
            <Input
              label="Invoice or purchase reference"
              value={form.purchaseReference}
              onChange={(event) => setForm((value) => ({ ...value, purchaseReference: event.target.value }))}
            />
          </div>
          <Select
            label="Status"
            value={form.status}
            onChange={(event) =>
              setForm((value) => ({
                ...value,
                status: event.target.value,
                isBookable: event.target.value === 'DISPOSED' ? false : value.isBookable
              }))
            }
            disabled={editing && detail.data?.asset.status === 'IN_USE'}
            hint={editing ? 'Return an allotted asset before changing its operating status.' : 'New assets begin in store or under repair.'}
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          {form.status === 'DISPOSED' ? (
            <Textarea
              label="Disposal reason"
              value={form.disposalReason}
              onChange={(event) => setForm((value) => ({ ...value, disposalReason: event.target.value }))}
              placeholder="Explain why the asset is being retired, including approval reference if applicable."
              required
            />
          ) : null}
        </FormSection>

        {error ? (
          <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-4 py-3 text-sm text-danger-700">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            to={editing ? `/assets/${id}` : '/assets'}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <Button type="submit" loading={saving} leftIcon={editing ? <Save className="h-4 w-4" /> : <Boxes className="h-4 w-4" />}>
            {editing ? 'Save changes' : 'Register asset'}
          </Button>
        </div>
      </form>
    </div>
  );
}
