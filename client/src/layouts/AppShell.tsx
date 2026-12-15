import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Bell,
  Boxes,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  QrCode,
  ScanLine,
  ScrollText,
  Search,
  Settings,
  ShoppingCart,
  ShieldAlert,
  UserCircle,
  Users,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { UserRole } from '@campustrack/shared';
import { Badge } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api-client';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/ui';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  roles?: UserRole[];
}

const groups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Workspace',
    items: [
      { label: 'Overview', to: '/', icon: LayoutDashboard, end: true },
      { label: 'Assets', to: '/assets', icon: Boxes, roles: ['ADMIN', 'DEPARTMENT_HEAD'] },
      { label: 'My Assets', to: '/my-assets', icon: PackageCheck, roles: ['STAFF'] },
      { label: 'Allotments', to: '/allotments', icon: ClipboardList, roles: ['ADMIN', 'DEPARTMENT_HEAD'] },
      { label: 'Transfers', to: '/transfers', icon: ArrowLeftRight },
      { label: 'Reservations', to: '/reservations', icon: CalendarClock },
      { label: 'Procurement', to: '/procurement', icon: ShoppingCart },
      { label: 'Maintenance', to: '/maintenance', icon: Wrench, roles: ['ADMIN', 'DEPARTMENT_HEAD'] },
      { label: 'Warranty', to: '/warranty', icon: ShieldAlert }
    ]
  },
  {
    label: 'Operations',
    items: [
      { label: 'QR Centre', to: '/qr', icon: QrCode, roles: ['ADMIN', 'DEPARTMENT_HEAD'] },
      { label: 'QR Scanner', to: '/scan', icon: ScanLine },
      { label: 'Physical Verification', to: '/verification', icon: ClipboardCheck },
      { label: 'Reports', to: '/reports', icon: FileBarChart2, roles: ['ADMIN', 'DEPARTMENT_HEAD'] },
      { label: 'Activity Log', to: '/activity', icon: ScrollText, roles: ['ADMIN'] }
    ]
  },
  {
    label: 'Administration',
    items: [
      { label: 'Approvals', to: '/approvals', icon: ClipboardCheck, roles: ['ADMIN'] },
      { label: 'Departments', to: '/departments', icon: Building2, roles: ['ADMIN'] },
      { label: 'Users', to: '/users', icon: Users, roles: ['ADMIN'] },
      { label: 'Settings', to: '/settings', icon: Settings, roles: ['ADMIN'] }
    ]
  }
];

const roleLabels: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  DEPARTMENT_HEAD: 'Department Head',
  STAFF: 'Staff'
};

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => !item.roles || (user && item.roles.includes(user.role)))
        }))
        .filter((group) => group.items.length > 0),
    [user]
  );

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="flex h-full flex-col bg-navy-900">
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white">
          <Building2 className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-5 text-white">CampusTrack</p>
          <p className="text-[11px] text-slate-400">College Asset Management</p>
        </div>
      </div>

      <div className="app-scrollbar flex-1 overflow-y-auto px-3 py-4">
        {visibleGroups.map((group, groupIndex) => (
          <div key={group.label} className={groupIndex > 0 ? 'mt-5' : ''}>
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              {group.label}
            </p>
            <nav className="space-y-0.5" aria-label={`${group.label} navigation`}>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors',
                        isActive
                          ? 'bg-brand-500/15 text-white ring-1 ring-inset ring-brand-400/20'
                          : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">
              {initials(user?.fullName ?? 'CampusTrack')}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-100">{user?.fullName}</p>
              <p className="truncate text-[10px] text-slate-400">
                {user ? roleLabels[user.role] : 'Guest'}
                {user?.department ? ` · ${user.department.code}` : ''}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <NavLink
              to="/profile"
              onClick={onNavigate}
              className={cn(
                'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-white/10 text-[11px] font-medium text-slate-300 hover:bg-white/10',
                location.pathname === '/profile' && 'bg-white/10 text-white'
              )}
            >
              <UserCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Profile
            </NavLink>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-white/10 text-[11px] font-medium text-slate-300 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  const unread = useQuery({
    queryKey: ['notification-count'],
    queryFn: () => apiFetch<{ unreadCount: number }>('/notifications/unread-count'),
    refetchInterval: 30_000,
    retry: 0,
    enabled: Boolean(user)
  });

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const query = search.trim();
    if (query) {
      navigate(`/assets?search=${encodeURIComponent(query)}`);
    }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-navy-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative h-full w-72 max-w-[85vw] shadow-float">
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute right-3 top-5 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-surface/90 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <form onSubmit={onSearch} className="relative hidden max-w-md flex-1 md:block" role="search">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search assets by name, code, serial, or room"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                aria-label="Search assets"
              />
            </form>

            <div className="ml-auto flex items-center gap-1.5">
              <Badge tone="info" className="hidden sm:inline-flex">
                {user ? roleLabels[user.role] : 'Signed in'}
              </Badge>
              <NavLink
                to="/notifications"
                className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {(unread.data?.unreadCount ?? 0) > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[9px] font-semibold text-white">
                    {(unread.data?.unreadCount ?? 0) > 9 ? '9+' : unread.data?.unreadCount}
                  </span>
                ) : null}
              </NavLink>
              <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-slate-50"
                  aria-expanded={menuOpen}
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-900 text-[11px] font-semibold text-white">
                    {initials(user?.fullName ?? 'CampusTrack')}
                  </div>
                  <div className="hidden text-left sm:block">
                    <p className="max-w-36 truncate text-xs font-semibold text-slate-800">{user?.fullName}</p>
                    <p className="text-[10px] text-slate-500">{user ? roleLabels[user.role] : ''}</p>
                  </div>
                  <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </button>
                {menuOpen ? (
                  <div className="absolute right-0 top-12 w-56 rounded-2xl border border-slate-200 bg-surface p-2 shadow-float">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-semibold text-slate-900">{user?.fullName}</p>
                      <p className="truncate text-xs text-slate-500">{user?.email}</p>
                    </div>
                    <div className="my-1 h-px bg-slate-100" />
                    <NavLink
                      to="/profile"
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <UserCircle className="h-4 w-4" aria-hidden="true" />
                      Profile & security
                    </NavLink>
                    <NavLink
                      to="/notifications"
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Bell className="h-4 w-4" aria-hidden="true" />
                      Notifications
                    </NavLink>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
