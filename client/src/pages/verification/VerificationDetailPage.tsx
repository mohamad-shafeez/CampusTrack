import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatDateTime } from '@campustrack/shared';
import { ArrowLeft, CheckCircle2, Download, Play, ScanLine, Search, ShieldCheck, XCircle } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AssetStatusBadge,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea
} from '@/components/ui';
import { QrScanner } from '@/components/QrScanner';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError, apiUrl } from '@/services/api-client';
import type { Asset, VerificationScan, VerificationSession } from '@/types';
import { humanize } from '@/lib/ui';

interface VerificationAsset {
  id: string;
  assetCode: string;
  name: string;
  status: Asset['status'];
  room: string;
  department: { name: string; code: string };
  verified: boolean;
}

interface VerificationDetail {
  session: VerificationSession & {
    scans: Array<VerificationScan & { scannedBy?: { id?: string; fullName: string } | null }>;
  };
  assets: VerificationAsset[];
  summary: {
    expected: number;
    verified: number;
    notFound: number;
    duplicates: number;
    outsideScope: number;
  };
}

const statusTone = {
  DRAFT: 'muted',
  IN_PROGRESS: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'danger'
} as const;

export function VerificationDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [cameraActive, setCameraActive] = useState(false);
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');

  const detail = useQuery({
    queryKey: ['verification', id],
    queryFn: () => apiFetch<VerificationDetail>(`/verification/sessions/${id}`),
    enabled: Boolean(id)
  });

  const canManage = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';
  const session = detail.data?.session;
  const summary = detail.data?.summary;

  const assets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (detail.data?.assets ?? []).filter((asset) => {
      if (onlyMissing && asset.verified) return false;
      if (!term) return true;
      return [asset.assetCode, asset.name, asset.room, asset.department.name]
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [detail.data?.assets, onlyMissing, search]);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['verification', id] }),
      queryClient.invalidateQueries({ queryKey: ['verification-sessions'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['notification-count'] })
    ]);
  }

  async function start() {
    try {
      await apiFetch(`/verification/sessions/${id}/start`, { method: 'POST' });
      toast.success('Verification started');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The session could not be started.');
    }
  }

  async function scan(value: string) {
    if (!value.trim()) return;
    setScanning(true);
    setError('');
    try {
      const result = await apiFetch<{
        duplicate: boolean;
        isWithinScope: boolean;
        asset: { assetCode: string; name: string; department: string };
      }>(`/verification/sessions/${id}/scan`, {
        method: 'POST',
        body: JSON.stringify({ code: value.trim() })
      });
      setCode('');
      if (result.duplicate) {
        toast.warning(`${result.asset.assetCode} was already scanned`);
      } else if (!result.isWithinScope) {
        toast.warning(`${result.asset.assetCode} is outside this session's scope`);
      } else {
        toast.success(`${result.asset.name} verified`);
      }
      setCameraActive(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The asset could not be scanned.');
    } finally {
      setScanning(false);
    }
  }

  function handleCameraResult(text: string) {
    const match = text.match(/\/a\/([A-Za-z0-9_-]+)/);
    void scan(match?.[1] ?? text);
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    void scan(code);
  }

  async function complete(event: FormEvent) {
    event.preventDefault();
    setCompleting(true);
    try {
      await apiFetch(`/verification/sessions/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ notes: notes || undefined })
      });
      toast.success('Verification completed');
      setCompleteOpen(false);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The session could not be completed.');
    } finally {
      setCompleting(false);
    }
  }

  async function exportCsv() {
    try {
      const response = await fetch(apiUrl(`/verification/sessions/${id}/export.csv`), { credentials: 'include' });
      if (!response.ok) throw new Error('Export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `verification-${id}.csv`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('The verification export could not be downloaded.');
    }
  }

  if (detail.isLoading) {
    return <LoadingState label="Loading verification…" />;
  }
  if (detail.isError || !detail.data || !session) {
    return <ErrorState description="This verification could not be loaded or is outside your scope." onRetry={() => void detail.refetch()} />;
  }

  const percent = session.expectedCount > 0 ? Math.round((session.verifiedCount / session.expectedCount) * 100) : 0;
  const scans = session.scans;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Physical verification"
        title={session.name}
        description={`${humanize(session.scope)} · ${formatDate(session.sessionDate)} · ${session.expectedCount} expected assets`}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate('/verification')} leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>Back</Button>
            {canManage ? (
              <Button variant="secondary" size="sm" onClick={() => void exportCsv()} leftIcon={<Download className="h-3.5 w-3.5" />}>Export CSV</Button>
            ) : null}
            {session.status === 'DRAFT' && canManage ? (
              <Button size="sm" onClick={() => void start()} leftIcon={<Play className="h-3.5 w-3.5" />}>Start session</Button>
            ) : null}
            {session.status === 'IN_PROGRESS' && canManage ? (
              <Button size="sm" onClick={() => { setNotes(session.notes ?? ''); setCompleteOpen(true); }} leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}>Complete</Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={statusTone[session.status]}>{humanize(session.status)}</Badge>
        <Badge tone="neutral">{humanize(session.scope)}</Badge>
        {session.startedAt ? <span className="text-xs text-slate-500">Started {formatDateTime(session.startedAt)}</span> : null}
        {session.completedAt ? <span className="text-xs text-slate-500">Completed {formatDateTime(session.completedAt)}</span> : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Expected" value={summary?.expected ?? 0} hint="Frozen at creation" icon={<ShieldCheck className="h-5 w-5" />} tone="neutral" />
        <StatCard label="Verified" value={summary?.verified ?? 0} hint={`${percent}% of expected assets`} icon={<CheckCircle2 className="h-5 w-5" />} tone="success" />
        <StatCard label="Not found" value={summary?.notFound ?? 0} hint="Not yet scanned in scope" icon={<XCircle className="h-5 w-5" />} tone="warning" />
        <StatCard label="Duplicates / outside" value={(summary?.duplicates ?? 0) + (summary?.outsideScope ?? 0)} hint="Review scan exceptions" icon={<ScanLine className="h-5 w-5" />} tone="danger" />
      </div>

      <Card>
        <CardContent>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-600">Verification progress</p>
            <p className="text-xs text-slate-500">{session.verifiedCount} / {session.expectedCount} · {percent}%</p>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-success-500 transition-all" style={{ width: `${percent}%` }} />
          </div>
          {summary && summary.duplicates > 0 ? <p className="mt-2 text-xs text-warning-700">{summary.duplicates} duplicate scan(s) recorded.</p> : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_0.8fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Expected assets</CardTitle>
              <CardDescription>Scan labels or search the list. Use Missing only to focus follow-up.</CardDescription>
            </div>
            <Badge tone="info">{assets.length} shown</Badge>
          </CardHeader>
          <div className="flex flex-col gap-3 border-y border-slate-100 p-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input label="Search expected assets" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Code, name, room, or department" />
            </div>
            <label className="flex h-10 items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
              Missing only
            </label>
          </div>
          {assets.length === 0 ? (
            <EmptyState title="No matching assets" description="Clear the filters to see all expected assets." icon={<ShieldCheck className="h-5 w-5" />} />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Asset</TableHeaderCell>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Room</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Verified</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {assets.map((asset) => (
                  <TableRow key={asset.id} className={asset.verified ? 'bg-success-50/30' : undefined}>
                    <TableCell>
                      <Link to={`/assets/${asset.id}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{asset.name}</span>
                        <span className="font-mono text-[11px] text-slate-500">{asset.assetCode}</span>
                      </Link>
                    </TableCell>
                    <TableCell>{asset.department.name}</TableCell>
                    <TableCell>{asset.room}</TableCell>
                    <TableCell><AssetStatusBadge status={asset.status} /></TableCell>
                    <TableCell>
                      {asset.verified ? <Badge tone="success"><CheckCircle2 className="h-3.5 w-3.5" /> Verified</Badge> : <Badge tone="muted">Missing</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <div className="space-y-6">
          {session.status === 'IN_PROGRESS' ? (
            <Card>
              <CardHeader>
                <CardTitle>Scan an asset</CardTitle>
                <CardDescription>Camera or manual code entry. Each valid asset is counted once.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <QrScanner active={cameraActive} onResult={handleCameraResult} />
                <Button
                  variant={cameraActive ? 'secondary' : 'primary'}
                  className="w-full"
                  onClick={() => setCameraActive((value) => !value)}
                  leftIcon={<ScanLine className="h-4 w-4" />}
                >
                  {cameraActive ? 'Stop camera' : 'Start camera'}
                </Button>
                <form className="space-y-3 border-t border-slate-100 pt-4" onSubmit={submitCode}>
                  <Input label="Asset code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="CSE-LAP-0001" required />
                  <Button type="submit" className="w-full" loading={scanning} leftIcon={<Search className="h-4 w-4" />}>Verify code</Button>
                </form>
                {error ? <p className="rounded-lg border border-danger-100 bg-danger-50 p-3 text-xs text-danger-700">{error}</p> : null}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="text-center">
                <ShieldCheck className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  {session.status === 'DRAFT' ? 'Start the session to scan assets.' : session.status === 'COMPLETED' ? 'This verification is closed and read-only.' : 'Scanning is unavailable.'}
                </p>
                {session.status === 'DRAFT' && canManage ? <Button size="sm" className="mt-3" onClick={() => void start()}>Start session</Button> : null}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Recent scans</CardTitle>
              <CardDescription>{scans.length} scan events recorded.</CardDescription>
            </CardHeader>
            <CardContent>
              {scans.length === 0 ? (
                <p className="text-sm text-slate-500">No scans yet.</p>
              ) : (
                <ul className="max-h-80 space-y-2 overflow-auto">
                  {scans.slice(0, 12).map((scan) => {
                    const asset = detail.data?.assets.find((item) => item.id === scan.assetId);
                    return (
                      <li key={scan.id} className={`rounded-xl border p-3 ${scan.isWithinScope ? 'border-slate-200' : 'border-warning-100 bg-warning-50/50'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-xs font-semibold text-slate-800">{asset?.assetCode ?? scan.assetId.slice(0, 8)}</p>
                          <Badge tone={scan.isWithinScope ? 'success' : 'warning'}>{scan.isWithinScope ? 'In scope' : 'Outside'}</Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">{scan.scannedBy?.fullName ?? 'Unknown'} · {formatDateTime(scan.scannedAt)}</p>
                        {scan.note ? <p className="mt-1 text-[10px] text-slate-400">{scan.note}</p> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Complete verification"
        description="Closing the session records the final counts and makes the audit read-only."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleteOpen(false)}>Cancel</Button>
            <Button form="complete-verification-form" type="submit" loading={completing}>Complete session</Button>
          </>
        }
      >
        <form id="complete-verification-form" className="space-y-4" onSubmit={complete}>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
            {summary?.verified ?? 0} of {summary?.expected ?? 0} assets verified · {summary?.notFound ?? 0} missing.
          </div>
          <Textarea label="Closing notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Discrepancies, follow-up actions, or context" />
        </form>
      </Dialog>
    </div>
  );
}
