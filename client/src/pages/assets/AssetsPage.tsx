import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatInrWhole } from '@campustrack/shared';
import {
  Boxes,
  ChevronRight,
  Download,
  Plus,
  QrCode,
  Search,
  SlidersHorizontal,
  Upload
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
  Pagination,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow
} from '@/components/ui';
import { CategorySelect, DepartmentSelect } from '@/components/EntitySelects';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, toQuery } from '@/services/api-client';
import type { Asset } from '@/types';

interface AssetListResult {
  items: Asset[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

const statusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'IN_USE', label: 'In Use' },
  { value: 'IN_STORE', label: 'In Store' },
  { value: 'UNDER_REPAIR', label: 'Under Repair' },
  { value: 'DISPOSED', label: 'Disposed' }
];

export function AssetsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  const query = useQuery({
    queryKey: ['assets', { search, departmentId, categoryId, status, page }],
    queryFn: () =>
      apiFetch<AssetListResult>(
        `/assets${toQuery({
          search: search.trim() || undefined,
          departmentId: departmentId || undefined,
          categoryId: categoryId || undefined,
          status: status || undefined,
          page,
          pageSize: 15,
          sort: 'updatedAt',
          direction: 'desc'
        })}`
      )
  });

  const canManage = user?.role === 'ADMIN' || user?.role === 'DEPARTMENT_HEAD';
  const title = user?.role === 'STAFF' ? 'My Assets' : 'Assets';
  const assets = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const pagination = query.data?.pagination;
  const totalValue = useMemo(
    () => assets.reduce((sum, asset) => sum + Number(asset.purchaseCost ?? 0), 0),
    [assets]
  );

  function resetFilters() {
    setSearch('');
    setDepartmentId('');
    setCategoryId('');
    setStatus('');
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Asset register"
        title={title}
        description={
          canManage
            ? 'Search, register, and inspect every asset with a unique code, department owner, and full timeline.'
            : 'Equipment currently allotted to you, with location and accountability details.'
        }
        actions={
          canManage ? (
            <>
              {user?.role === 'ADMIN' ? (
                <Button variant="secondary" size="sm" onClick={() => navigate('/imports')} leftIcon={<Upload className="h-3.5 w-3.5" />}>
                  Import CSV
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => navigate('/qr')} leftIcon={<QrCode className="h-3.5 w-3.5" />}>
                QR labels
              </Button>
              <Button size="sm" onClick={() => navigate('/assets/new')} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Register asset
              </Button>
            </>
          ) : (
            <Badge tone="info">Department-assigned equipment</Badge>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Matching assets</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{query.data?.pagination.total ?? '—'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Visible value</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{formatInrWhole(totalValue)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Scope</p>
          <p className="mt-1 text-sm font-medium text-slate-800">
            {user?.role === 'ADMIN' ? 'All departments' : user?.department?.name ?? 'Your department'}
          </p>
        </Card>
      </div>

      <Card>
        <div className="border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-slate-400" aria-hidden="true" />
              <Input
                label="Search the register"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Asset name, code, serial number, or room"
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => setShowFilters((value) => !value)}
                leftIcon={<SlidersHorizontal className="h-4 w-4" />}
              >
                Filters
              </Button>
              <Button
                variant="ghost"
                onClick={resetFilters}
                leftIcon={<Download className="h-4 w-4 rotate-180" />}
              >
                Reset
              </Button>
            </div>
          </div>

          {showFilters ? (
            <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
              <DepartmentSelect
                value={departmentId}
                onChange={(value) => {
                  setDepartmentId(value);
                  setPage(1);
                }}
                includeAll
              />
              <CategorySelect
                value={categoryId}
                onChange={(value) => {
                  setCategoryId(value);
                  setPage(1);
                }}
                includeAll
              />
              <Select
                label="Status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        {query.isLoading ? (
          <div className="p-4">
            <LoadingState label="Loading assets…" />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState description="The asset register could not be loaded." onRetry={() => void query.refetch()} />
          </div>
        ) : assets.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No assets match these filters"
              description={canManage ? 'Register a new asset or clear the filters to see the full register.' : 'No equipment is currently allotted to you.'}
              icon={<Boxes className="h-5 w-5" />}
              action={
                canManage ? (
                  <Button size="sm" onClick={() => navigate('/assets/new')} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                    Register asset
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Asset</TableHeaderCell>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Location</TableHeaderCell>
                  <TableHeaderCell>Held by</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Updated</TableHeaderCell>
                  <TableHeaderCell><span className="sr-only">Open</span></TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {assets.map((asset) => (
                  <TableRow key={asset.id}>
                    <TableCell>
                      <Link to={`/assets/${asset.id}`} className="group block">
                        <span className="font-medium text-slate-900 group-hover:text-brand-700">{asset.name}</span>
                        <span className="mt-0.5 block font-mono text-[11px] text-slate-500">{asset.assetCode}</span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{asset.department?.name ?? '—'}</span>
                      <span className="mt-0.5 block text-[11px] text-slate-400">{asset.category?.name}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{asset.building ? `${asset.building} · ` : ''}{asset.room}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-slate-700">{asset.currentHolder?.fullName ?? 'Unassigned'}</span>
                    </TableCell>
                    <TableCell><AssetStatusBadge status={asset.status} /></TableCell>
                    <TableCell><span className="text-xs text-slate-500">{formatDate(asset.updatedAt)}</span></TableCell>
                    <TableCell>
                      <Link
                        to={`/assets/${asset.id}`}
                        aria-label={`Open ${asset.name}`}
                        className="inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-slate-100 px-4 py-3">
              <Pagination
                page={pagination?.page ?? 1}
                pageSize={pagination?.pageSize ?? 15}
                total={pagination?.total ?? 0}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
