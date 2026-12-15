import { useQuery } from '@tanstack/react-query';
import { formatDate } from '@campustrack/shared';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  MapPin,
  QrCode,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  Wrench
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  AssetStatusBadge,
  Badge,
  Button,
  Card,
  CardContent,
  LoadingState
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, apiUrl } from '@/services/api-client';
import type { PublicAsset } from '@/types';

export function PublicAssetPage() {
  const { token = '' } = useParams();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['public-asset', token],
    queryFn: () => apiFetch<{ asset: PublicAsset }>(`/public/assets/${token}`),
    enabled: Boolean(token),
    retry: 0
  });

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-slate-200/80 bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-white">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">CampusTrack</p>
              <p className="text-[10px] text-slate-500">Verified asset record</p>
            </div>
          </Link>
          <Link
            to={user ? '/' : '/login'}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            {user ? 'Open workspace' : 'Sign in'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {query.isLoading ? (
          <LoadingState label="Looking up this asset…" />
        ) : query.isError || !query.data ? (
          <Card className="mx-auto max-w-lg p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <SearchX className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-semibold text-slate-900">Asset link not recognized</h1>
            <p className="mt-2 text-sm text-slate-500">
              This QR label may be outdated or damaged. Contact the asset office with the printed asset code.
            </p>
            <Button variant="secondary" className="mt-4" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </Card>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="info"><ShieldCheck className="h-3.5 w-3.5" /> Public verification</Badge>
                  <AssetStatusBadge status={query.data.asset.status} />
                </div>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{query.data.asset.name}</h1>
                <p className="mt-1 font-mono text-sm text-slate-500">{query.data.asset.assetCode}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <QrCode className="h-4 w-4" aria-hidden="true" />
                Scanned from a CampusTrack label
              </span>
            </div>

            {query.data.asset.retired ? (
              <div className="rounded-2xl border border-warning-100 bg-warning-50 p-4 text-sm text-warning-700">
                This asset is marked as disposed. It is no longer part of active college inventory.
              </div>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
              <div className="space-y-6">
                <Card>
                  <CardContent className="grid gap-5 sm:grid-cols-2">
                    <div className="flex gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Building2 className="h-4 w-4" /></div>
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Department</p>
                        <p className="mt-0.5 text-sm font-medium text-slate-800">{query.data.asset.department}</p>
                        <p className="text-xs text-slate-500">{query.data.asset.departmentCode}</p>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><MapPin className="h-4 w-4" /></div>
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Location</p>
                        <p className="mt-0.5 text-sm font-medium text-slate-800">
                          {[query.data.asset.building, query.data.asset.room].filter(Boolean).join(' · ') || query.data.asset.room}
                        </p>
                        {query.data.asset.locationNotes ? <p className="text-xs text-slate-500">{query.data.asset.locationNotes}</p> : null}
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Wrench className="h-4 w-4" /></div>
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Category</p>
                        <p className="mt-0.5 text-sm font-medium text-slate-800">{query.data.asset.category}</p>
                        <p className="text-xs text-slate-500">
                          {[query.data.asset.manufacturer, query.data.asset.model].filter(Boolean).join(' ') || 'Model not recorded'}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><CalendarClock className="h-4 w-4" /></div>
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Warranty</p>
                        <p className="mt-0.5 text-sm font-medium text-slate-800">
                          {query.data.asset.warrantyEnd ? formatDate(query.data.asset.warrantyEnd) : 'Not recorded'}
                        </p>
                        <p className="text-xs text-slate-500">Next service: {query.data.asset.nextServiceAt ? formatDate(query.data.asset.nextServiceAt) : 'Not scheduled'}</p>
                      </div>
                    </div>
                  </CardContent>
                  {query.data.asset.description ? (
                    <div className="border-t border-slate-100 px-6 py-4">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Description</p>
                      <p className="mt-1 text-sm leading-6 text-slate-600">{query.data.asset.description}</p>
                    </div>
                  ) : null}
                </Card>

                <Card>
                  <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex gap-3">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                      <p className="text-xs leading-5 text-slate-500">
                        This page intentionally omits purchase value, holder identity, and internal notes. Report damaged or missing labels to the asset office.
                      </p>
                    </div>
                    {user ? (
                      <Link
                        to="/assets"
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Search workspace
                      </Link>
                    ) : null}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardContent className="text-center">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">QR identity</p>
                  <div className="mx-auto mt-3 max-w-[240px] rounded-2xl border border-slate-200 p-4">
                    <img src={apiUrl(`/public/assets/${token}/qr`)} alt={`QR code for ${query.data.asset.assetCode}`} className="w-full" />
                  </div>
                  <p className="mt-3 font-mono text-sm font-semibold text-slate-800">{query.data.asset.assetCode}</p>
                  <p className="mt-1 text-xs text-slate-500">{query.data.asset.isBookable ? 'Available for reservation by staff.' : 'Not currently bookable.'}</p>
                  <Badge tone="success" className="mt-3"><ShieldCheck className="h-3.5 w-3.5" /> Verified record</Badge>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-center text-[11px] text-slate-400 sm:px-6">
        CampusTrack · College Asset Management · Public verification does not expose sensitive asset data.
      </footer>
    </div>
  );
}
