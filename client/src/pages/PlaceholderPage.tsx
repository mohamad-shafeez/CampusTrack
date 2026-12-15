import { Construction, type LucideIcon } from 'lucide-react';
import { Badge, Card, PageHeader } from '@/components/ui';

export function PlaceholderPage({
  title,
  description,
  phase,
  tasks,
  icon: Icon = Construction
}: {
  title: string;
  description: string;
  phase: string;
  tasks?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Scaffolded workspace"
        title={title}
        description={description}
        actions={
          <>
            <Badge tone="warning">{phase}</Badge>
            {tasks ? <Badge tone="muted">{tasks}</Badge> : null}
          </>
        }
      />
      <Card className="overflow-hidden">
        <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="max-w-lg">
            <h2 className="text-lg font-semibold text-slate-900">This workspace is intentionally empty</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              The route, navigation, and design system are ready. Its real data, permissions, and actions
              are implemented in {phase}. No placeholder buttons perform fake operations.
            </p>
          </div>
          <Badge tone="info">Waiting for the approved phase sequence</Badge>
        </div>
      </Card>
    </div>
  );
}
