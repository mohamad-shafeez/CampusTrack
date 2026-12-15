import { useRef, useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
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
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow
} from '@/components/ui';
import { apiFetch, ApiClientError, apiUrl } from '@/services/api-client';
import { downloadText } from '@/lib/ui';

interface PreviewRow {
  rowNumber: number;
  data: Record<string, string>;
  errors: string[];
}

interface PreviewResult {
  rows: PreviewRow[];
  validCount: number;
  invalidCount: number;
  total: number;
}

interface ImportResult {
  importedCount: number;
  results: Array<{ rowNumber: number; assetCode: string; name: string }>;
  resultCsv: string;
}

export function ImportPage() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  async function downloadTemplate() {
    try {
      const response = await fetch(apiUrl('/imports/assets/template'), { credentials: 'include' });
      if (!response.ok) throw new Error('Template download failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'campustrack-asset-import-template.csv';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('The import template could not be downloaded.');
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('The CSV must be 1 MB or smaller.');
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setCsv(text);
    setPreview(null);
    setResult(null);
    setError('');
    await runPreview(text);
  }

  async function runPreview(text: string) {
    if (!text.trim()) {
      setError('Choose a CSV file to preview.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<PreviewResult>('/imports/assets/preview', {
        method: 'POST',
        body: JSON.stringify({ csv: text })
      });
      setPreview(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The CSV could not be validated.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }

  async function confirmImport() {
    if (!csv || !preview || preview.invalidCount > 0) return;
    setImporting(true);
    setError('');
    try {
      const data = await apiFetch<ImportResult>('/imports/assets/confirm', {
        method: 'POST',
        body: JSON.stringify({ csv })
      });
      setResult(data);
      setPreview(null);
      toast.success(`${data.importedCount} assets imported`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['assets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['reports'] })
      ]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The import failed. No rows were created.');
    } finally {
      setImporting(false);
    }
  }

  function reset() {
    setCsv('');
    setFileName('');
    setPreview(null);
    setResult(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bulk onboarding"
        title="CSV import"
        description="Validate up to 500 asset rows before committing. The entire import is transactional: one failure means nothing is created."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void downloadTemplate()} leftIcon={<Download className="h-3.5 w-3.5" />}>
            Download template
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Step 1</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">Prepare the CSV</p>
          <p className="mt-1 text-xs text-slate-500">Use the template headers exactly. Department and category codes must be active.</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Step 2</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">Validate every row</p>
          <p className="mt-1 text-xs text-slate-500">Preview catches missing columns, duplicates, bad dates, and department scope errors.</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Step 3</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">Import and label</p>
          <p className="mt-1 text-xs text-slate-500">Codes, QR identities, history, and audit records are generated for every valid row.</p>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Choose a file</CardTitle>
          <CardDescription>CSV only, up to 1 MB and 500 asset rows.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center hover:border-brand-300 hover:bg-brand-50/30">
            <FileSpreadsheet className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-700">{fileName || 'Select a CSV file'}</span>
            <span className="text-xs text-slate-500">Click to browse. The file is validated before anything is imported.</span>
            <input ref={inputRef} type="file" accept=".csv,text/csv" onChange={(event) => void onFile(event)} className="sr-only" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={loading} onClick={() => void runPreview(csv)} disabled={!csv} leftIcon={<Upload className="h-4 w-4" />}>
              Re-run validation
            </Button>
            <Button variant="ghost" onClick={reset} disabled={!csv && !preview && !result}>Clear</Button>
          </div>
          {error ? <ErrorState title="Import validation failed" description={error} onRetry={() => void runPreview(csv)} /> : null}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Validation preview</CardTitle>
              <CardDescription>{preview.total} rows inspected. Fix red rows before importing.</CardDescription>
            </div>
            <div className="flex gap-2">
              <Badge tone="success"><CheckCircle2 className="h-3.5 w-3.5" /> {preview.validCount} valid</Badge>
              <Badge tone={preview.invalidCount > 0 ? 'danger' : 'muted'}><XCircle className="h-3.5 w-3.5" /> {preview.invalidCount} invalid</Badge>
            </div>
          </CardHeader>
          <div className="max-h-[520px] overflow-auto">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Row</TableHeaderCell>
                  <TableHeaderCell>Asset</TableHeaderCell>
                  <TableHeaderCell>Department / category</TableHeaderCell>
                  <TableHeaderCell>Room</TableHeaderCell>
                  <TableHeaderCell>Purchase</TableHeaderCell>
                  <TableHeaderCell>Validation</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {preview.rows.map((row) => (
                  <TableRow key={row.rowNumber} className={row.errors.length > 0 ? 'bg-danger-50/40' : undefined}>
                    <TableCell><span className="font-mono text-xs text-slate-500">{row.rowNumber}</span></TableCell>
                    <TableCell>
                      <span className="font-medium text-slate-900">{row.data.name || 'Unnamed'}</span>
                      {row.data.assetCode ? <span className="block font-mono text-[10px] text-slate-400">{row.data.assetCode}</span> : null}
                    </TableCell>
                    <TableCell>
                      <span className="text-xs text-slate-600">{row.data.departmentCode || '—'} / {row.data.categoryCode || '—'}</span>
                    </TableCell>
                    <TableCell>{row.data.room || '—'}</TableCell>
                    <TableCell>
                      <span className="text-xs text-slate-600">{row.data.purchaseDate || '—'}</span>
                      <span className="block text-[10px] text-slate-400">{row.data.purchaseCost || '—'}</span>
                    </TableCell>
                    <TableCell>
                      {row.errors.length === 0 ? (
                        <Badge tone="success">Ready</Badge>
                      ) : (
                        <ul className="space-y-1 text-[11px] text-danger-700">
                          {row.errors.map((message) => <li key={message}>• {message}</li>)}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              {preview.invalidCount > 0 ? 'Fix the errors in your file and choose it again.' : 'All rows are valid. Importing is atomic.'}
            </p>
            <Button onClick={() => void confirmImport()} loading={importing} disabled={preview.invalidCount > 0 || preview.validCount === 0}>
              Import {preview.validCount} assets
            </Button>
          </div>
        </Card>
      ) : null}

      {result ? (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Import complete</CardTitle>
              <CardDescription>{result.importedCount} assets were registered with QR identities and history.</CardDescription>
            </div>
            <Badge tone="success"><CheckCircle2 className="h-3.5 w-3.5" /> Committed</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Row</TableHeaderCell>
                    <TableHeaderCell>Asset code</TableHeaderCell>
                    <TableHeaderCell>Name</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {result.results.map((row) => (
                    <TableRow key={`${row.rowNumber}-${row.assetCode}`}>
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell><span className="font-mono text-xs">{row.assetCode}</span></TableCell>
                      <TableCell>{row.name}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => downloadText('campustrack-import-result.csv', result.resultCsv)} leftIcon={<Download className="h-4 w-4" />}>
                Download result CSV
              </Button>
              <Button variant="ghost" onClick={reset}>Import another file</Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
