import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QrCode, Search, Printer, CheckSquare, Square } from 'lucide-react';
import { toast } from 'sonner';
import {
  AssetStatusBadge,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Select
} from '@/components/ui';
import { apiFetch, ApiClientError, apiUrl } from '@/services/api-client';
import type { Asset } from '@/types';

interface LabelItem {
  id: string;
  assetCode: string;
  name: string;
  department: string;
  publicUrl: string;
  qrUrl: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

export function QrCentrePage() {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [columns, setColumns] = useState('3');
  const [paperSize, setPaperSize] = useState('A4');
  const [generating, setGenerating] = useState(false);

  const query = useQuery({
    queryKey: ['assets', 'qr-centre'],
    queryFn: () =>
      apiFetch<{ items: Asset[]; pagination: { total: number } }>('/assets?pageSize=100&sort=assetCode&direction=asc')
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const items = query.data?.items ?? [];
    if (!term) {
      return items;
    }
    return items.filter((asset) =>
      [asset.name, asset.assetCode, asset.room, asset.department?.name, asset.category?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [query.data?.items, search]);

  const allVisibleSelected = visible.length > 0 && visible.every((asset) => selected.includes(asset.id));

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  function toggleAll() {
    if (allVisibleSelected) {
      setSelected((current) => current.filter((id) => !visible.some((asset) => asset.id === id)));
    } else {
      setSelected((current) => [...new Set([...current, ...visible.map((asset) => asset.id)])]);
    }
  }

  async function generateLabels() {
    if (selected.length === 0) {
      toast.error('Select at least one asset');
      return;
    }
    setGenerating(true);
    try {
      const result = await apiFetch<{ columns: number; items: LabelItem[] }>('/qr/labels', {
        method: 'POST',
        body: JSON.stringify({ assetIds: selected, columns: Number(columns) })
      });
      const labelHtml = result.items
        .map(
          (item) => `
            <article class="label">
              <img src="${escapeHtml(`${window.location.origin}${apiUrl(`/assets/${item.id}/qr`)}`)}" alt="" />
              <div>
                <p class="code">${escapeHtml(item.assetCode)}</p>
                <p class="name">${escapeHtml(item.name)}</p>
                <p class="dept">${escapeHtml(item.department)}</p>
                <p class="hint">Scan for asset details</p>
              </div>
            </article>`
        )
        .join('');
      const printWindow = window.open('', '_blank', 'width=900,height=720');
      if (!printWindow) {
        toast.error('Allow pop-ups to print the label sheet.');
        return;
      }
      printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>CampusTrack QR label sheet</title>
        <style>
          *{box-sizing:border-box} body{font-family:Inter,Arial,sans-serif;color:#111d33;margin:24px}
          h1{font-size:18px;margin:0 0 4px} .meta{color:#64748b;font-size:12px;margin-bottom:20px}
          .sheet{display:grid;grid-template-columns:repeat(${result.columns},1fr);gap:12px}
          .label{display:flex;gap:10px;align-items:center;border:1px solid #cbd5e1;border-radius:12px;padding:10px;break-inside:avoid}
          img{width:96px;height:96px;flex-shrink:0}
          p{margin:0} .code{font-family:ui-monospace,monospace;font-size:13px;font-weight:700}
          .name{font-size:11px;margin-top:2px} .dept{font-size:10px;color:#64748b;margin-top:2px}
          .hint{font-size:8px;color:#94a3b8;margin-top:6px;text-transform:uppercase;letter-spacing:.08em}
          @page{size:${paperSize};margin:10mm}
          @media print{body{margin:0} .no-print{display:none} }
        </style></head><body>
        <h1>CampusTrack asset labels</h1>
        <p class="meta">${result.items.length} labels · ${new Date().toLocaleString('en-IN')} · ${result.columns} columns</p>
        <section class="sheet">${labelHtml}</section>
        <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
        </body></html>`);
      printWindow.document.close();
      toast.success('Label sheet ready');
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Labels could not be generated.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="QR operations"
        title="QR Centre"
        description="Select assets, choose a label layout, and print a sheet with a unique scan link for each asset."
        actions={
          <Button onClick={() => void generateLabels()} loading={generating} leftIcon={<Printer className="h-4 w-4" />}>
            Print {selected.length > 0 ? `${selected.length} ` : ''}labels
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Assets in scope</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{query.data?.pagination.total ?? '—'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Selected</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{selected.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Layout</p>
          <div className="mt-1 space-y-2">
            <Select value={columns} onChange={(event) => setColumns(event.target.value)} aria-label="Label columns">
              <option value="2">2 columns</option>
              <option value="3">3 columns</option>
              <option value="4">4 columns</option>
            </Select>
            <Select value={paperSize} onChange={(event) => setPaperSize(event.target.value)} aria-label="Paper size">
              <option value="A4">A4 paper</option>
              <option value="Letter">Letter paper</option>
            </Select>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-end">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input
              label="Find assets"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, code, room, or department"
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={toggleAll} leftIcon={allVisibleSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}>
              {allVisibleSelected ? 'Clear visible' : 'Select visible'}
            </Button>
            <Button variant="ghost" onClick={() => setSelected([])}>Clear all</Button>
          </div>
        </div>

        {query.isLoading ? (
          <div className="p-4"><LoadingState label="Loading asset labels…" /></div>
        ) : query.isError ? (
          <div className="p-4"><ErrorState description="Assets could not be loaded." onRetry={() => void query.refetch()} /></div>
        ) : visible.length === 0 ? (
          <EmptyState title="No assets found" description="Try a different search or check your department scope." icon={<QrCode className="h-5 w-5" />} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((asset) => {
              const checked = selected.includes(asset.id);
              return (
                <li key={asset.id} className="flex flex-wrap items-center gap-3 p-4 hover:bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => toggle(asset.id)}
                    aria-label={`${checked ? 'Deselect' : 'Select'} ${asset.name}`}
                    className={`flex h-5 w-5 items-center justify-center rounded border ${checked ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-surface text-transparent'}`}
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{asset.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{asset.assetCode}</p>
                  </div>
                  <Badge tone="muted">{asset.department?.code ?? asset.department?.name}</Badge>
                  <span className="hidden text-xs text-slate-500 sm:block">{asset.building ? `${asset.building} · ` : ''}{asset.room}</span>
                  <AssetStatusBadge status={asset.status} />
                  <a
                    href={apiUrl(`/assets/${asset.id}/qr`)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Open QR for ${asset.name}`}
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
