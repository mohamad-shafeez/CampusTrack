import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@campustrack/shared';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Select,
  StatCard
} from '@/components/ui';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Notification } from '@/types';
import { humanize } from '@/lib/ui';

interface NotificationResult {
  notifications: Notification[];
  unreadCount: number;
}

const typeTone: Record<string, 'info' | 'success' | 'warning' | 'danger' | 'neutral'> = {
  ASSET_ASSIGNED: 'info',
  TRANSFER: 'warning',
  RESERVATION: 'info',
  PROCUREMENT: 'warning',
  WARRANTY: 'warning',
  VERIFICATION: 'success',
  APPROVAL: 'success',
  INVITATION: 'info',
  ACCOUNT: 'info',
  SYSTEM: 'neutral'
};

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [workingId, setWorkingId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const notifications = useQuery({
    queryKey: ['notifications', filter],
    queryFn: () =>
      apiFetch<NotificationResult>(`/notifications${filter === 'unread' ? '?unread=true' : ''}`)
  });

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['notification-count'] })
    ]);
  }

  async function markRead(notification: Notification, navigateAfter = false) {
    setWorkingId(notification.id);
    try {
      if (!notification.readAt) {
        await apiFetch(`/notifications/${notification.id}/read`, { method: 'POST' });
        await refresh();
      }
      if (navigateAfter && notification.linkUrl) {
        navigate(notification.linkUrl);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The notification could not be updated.');
    } finally {
      setWorkingId('');
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      toast.success('All notifications marked as read');
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Notifications could not be updated.');
    } finally {
      setMarkingAll(false);
    }
  }

  const items = notifications.data?.notifications ?? [];
  const unread = notifications.data?.unreadCount ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your inbox"
        title="Notifications"
        description="Assignments, approvals, warranty reminders, reservations, and verification alerts addressed to you."
        actions={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void markAllRead()}
            loading={markingAll}
            disabled={unread === 0}
            leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
          >
            Mark all read
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Unread" value={unread} hint="Requires attention" icon={<Bell className="h-5 w-5" />} tone={unread > 0 ? 'warning' : 'success'} />
        <StatCard label="Visible notifications" value={items.length} hint="Most recent 100" icon={<Bell className="h-5 w-5" />} tone="neutral" />
        <StatCard label="Read" value={Math.max(0, items.length - items.filter((item) => !item.readAt).length)} hint="No further action" icon={<CheckCheck className="h-5 w-5" />} tone="success" />
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
          <div className="w-full max-w-xs">
            <Select label="Show" value={filter} onChange={(event) => setFilter(event.target.value as 'all' | 'unread')}>
              <option value="all">All notifications</option>
              <option value="unread">Unread only</option>
            </Select>
          </div>
          <p className="pb-2 text-xs text-slate-500">Links open the related record and mark the notification read.</p>
        </div>

        {notifications.isLoading ? <div className="p-4"><LoadingState label="Loading notifications…" /></div> : notifications.isError ? (
          <div className="p-4"><ErrorState description="Notifications could not be loaded." onRetry={() => void notifications.refetch()} /></div>
        ) : items.length === 0 ? (
          <EmptyState
            title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description="Workflow updates will appear here as your assets move and approvals are decided."
            icon={<Bell className="h-5 w-5" />}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((notification) => (
              <li key={notification.id} className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-start ${notification.readAt ? 'bg-surface' : 'bg-brand-50/30'}`}>
                <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${notification.readAt ? 'bg-slate-100 text-slate-500' : 'bg-brand-100 text-brand-700'}`}>
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm ${notification.readAt ? 'font-medium text-slate-800' : 'font-semibold text-slate-950'}`}>{notification.title}</p>
                    <Badge tone={typeTone[notification.type] ?? 'neutral'}>{humanize(notification.type)}</Badge>
                    {!notification.readAt ? <Badge tone="info">New</Badge> : null}
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{notification.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(notification.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  {!notification.readAt ? (
                    <Button variant="ghost" size="sm" loading={workingId === notification.id} onClick={() => void markRead(notification)}>
                      Mark read
                    </Button>
                  ) : null}
                  {notification.linkUrl ? (
                    <Button variant="secondary" size="sm" onClick={() => void markRead(notification, true)} leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
                      Open
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
