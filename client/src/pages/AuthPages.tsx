import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { startAuthentication } from '@simplewebauthn/browser';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Copy,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  UserPlus
} from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  Input,
  Select
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Department, UserSummary } from '@/types';

function AuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-canvas">
      <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
        <aside className="relative hidden overflow-hidden bg-navy-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-500/20 blur-3xl" />
          <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-400/10 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-lg shadow-brand-900/40">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-lg font-semibold tracking-tight">CampusTrack</p>
                <p className="text-xs text-slate-400">College Asset Management</p>
              </div>
            </div>
            <div className="mt-16 max-w-md">
              <Badge tone="info" className="border-white/10 bg-white/10 text-brand-100 ring-white/10">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                One verified record for every asset
              </Badge>
              <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight">
                Know what you own. Know where it is. Know who has it.
              </h1>
              <p className="mt-4 text-base leading-7 text-slate-300">
                Register assets, allot equipment, move it between departments, verify physical stock, and
                keep an append-only history from the first QR scan to disposal.
              </p>
            </div>
          </div>
          <div className="relative space-y-4">
            {[
              ['Role-aware access', 'Admin, Department Head, and Staff workspaces with server-enforced isolation.'],
              ['Live accountability', 'Every assignment, transfer, return, and disposal is written to the asset timeline.'],
              ['Audit-ready reporting', 'Department scoped reports, CSV exports, physical verification, and warranty alerts.']
            ].map(([title, copy]) => (
              <div key={title} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{copy}</p>
                </div>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-slate-950">CampusTrack</p>
                <p className="text-xs text-slate-500">College Asset Management</p>
              </div>
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">{eyebrow}</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center text-sm text-slate-500">{footer}</div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}

function useSetupStatus() {
  return useQuery({
    queryKey: ['setup-status'],
    queryFn: () => apiFetch<{ requiresSetup: boolean }>('/setup/status'),
    retry: 0,
    staleTime: 60_000
  });
}

export function LoginPage() {
  const { user, login, setUser } = useAuth();
  const navigate = useNavigate();
  const setup = useSetupStatus();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [error, setError] = useState('');
  const [otpOpen, setOtpOpen] = useState(false);
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpDevCode, setOtpDevCode] = useState<string | undefined>();
  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(identifier, password);
      toast.success('Welcome back to CampusTrack');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onPasskey() {
    if (!identifier.trim()) {
      setError('Enter your email or employee ID first.');
      return;
    }
    setError('');
    setPasskeyLoading(true);
    try {
      const options = await apiFetch<{ options: never; userId: string }>('/auth/passkeys/signin/options', {
        method: 'POST',
        body: JSON.stringify({ identifier })
      });
      const response = await startAuthentication({ optionsJSON: options.options });
      const result = await apiFetch<{ user: UserSummary; csrfToken: string }>('/auth/passkeys/signin/verify', {
        method: 'POST',
        body: JSON.stringify({ userId: options.userId, response })
      });
      setUser(result.user);
      toast.success('Signed in with your passkey');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Passkey sign-in was not completed.');
    } finally {
      setPasskeyLoading(false);
    }
  }

  async function requestOtp() {
    if (!identifier.trim()) {
      setError('Enter your email, phone, or employee ID first.');
      return;
    }
    setOtpLoading(true);
    setOtpError('');
    setOtpDevCode(undefined);
    setOtpChallengeId('');
    setOtpCode('');
    try {
      const result = await apiFetch<{ requested: boolean; challengeId?: string; devCode?: string }>(
        '/auth/otp/request',
        {
          method: 'POST',
          body: JSON.stringify({ destination: identifier, purpose: 'LOGIN' })
        },
      );
      setOtpChallengeId(result.challengeId ?? '');
      setOtpDevCode(result.devCode);
      setOtpOpen(true);
    } catch (err) {
      setOtpError(err instanceof ApiClientError ? err.message : 'A sign-in code could not be sent.');
      setOtpOpen(true);
    } finally {
      setOtpLoading(false);
    }
  }

  async function verifyOtp(event: FormEvent) {
    event.preventDefault();
    setOtpLoading(true);
    setOtpError('');
    try {
      const result = await apiFetch<{ user: UserSummary; csrfToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeId: otpChallengeId, code: otpCode })
      });
      setUser(result.user);
      setOtpOpen(false);
      toast.success('Signed in with a one-time code');
      navigate('/');
    } catch (err) {
      setOtpError(err instanceof ApiClientError ? err.message : 'The code could not be verified.');
    } finally {
      setOtpLoading(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Secure sign in"
      title="Welcome back"
      description="Use your CampusTrack account to continue to the right workspace."
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-medium text-brand-700 hover:text-brand-800">
            Request an account
          </Link>
        </>
      }
    >
      {setup.data?.requiresSetup ? (
        <div className="mb-5 rounded-2xl border border-warning-100 bg-warning-50 p-4 text-sm text-warning-700">
          <p className="font-semibold">First-time setup is required</p>
          <p className="mt-1 text-xs leading-5">Create the initial administrator account before anyone signs in.</p>
          <Button size="sm" className="mt-3" onClick={() => navigate('/setup')}>
            Start setup
          </Button>
        </div>
      ) : null}

      <Card>
        <CardContent className="space-y-4">
          <form className="space-y-4" onSubmit={onSubmit}>
            <Input
              label="Email or employee ID"
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="you@college.edu or CSE-STAFF-001"
              required
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              required
            />
            {error ? (
              <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-xs text-danger-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" loading={submitting} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Sign in
            </Button>
          </form>
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] uppercase tracking-wide text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <Button
            variant="secondary"
            className="w-full"
            loading={passkeyLoading}
            onClick={() => void onPasskey()}
            leftIcon={<Fingerprint className="h-4 w-4" />}
          >
            Sign in with a passkey
          </Button>
          <Button
            variant="ghost"
            className="w-full"
            loading={otpLoading}
            onClick={() => void requestOtp()}
            leftIcon={<KeyRound className="h-4 w-4" />}
          >
            Send a one-time sign-in code
          </Button>
          <div className="flex items-center justify-between text-xs">
            <Link to="/forgot-password" className="font-medium text-brand-700 hover:text-brand-800">
              Forgot password?
            </Link>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Protected workspace
            </span>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={otpOpen}
        onClose={() => setOtpOpen(false)}
        title="One-time sign-in code"
        description="Use the code sent to the registered email or phone on this account."
        footer={
          otpChallengeId ? (
            <>
              <Button variant="secondary" onClick={() => setOtpOpen(false)}>Cancel</Button>
              <Button form="otp-signin-form" type="submit" loading={otpLoading}>Sign in</Button>
            </>
          ) : (
            <Button onClick={() => setOtpOpen(false)}>Close</Button>
          )
        }
      >
        {otpChallengeId ? (
          <form id="otp-signin-form" className="space-y-4" onSubmit={verifyOtp}>
            {otpDevCode ? (
              <div className="rounded-xl border border-warning-100 bg-warning-50 px-3 py-2 text-xs text-warning-700">
                Development fallback code: <span className="font-mono font-semibold">{otpDevCode}</span>
              </div>
            ) : null}
            <Input
              label="Six-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otpCode}
              onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
            {otpError ? <p className="text-xs text-danger-700">{otpError}</p> : null}
            <Button type="button" variant="ghost" className="w-full" onClick={() => void requestOtp()}>
              Send a new code
            </Button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-sm leading-6 text-slate-600">
              {otpError || 'If the account exists and is active, a one-time code has been sent to its registered contact.'}
            </p>
            <Button variant="secondary" className="w-full" onClick={() => void requestOtp()} loading={otpLoading}>
              Try again
            </Button>
          </div>
        )}
      </Dialog>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const departments = useQuery({
    queryKey: ['public-departments'],
    queryFn: () => apiFetch<{ departments: Department[] }>('/public/departments')
  });
  const [form, setForm] = useState({
    fullName: '',
    employeeId: '',
    requestedRole: 'STAFF',
    departmentId: '',
    email: '',
    phone: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/registrations', { method: 'POST', body: JSON.stringify(form) });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Registration could not be submitted.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Account request"
      title={success ? 'Request submitted' : 'Request your account'}
      description={
        success
          ? 'An administrator will review your details and send an activation invitation.'
          : 'Only an administrator can approve new Faculty, Staff, or Department Head accounts.'
      }
      footer={
        success ? (
          <Link to="/login" className="font-medium text-brand-700 hover:text-brand-800">
            Return to sign in
          </Link>
        ) : (
          <>
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-brand-700 hover:text-brand-800">
              Sign in
            </Link>
          </>
        )
      }
    >
      {success ? (
        <Card>
          <CardContent className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success-50 text-success-600">
              <BadgeCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm leading-6 text-slate-600">
              Keep your invitation email and employee ID handy. Your account will remain pending until an
              administrator approves it.
            </p>
            <Button onClick={() => navigate('/login')} className="w-full">
              Continue to sign in
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <form className="space-y-4" onSubmit={onSubmit}>
              <Input
                label="Full name"
                value={form.fullName}
                onChange={(event) => setForm((value) => ({ ...value, fullName: event.target.value }))}
                required
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Employee ID"
                  value={form.employeeId}
                  onChange={(event) => setForm((value) => ({ ...value, employeeId: event.target.value }))}
                  required
                />
                <Select
                  label="Requested role"
                  value={form.requestedRole}
                  onChange={(event) => setForm((value) => ({ ...value, requestedRole: event.target.value }))}
                >
                  <option value="STAFF">Staff</option>
                  <option value="DEPARTMENT_HEAD">Department Head</option>
                </Select>
              </div>
              <Select
                label="Department"
                value={form.departmentId}
                onChange={(event) => setForm((value) => ({ ...value, departmentId: event.target.value }))}
                required
              >
                <option value="">Choose a department</option>
                {(departments.data?.departments ?? []).map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name} ({department.code})
                  </option>
                ))}
              </Select>
              <Input
                label="Email"
                type="email"
                value={form.email}
                onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))}
                required
              />
              <Input
                label="Phone"
                value={form.phone}
                onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))}
                placeholder="+919800000000"
                hint="Include country code when outside India."
                required
              />
              {error ? (
                <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-xs text-danger-700">
                  {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" loading={submitting} leftIcon={<UserPlus className="h-4 w-4" />}>
                Submit request
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </AuthLayout>
  );
}

export function SetupPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const status = useSetupStatus();
  const [form, setForm] = useState({
    setupCode: '',
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    recoveryEmail: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  const passwordChecks = useMemo(
    () => ({
      length: form.password.length >= 10,
      upper: /[A-Z]/.test(form.password),
      lower: /[a-z]/.test(form.password),
      number: /\d/.test(form.password),
      symbol: /[^A-Za-z0-9]/.test(form.password)
    }),
    [form.password]
  );

  if (user && recoveryCodes.length === 0) {
    return <Navigate to="/" replace />;
  }

  if (status.data && !status.data.requiresSetup && recoveryCodes.length === 0) {
    return (
      <AuthLayout
        eyebrow="Setup complete"
        title="This college already has an administrator"
        description="Sign in with your account. Additional administrators can be invited from Settings after sign-in."
        footer={<Link to="/login" className="font-medium text-brand-700">Go to sign in</Link>}
      >
        <Card>
          <CardContent className="text-center text-sm text-slate-600">
            Initial administrator setup is closed for security.
          </CardContent>
        </Card>
      </AuthLayout>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (
      !passwordChecks.length ||
      !passwordChecks.upper ||
      !passwordChecks.lower ||
      !passwordChecks.number ||
      !passwordChecks.symbol
    ) {
      setError('Use at least 10 characters with uppercase, lowercase, a number, and a symbol.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiFetch<{ user: UserSummary; recoveryCodes: string[]; csrfToken: string }>('/setup/admin', {
        method: 'POST',
        body: JSON.stringify({
          setupCode: form.setupCode,
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          password: form.password,
          ...(form.recoveryEmail ? { recoveryEmail: form.recoveryEmail } : {})
        })
      });
      setUser(result.user);
      setRecoveryCodes(result.recoveryCodes);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Setup could not be completed.');
    } finally {
      setSubmitting(false);
    }
  }

  function finishSetup() {
    setRecoveryCodes([]);
    navigate('/');
  }

  async function copyCodes() {
    await navigator.clipboard.writeText(recoveryCodes.join('\n'));
    toast.success('Recovery codes copied');
  }

  return (
    <AuthLayout
      eyebrow="First-time setup"
      title="Create the first administrator"
      description="This one-time step closes as soon as an active administrator exists. The setup code is printed by the server owner."
      footer={<Link to="/login" className="font-medium text-brand-700">Back to sign in</Link>}
    >
      <Card>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <Input
              label="Setup code"
              value={form.setupCode}
              onChange={(event) => setForm((value) => ({ ...value, setupCode: event.target.value }))}
              hint="Provided once by the server operator."
              required
            />
            <Input
              label="Full name"
              value={form.fullName}
              onChange={(event) => setForm((value) => ({ ...value, fullName: event.target.value }))}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Email"
                type="email"
                value={form.email}
                onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))}
                required
              />
              <Input
                label="Phone"
                value={form.phone}
                onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))}
                placeholder="+919800000001"
                required
              />
            </div>
            <Input
              label="Recovery email (optional)"
              type="email"
              value={form.recoveryEmail}
              onChange={(event) => setForm((value) => ({ ...value, recoveryEmail: event.target.value }))}
            />
            <Input
              label="Password"
              type="password"
              value={form.password}
              onChange={(event) => setForm((value) => ({ ...value, password: event.target.value }))}
              required
            />
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
              {[
                ['At least 10 characters', passwordChecks.length],
                ['Uppercase letter', passwordChecks.upper],
                ['Lowercase letter', passwordChecks.lower],
                ['Number', passwordChecks.number],
                ['Symbol', passwordChecks.symbol]
              ].map(([label, valid]) => (
                <span key={String(label)} className={valid ? 'text-success-700' : ''}>
                  {valid ? '✓' : '•'} {label}
                </span>
              ))}
            </div>
            <Input
              label="Confirm password"
              type="password"
              value={form.confirmPassword}
              onChange={(event) => setForm((value) => ({ ...value, confirmPassword: event.target.value }))}
              required
            />
            {error ? (
              <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-xs text-danger-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" loading={submitting} leftIcon={<LockKeyhole className="h-4 w-4" />}>
              Create administrator
            </Button>
          </form>
        </CardContent>
      </Card>

      <Dialog
        open={recoveryCodes.length > 0}
        onClose={() => undefined}
        title="Save your recovery codes"
        description="These codes are shown once. Store them offline before continuing."
        footer={<Button onClick={finishSetup}>I have saved my codes</Button>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-sm text-slate-800">
            {recoveryCodes.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </div>
          <Button variant="secondary" className="w-full" onClick={() => void copyCodes()} leftIcon={<Copy className="h-4 w-4" />}>
            Copy codes
          </Button>
        </div>
      </Dialog>
    </AuthLayout>
  );
}

interface InvitationDetails {
  fullName: string;
  email: string;
  employeeId?: string | null;
  role: string;
  departmentName?: string | null;
}

export function InvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [details, setDetails] = useState<InvitationDetails | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function validate() {
      if (!token) {
        setError('The invitation link is missing its token.');
        setLoading(false);
        return;
      }
      try {
        const result = await apiFetch<InvitationDetails & { employeeId?: string | null }>('/invitations/validate', {
          method: 'POST',
          body: JSON.stringify({ token })
        });
        if (active) {
          setDetails(result);
          setEmployeeId(result.employeeId ?? '');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : 'This invitation is not valid.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void validate();
    return () => {
      active = false;
    };
  }, [token]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await apiFetch<{ user: UserSummary; csrfToken: string }>('/invitations/redeem', {
        method: 'POST',
        body: JSON.stringify({ token, employeeId, password })
      });
      setUser(result.user);
      toast.success('Your account is active');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The invitation could not be redeemed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Account activation"
      title="Activate your CampusTrack account"
      description="Set your employee ID and password to finish joining the workspace."
      footer={<Link to="/login" className="font-medium text-brand-700">Back to sign in</Link>}
    >
      <Card>
        <CardContent className="space-y-4">
          {loading ? <p className="text-sm text-slate-500">Checking invitation…</p> : null}
          {error && !details ? (
            <div className="rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700">{error}</div>
          ) : null}
          {details ? (
            <>
              <div className="rounded-2xl border border-brand-100 bg-brand-50 p-4">
                <p className="text-sm font-semibold text-slate-900">{details.fullName}</p>
                <p className="mt-1 text-xs text-slate-600">{details.email}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {details.role === 'ADMIN' ? 'Administrator' : details.role === 'DEPARTMENT_HEAD' ? 'Department Head' : 'Staff'}
                  {details.departmentName ? ` · ${details.departmentName}` : ''}
                </p>
              </div>
              <form className="space-y-4" onSubmit={onSubmit}>
                <Input
                  label="Employee ID"
                  value={employeeId}
                  onChange={(event) => setEmployeeId(event.target.value)}
                  required
                />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <Input
                  label="Confirm password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
                {error ? (
                  <p className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-xs text-danger-700">{error}</p>
                ) : null}
                <Button type="submit" className="w-full" loading={submitting} leftIcon={<BadgeCheck className="h-4 w-4" />}>
                  Activate account
                </Button>
              </form>
            </>
          ) : null}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [stage, setStage] = useState<'request' | 'reset' | 'recovery' | 'done'>('request');
  const [doneKind, setDoneKind] = useState<'requested' | 'reset' | 'recovery'>('requested');
  const [email, setEmail] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const result = await apiFetch<{ challengeId?: string; devCode?: string }>('/auth/password/forgot', {
        method: 'POST',
        body: JSON.stringify({ email })
      });
      if (result.challengeId) {
        setChallengeId(result.challengeId);
        setDevCode(result.devCode);
        setStage('reset');
      } else {
        setDoneKind('requested');
        setStage('done');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The reset request failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function resetPassword(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({ challengeId, code, password })
      });
      setDoneKind('reset');
      setStage('done');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The password could not be reset.');
    } finally {
      setSubmitting(false);
    }
  }

  async function resetWithRecoveryCode(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/auth/password/recovery-code', {
        method: 'POST',
        body: JSON.stringify({ email, recoveryCode, password })
      });
      setDoneKind('recovery');
      setStage('done');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The recovery code could not be used.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Account recovery"
      title={
        stage === 'done'
          ? doneKind === 'requested'
            ? 'Check your email'
            : 'Password updated'
          : stage === 'recovery'
            ? 'Use a recovery code'
            : 'Reset your password'
      }
      description={
        stage === 'done'
          ? doneKind === 'requested'
            ? 'If the account exists, a reset code was sent to the registered email.'
            : 'Your password has been changed and all other sessions were signed out.'
          : stage === 'recovery'
            ? 'Enter one of the one-time recovery codes you saved when your account was created.'
            : 'Verify a six-digit code sent to your registered email, then choose a new password.'
      }
      footer={<Link to="/login" className="font-medium text-brand-700">Back to sign in</Link>}
    >
      <Card>
        <CardContent>
          {stage === 'request' ? (
            <form className="space-y-4" onSubmit={requestCode}>
              <Input
                label="Email or recovery email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              {error ? <p className="text-xs text-danger-700">{error}</p> : null}
              <Button type="submit" className="w-full" loading={submitting} leftIcon={<KeyRound className="h-4 w-4" />}>
                Send reset code
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => { setError(''); setStage('recovery'); }}>
                Use a recovery code instead
              </Button>
            </form>
          ) : stage === 'reset' ? (
            <form className="space-y-4" onSubmit={resetPassword}>
              {devCode ? (
                <div className="rounded-xl border border-warning-100 bg-warning-50 px-3 py-2 text-xs text-warning-700">
                  Development fallback code: <span className="font-mono font-semibold">{devCode}</span>
                </div>
              ) : null}
              <Input
                label="Six-digit code"
                inputMode="numeric"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
              <Input
                label="New password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <Input
                label="Confirm password"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
              {error ? <p className="text-xs text-danger-700">{error}</p> : null}
              <Button type="submit" className="w-full" loading={submitting}>
                Reset password
              </Button>
            </form>
          ) : stage === 'recovery' ? (
            <form className="space-y-4" onSubmit={resetWithRecoveryCode}>
              <Input
                label="Email or recovery email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <Input
                label="Recovery code"
                value={recoveryCode}
                onChange={(event) => setRecoveryCode(event.target.value.toUpperCase())}
                autoComplete="one-time-code"
                required
              />
              <Input
                label="New password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <Input
                label="Confirm password"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
              {error ? <p className="text-xs text-danger-700">{error}</p> : null}
              <Button type="submit" className="w-full" loading={submitting}>
                Reset with recovery code
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => { setError(''); setStage('request'); }}>
                Email me a code instead
              </Button>
            </form>
          ) : (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success-50 text-success-600">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm leading-6 text-slate-600">
                {doneKind === 'requested'
                  ? 'Check your inbox for the reset code if the account exists. Then sign in with your new password.'
                  : 'Sign in with your new password. Any other active sessions have been revoked.'}
              </p>
              <Button onClick={() => (window.location.href = '/login')} className="w-full">
                Continue to sign in
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
