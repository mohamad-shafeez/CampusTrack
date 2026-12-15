import { Home, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-lg p-8 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Page not found</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">
          The page you requested does not exist or is not available for your role.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Return to foundation overview
        </Link>
      </Card>
    </div>
  );
}
