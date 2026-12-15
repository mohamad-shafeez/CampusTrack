import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatInrWhole } from '@campustrack/shared';
import { BarChart3, Download, FileSpreadsheet, FilterX, TrendingUp } from 'lucide-react';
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
import { CategorySelect, DepartmentSelect } from '@/components/EntitySelects';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError, apiUrl, toQuery } from '@/services/api-client';
import type { ReportData } from '@/types';
import { toast } from 'sonner';

const statusLabels: Record<string, string> = {
  IN_USE: 'In Use',
  IN_STORE: 'In Store',
  UNDER_REPAIR: 'Under Repair',
  DISPOSED: 'Disposed'
};

const statusColors: Record<string, string> = {
  IN_USE: 'bg-brand-500',
  IN_STORE: 'bg-success-500',
  UNDER_REPAIR: 'bg-warning-500',
  DISPOSED: 'bg-slate-300'
};

export function ReportsPage() {
  const { user } = useAuth();
  const [departmentId, setDepartmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exporting, setExporting] = useState(false);

  const filters = useMemo(
    () => ({
      departmentId: departmentId || undefined,
      categoryId: categoryId || undefined,
      status: status || undefined,
      from: from || undefined,
      to: to || undefined
    }),
    [departmentId, categoryId, status, from, to]
  );

  const report = useQuery({
    queryKey: ['reports', filters],
    queryFn: () => apiFetch<ReportData>(`/reports${toQuery(filters)}`)
  });

  async function exportCsv() {
    setExporting(true);
    try {
      const response = await fetch(apiUrl(`/reports/export.csv${toQuery(filters)}`), {
        credentials: 'include',
        headers: { Accept: 'text/csv' }
      });
      if (!response.ok) {
        throw new ApiClientError(response.status, 'EXPORT_FAILED', 'The export could not be generated.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `campustrack-assets-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success('CSV export downloaded');
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The export could not be generated.');
    } finally {
      setExporting(false);
    }
  }

  function reset() {
    setDepartmentId('');
    setCategoryId('');
    setStatus('');
    setFrom('');
    setTo('');
  }

  const data = report.data;
  const maxDepartment = Math.max(1, ...(data?.byDepartment.map((item) => item.count) ?? [1]));
  const maxMonthly = Math.max(1, ...(data?.monthly.map((item) => item.cost) ?? [1]));
  const statusEntries = Object.entries(data?.totals.status ?? {});

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analysis and exports"
        title="Reports"
        description="Filter the asset register by department, category, status, and purchase date, then export the matching rows to CSV."
        actions={
          <Button size="sm" onClick={() => void exportCsv()} loading={exporting} leftIcon={<Download className="h-3.5 w-3.5" />}>
            Export CSV
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 p-4 lg:grid-cols-[1fr_1fr_150px_150px_150px_auto]">
          <DepartmentSelect value={departmentId} onChange={setDepartmentId} includeAll disabled={user?.role === 'DEPARTMENT_HEAD'} />
          <CategorySelect value={categoryId} onChange={setCategoryId} includeAll />
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Input label="Purchased from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <Input label="Purchased to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          <div className="flex items-end">
            <Button variant="ghost" onClick={reset} leftIcon={<FilterX className="h-4 w-4" />}>Reset</Button>
          </div>
        </div>
      </Card>

      {report.isLoading ? (
        <LoadingState label="Building report…" />
      ) : report.isError || !data ? (
        <ErrorState description="The report could not be generated." onRetry={() => void report.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Assets in scope" value={data.totals.assets} hint="Matching all filters" icon={<BarChart3 className="h-5 w-5" />} />
            <StatCard label="Total purchase value" value={formatInrWhole(Number(data.totals.purchaseCost))} hint="Original cost, not depreciated" icon={<TrendingUp className="h-5 w-5" />} tone="brand" />
            <StatCard label="Currently allotted" value={data.totals.allocated} hint={`${data.totals.available} in store`} icon={<BarChart3 className="h-5 w-5" />} tone="success" />
            <StatCard label="Warranty exposure" value={data.warranty.expired + data.warranty.expiring} hint={`${data.warranty.missing} missing cover`} icon={<BarChart3 className="h-5 w-5" />} tone="warning" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Asset mix</CardTitle>
                <CardDescription>Status distribution for the filtered register.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                  {statusEntries.map(([key, value]) => (
                    <div
                      key={key}
                      className={statusColors[key] ?? 'bg-slate-300'}
                      style={{ width: `${data.totals.assets > 0 ? (value / data.totals.assets) * 100 : 0}%` }}
                      title={`${statusLabels[key] ?? key}: ${value}`}
                    />
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {statusEntries.map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                      <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                        <span className={`h-2.5 w-2.5 rounded-full ${statusColors[key] ?? 'bg-slate-300'}`} />
                        {statusLabels[key] ?? key}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">{value}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Department footprint</CardTitle>
                <CardDescription>Assets and value grouped by owning department.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.byDepartment.length === 0 ? (
                  <p className="text-sm text-slate-500">No departments match the filters.</p>
                ) : (
                  data.byDepartment.slice(0, 8).map((item) => (
                    <div key={item.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{item.name} <span className="text-slate-400">({item.code})</span></span>
                        <span className="text-slate-500">{item.count} · {formatInrWhole(item.cost)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${(item.count / maxDepartment) * 100}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Purchases over time</CardTitle>
                <CardDescription>Registered asset cost over the last six months.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex h-44 items-end gap-3">
                  {data.monthly.map((item) => (
                    <div key={item.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[9px] text-slate-400">{formatInrWhole(item.cost)}</span>
                      <div className="w-full rounded-t-lg bg-brand-500/80 transition-all" style={{ height: `${Math.max(3, (item.cost / maxMonthly) * 100)}%` }} title={`${item.month}: ${item.count} assets`} />
                      <span className="text-[10px] text-slate-500">{item.month.slice(5)}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Categories</CardTitle>
                <CardDescription>Counts by asset category.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.byCategory.length === 0 ? (
                  <p className="text-sm text-slate-500">No categories match the filters.</p>
                ) : (
                  data.byCategory.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                      <span className="text-xs text-slate-600">{item.name} <span className="font-mono text-[10px] text-slate-400">{item.codePrefix}</span></span>
                      <Badge tone="neutral">{item.count}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Department value breakdown</CardTitle>
                <CardDescription>Counts and original purchase values.</CardDescription>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </CardHeader>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Code</TableHeaderCell>
                  <TableHeaderCell>Assets</TableHeaderCell>
                  <TableHeaderCell>Purchase value</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.byDepartment.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell><span className="font-medium text-slate-900">{item.name}</span></TableCell>
                    <TableCell><span className="font-mono text-xs text-slate-600">{item.code}</span></TableCell>
                    <TableCell>{item.count}</TableCell>
                    <TableCell>{formatInrWhole(item.cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
