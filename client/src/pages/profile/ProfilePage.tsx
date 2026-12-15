import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startRegistration } from '@simplewebauthn/browser';
import { formatDate, formatDateTime } from '@campustrack/shared';
import {
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  LifeBuoy,
  MonitorSmartphone,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  Input,
  LoadingState,
  PageHeader
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Passkey, SessionInfo, UserSummary } from '@/types';
import { downloadText, humanize, initials } from '@/lib/ui';

type Tab = 'profile' | 'password' | 'passkeys' | 'sessions' | 'recovery';

type RegistrationOptions = Parameters<typeof startRegistration>[0]['optionsJSON'];

const tabs: Array<{ id: Tab; label: string; icon: typeof UserRound; description: string }> = [
  { id: 'profile', label: 'Profile', icon: UserRound, description: 'Contact details and account identity' },
  { id: 'password', label: 'Password', icon: KeyRound, description: 'Change your sign-in password' },
  { id: 'passkeys', label: 'Passkeys', icon: Fingerprint, description: 'Passwordless devices' },
  { id: 'sessions', label: 'Sessions', icon: MonitorSmartphone, description: 'Active browser sessions' },
  { id: 'recovery', label: 'Recovery', icon: LifeBuoy, description: 'Contacts and backup codes' }
];

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('profile');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState({ fullName: user?.fullName ?? '', phone: user?.phone ?? '' });
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [passkeyPassword, setPasskeyPassword] = useState('');
  const [passkeyTarget, setPasskeyTarget] = useState<Passkey | null>(null);
  const [recoveryRequest, setRecoveryRequest] = useState({ password: '', recoveryEmail: user?.recoveryEmail ?? '', recoveryPhone: user?.recoveryPhone ?? '' });
  const [recoveryChallenge, setRecoveryChallenge] = useState<{ id: string; devCode?: string } | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoveryDialog, setRecoveryDialog] = useState(false);
  const [working, setWorking] = useState(false);

  const passkeys = useQuery({
    queryKey: ['passkeys'],
    queryFn: () => apiFetch<{ passkeys: Passkey[]; hasPassword: boolean }>('/auth/passkeys')
  });
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: () => apiFetch<{ sessions: SessionInfo[]; currentSessionId?: string }>('/auth/sessions')
  });

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await apiFetch<{ user: UserSummary }>('/users/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profile.fullName, phone: profile.phone })
      });
      setUser(result.user);
      toast.success('Profile updated');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Your profile could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (passwordForm.next !== passwordForm.confirm) {
      setError('The new passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch('/users/me/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: passwordForm.current, newPassword: passwordForm.next })
      });
      setPasswordForm({ current: '', next: '', confirm: '' });
      toast.success('Password changed. Other sessions were signed out.');
      await queryClient.invalidateQueries({ queryKey: ['sessions'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Your password could not be changed.');
    } finally {
      setSaving(false);
    }
  }

  async function enrollPasskey(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const optionsResult = await apiFetch<{ options: RegistrationOptions }>('/auth/passkeys/options', {
        method: 'POST',
        body: JSON.stringify({ password: passkeyPassword })
      });
      const response = await startRegistration({ optionsJSON: optionsResult.options });
      await apiFetch('/auth/passkeys/verify', {
        method: 'POST',
        body: JSON.stringify({ response })
      });
      toast.success('Passkey enrolled');
      setPasskeyPassword('');
      await queryClient.invalidateQueries({ queryKey: ['passkeys'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error && /not allowed|cancel|abort/i.test(err.message)
            ? 'Passkey setup was cancelled or timed out.'
            : 'The passkey could not be enrolled.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function removePasskey() {
    if (!passkeyTarget) return;
    setWorking(true);
    try {
      await apiFetch(`/auth/passkeys/${passkeyTarget.id}`, { method: 'DELETE' });
      toast.success('Passkey removed');
      setPasskeyTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['passkeys'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The passkey could not be removed.');
    } finally {
      setWorking(false);
    }
  }

  async function revokeSession(session: SessionInfo) {
    setWorking(true);
    try {
      await apiFetch(`/auth/sessions/${session.id}`, { method: 'DELETE' });
      toast.success('Session signed out');
      await queryClient.invalidateQueries({ queryKey: ['sessions'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'The session could not be revoked.');
    } finally {
      setWorking(false);
    }
  }

  async function requestRecoveryCode(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await apiFetch<{ challengeId: string; devCode?: string }>('/users/me/recovery/request', {
        method: 'POST',
        body: JSON.stringify({
          password: recoveryRequest.password,
          ...(recoveryRequest.recoveryEmail ? { recoveryEmail: recoveryRequest.recoveryEmail } : {}),
          ...(recoveryRequest.recoveryPhone ? { recoveryPhone: recoveryRequest.recoveryPhone } : {})
        })
      });
      setRecoveryChallenge({ id: result.challengeId, devCode: result.devCode });
      setRecoveryCode(result.devCode ?? '');
      toast.success(result.devCode ? 'Verification code generated for local development' : 'Verification code sent');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Recovery verification could not be started.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmRecovery(event: FormEvent) {
    event.preventDefault();
    if (!recoveryChallenge) return;
    setSaving(true);
    setError('');
    try {
      const result = await apiFetch<{ user: UserSummary }>('/users/me/recovery/confirm', {
        method: 'POST',
        body: JSON.stringify({
          challengeId: recoveryChallenge.id,
          code: recoveryCode,
          ...(recoveryRequest.recoveryEmail ? { recoveryEmail: recoveryRequest.recoveryEmail } : {}),
          ...(recoveryRequest.recoveryPhone ? { recoveryPhone: recoveryRequest.recoveryPhone } : {})
        })
      });
      setUser(result.user);
      setRecoveryChallenge(null);
      setRecoveryCode('');
      setRecoveryRequest((value) => ({ ...value, password: '' }));
      toast.success('Recovery contact verified');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The verification code could not be confirmed.');
    } finally {
      setSaving(false);
    }
  }

  async function regenerateCodes() {
    setWorking(true);
    try {
      const result = await apiFetch<{ codes: string[] }>('/auth/recovery-codes/regenerate', { method: 'POST' });
      setRecoveryCodes(result.codes);
      setRecoveryDialog(true);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Recovery codes could not be generated.');
    } finally {
      setWorking(false);
    }
  }

  async function copyCodes() {
    await navigator.clipboard.writeText(recoveryCodes.join('\n'));
    toast.success('Recovery codes copied');
  }

  if (!user) {
    return <LoadingState label="Loading profile…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account and security"
        title="Profile & security"
        description="Keep contact details current, rotate your password, enroll passkeys, and review active sessions."
      />

      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        <aside className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-900 text-sm font-semibold text-white">
                {initials(user.fullName)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="info">{humanize(user.role)}</Badge>
              {user.department ? <Badge tone="muted">{user.department.code}</Badge> : null}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">Employee ID · {user.employeeId ?? 'Not assigned'}</p>
          </Card>
          <nav className="rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-card">
            {tabs.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setTab(item.id); setError(''); }}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left ${tab === item.id ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="block text-xs font-medium">{item.label}</span>
                    <span className={`mt-0.5 block text-[10px] ${tab === item.id ? 'text-white/60' : 'text-slate-400'}`}>{item.description}</span>
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="space-y-6">
          {error ? (
            <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-4 py-3 text-sm text-danger-700">{error}</p>
          ) : null}

          {tab === 'profile' ? (
            <Card>
              <CardHeader>
                <CardTitle>Profile details</CardTitle>
                <CardDescription>Your email address and role are managed by an administrator.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={saveProfile}>
                  <Input label="Full name" value={profile.fullName} onChange={(event) => setProfile((value) => ({ ...value, fullName: event.target.value }))} required />
                  <Input label="Email" value={user.email} disabled hint="Contact an administrator to change your email." />
                  <Input label="Phone" value={profile.phone} onChange={(event) => setProfile((value) => ({ ...value, phone: event.target.value }))} placeholder="+91 98765 43210" required />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input label="Employee ID" value={user.employeeId ?? 'Not assigned'} disabled />
                    <Input label="Department" value={user.department?.name ?? 'College-wide'} disabled />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>Save profile</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {tab === 'password' ? (
            <Card>
              <CardHeader>
                <CardTitle>Change password</CardTitle>
                <CardDescription>Changing your password signs out every other active session.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={changePassword}>
                  <Input label="Current password" type="password" value={passwordForm.current} onChange={(event) => setPasswordForm((value) => ({ ...value, current: event.target.value }))} autoComplete="current-password" required />
                  <Input label="New password" type="password" value={passwordForm.next} onChange={(event) => setPasswordForm((value) => ({ ...value, next: event.target.value }))} hint="At least 10 characters with upper, lower, number, and symbol." autoComplete="new-password" required />
                  <Input label="Confirm new password" type="password" value={passwordForm.confirm} onChange={(event) => setPasswordForm((value) => ({ ...value, confirm: event.target.value }))} autoComplete="new-password" required />
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>Update password</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {tab === 'passkeys' ? (
            <div className="space-y-6">
              <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle>Enrolled passkeys</CardTitle>
                    <CardDescription>Use biometrics or a device PIN to sign in without a password.</CardDescription>
                  </div>
                  <Fingerprint className="h-5 w-5 text-slate-400" aria-hidden="true" />
                </CardHeader>
                <CardContent>
                  {passkeys.isLoading ? <LoadingState label="Loading passkeys…" /> : (passkeys.data?.passkeys.length ?? 0) === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">No passkeys enrolled yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {(passkeys.data?.passkeys ?? []).map((passkey) => (
                        <li key={passkey.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Fingerprint className="h-4 w-4" /></div>
                            <div>
                              <p className="text-sm font-medium text-slate-800">{passkey.deviceType ?? 'Passkey'} {passkey.backedUp ? '· synced' : ''}</p>
                              <p className="text-[11px] text-slate-400">Added {formatDate(passkey.createdAt)}{passkey.lastUsedAt ? ` · last used ${formatDate(passkey.lastUsedAt)}` : ''}</p>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setPasskeyTarget(passkey)} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>Remove</Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Enroll a new passkey</CardTitle>
                  <CardDescription>Confirm your password, then follow your device's biometric prompt.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="space-y-4" onSubmit={enrollPasskey}>
                    <Input label="Current password" type="password" value={passkeyPassword} onChange={(event) => setPasskeyPassword(event.target.value)} autoComplete="current-password" required />
                    <div className="flex justify-end">
                      <Button type="submit" loading={saving} leftIcon={<Plus className="h-4 w-4" />}>Enroll passkey</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {tab === 'sessions' ? (
            <Card>
              <CardHeader>
                <CardTitle>Active sessions</CardTitle>
                <CardDescription>Revoke any session you do not recognize. This device cannot revoke itself here.</CardDescription>
              </CardHeader>
              <CardContent>
                {sessions.isLoading ? <LoadingState label="Loading sessions…" /> : (
                  <ul className="space-y-2">
                    {(sessions.data?.sessions ?? []).map((session) => {
                      const current = sessions.data?.currentSessionId === session.id;
                      return (
                        <li key={session.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-slate-800">{session.userAgent ? session.userAgent.slice(0, 70) : 'Unknown browser'}</p>
                              {current ? <Badge tone="success">This device</Badge> : null}
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {session.ipAddress ?? 'IP unavailable'} · started {formatDateTime(session.createdAt)} · seen {formatDateTime(session.lastSeenAt)}
                            </p>
                          </div>
                          {!current ? (
                            <Button variant="ghost" size="sm" loading={working} onClick={() => void revokeSession(session)}>Sign out</Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}

          {tab === 'recovery' ? (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Recovery contact</CardTitle>
                  <CardDescription>
                    Current: {user.recoveryEmail ?? 'No recovery email'} · {user.recoveryPhone ?? 'No recovery phone'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!recoveryChallenge ? (
                    <form className="space-y-4" onSubmit={requestRecoveryCode}>
                      <Input label="Current password" type="password" value={recoveryRequest.password} onChange={(event) => setRecoveryRequest((value) => ({ ...value, password: event.target.value }))} autoComplete="current-password" required />
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Input label="Recovery email" type="email" value={recoveryRequest.recoveryEmail} onChange={(event) => setRecoveryRequest((value) => ({ ...value, recoveryEmail: event.target.value }))} />
                        <Input label="Recovery phone" value={recoveryRequest.recoveryPhone} onChange={(event) => setRecoveryRequest((value) => ({ ...value, recoveryPhone: event.target.value }))} />
                      </div>
                      <p className="text-xs text-slate-500">Provide at least one contact. A six-digit code verifies ownership.</p>
                      <div className="flex justify-end">
                        <Button type="submit" loading={saving}>Send verification code</Button>
                      </div>
                    </form>
                  ) : (
                    <form className="space-y-4" onSubmit={confirmRecovery}>
                      {recoveryChallenge.devCode ? (
                        <div className="rounded-xl border border-warning-100 bg-warning-50 p-3 text-xs text-warning-700">
                          Local development code: <span className="font-mono text-sm font-semibold">{recoveryChallenge.devCode}</span>
                        </div>
                      ) : null}
                      <Input label="Verification code" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} maxLength={6} placeholder="000000" required />
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setRecoveryChallenge(null)}>Cancel</Button>
                        <Button type="submit" loading={saving}>Verify contact</Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Recovery codes</CardTitle>
                  <CardDescription>Single-use backup codes for account recovery. Generating new codes invalidates the old set.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-warning-50 text-warning-700"><ShieldCheck className="h-4 w-4" /></div>
                    <p className="text-xs text-slate-500">Store codes somewhere safe, not in the same place as your password.</p>
                  </div>
                  <Button variant="secondary" loading={working} onClick={() => void regenerateCodes()}>Generate new codes</Button>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      </div>

      <Dialog
        open={Boolean(passkeyTarget)}
        onClose={() => setPasskeyTarget(null)}
        title="Remove passkey"
        description="You will no longer be able to use this device to sign in with a passkey."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPasskeyTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={working} onClick={() => void removePasskey()}>Remove passkey</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{passkeyTarget?.deviceType ?? 'This passkey'}</p>
      </Dialog>

      <Dialog
        open={recoveryDialog}
        onClose={() => setRecoveryDialog(false)}
        title="Save your recovery codes"
        description="These codes are shown once. Each can be used one time if you lose access."
        footer={
          <>
            <Button variant="secondary" onClick={() => void copyCodes()} leftIcon={<Copy className="h-4 w-4" />}>Copy codes</Button>
            <Button onClick={() => setRecoveryDialog(false)}>Done</Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2">
          {recoveryCodes.map((value) => (
            <span key={value} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center font-mono text-sm font-semibold text-slate-800">{value}</span>
          ))}
        </div>
        <Button
          variant="ghost"
          className="mt-3 w-full"
          onClick={() => downloadText('campustrack-recovery-codes.txt', `CampusTrack recovery codes for ${user.email}\n\n${recoveryCodes.join('\n')}\n\nEach code can be used once.`, 'text/plain')}
          leftIcon={<Download className="h-4 w-4" />}
        >
          Download as text
        </Button>
      </Dialog>
    </div>
  );
}
