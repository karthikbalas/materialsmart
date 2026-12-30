'use client';
import { Suspense, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';
import type { MaterialsCartApi } from '@shared/api';
import { homeFor } from '@shared/config';
import type { RegisterInput, Role, Session } from '@shared/types';
import { useStore } from '@/state/store';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/services/mock/seed';
import { Button, ButtonLink, Card, Loading, Notice, Page, Tabs } from '@/components/ui';
import { Field, SchemaForm, rules, useZodForm } from '@/components/ui/form';
import { isDemo } from '@/lib/env';
import { cx } from '@/lib/format';

/** Only same-site paths are accepted. */
export function safeNext(n: string | null): string | null {
  if (!n || !n.startsWith('/') || n.startsWith('//') || /[\\\u0000-\u001f]/.test(n)) return null;
  return n;
}

const ROLES: { id: RegisterInput['role']; label: string; hint: string }[] = [
  { id: 'customer', label: 'Customer', hint: 'Buy for your home' },
  { id: 'contractor', label: 'Contractor', hint: 'Bulk buying with GST' },
  { id: 'supplier', label: 'Supplier', hint: 'Sell on MaterialsCart' },
];
const TITLES: Record<string, [string, string]> = {
  customer: ['Sign in', 'Track orders, manage projects and check out faster.'],
  contractor: ['Contractor sign in', 'Manage site orders, bulk quotes and projects.'],
  supplier: ['Supplier sign in', 'Manage your catalogue, orders and quote requests.'],
  admin: ['Staff sign in', 'Access the MaterialsCart admin console.'],
};

function Shell({ title, sub, children, aside }: { title: string; sub: string; children: ReactNode; aside?: ReactNode }) {
  return <Page>
    <div className={cx('mx-auto grid gap-6', aside ? 'max-w-4xl md:grid-cols-[1fr_320px]' : 'max-w-xl')}>
      <Card className="p-6 sm:p-8"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1><p className="mb-6 mt-1 text-sm text-mc-muted">{sub}</p>{children}</Card>
      {aside}
    </div>
  </Page>;
}

function useAuth(next: string | null, dest: (r: Role) => string = r => next ?? homeFor(r)) {
  const { run, signedIn, user, ready } = useStore();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const signIn = async (fn: (api: MaterialsCartApi) => Promise<Session>) => {
    setError(null); setLeaving(true);
    const r = await run(fn);
    if (!r.ok) { setLeaving(false); setError(r.error); return; }
    await signedIn(r.data);
    router.replace(dest(r.data.user.role));
  };
  const existing = ready && user && !leaving
    ? <div className="mb-5"><Notice tone="grey"><div className="flex flex-wrap items-center justify-between gap-2"><span>Signed in as <b>{user.email}</b></span><ButtonLink size="sm" variant="dark" href={dest(user.role)}>Continue</ButtonLink></div></Notice></div>
    : null;
  return { signIn, error, setError, existing };
}

const loginSchema = z.object({ email: rules.email, password: z.string().min(1, 'Enter your password') });
const phoneSchema = z.object({ phone: rules.phone });
const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

function OtpForm({ auth }: { auth: ReturnType<typeof useAuth> }) {
  const { run } = useStore();
  const [sent, setSent] = useState<{ phone: string; demoCode?: string } | null>(null);
  const [resending, setResending] = useState(false);
  const request = async (phone: string) => {
    auth.setError(null);
    const r = await run(api => api.requestOtp(phone), sent ? 'A new code has been sent' : undefined);
    if (!r.ok) auth.setError(r.error);
    else if (!r.data.sent) auth.setError('We could not send a code. Please try again.');
    else setSent({ phone, demoCode: r.data.demoCode });
  };
  if (!sent) return <SchemaForm cols={1} schema={phoneSchema} defaults={{ phone: '' }} submit="Send code" onSubmit={v => request(v.phone)}
    fields={[{ name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national', placeholder: '10-digit mobile number', hint: isDemo ? 'Demo customer number: 9000000001' : undefined }]} />;
  return <div className="space-y-4">
    <p className="text-sm">Enter the code sent to <b>{sent.phone}</b>.</p>
    {isDemo && sent.demoCode && <Notice>Demo code: <b className="tracking-widest">{sent.demoCode}</b></Notice>}
    <SchemaForm cols={1} schema={codeSchema} defaults={{ code: '' }} submit="Verify and sign in"
      fields={[{ name: 'code', label: 'One-time code', autoComplete: 'one-time-code', placeholder: '6-digit code' }]}
      onSubmit={v => auth.signIn(api => api.verifyOtp(sent.phone, v.code))} />
    <div className="flex justify-between">
      <Button variant="ghost" size="sm" onClick={() => { setSent(null); auth.setError(null); }}>Change number</Button>
      <Button variant="ghost" size="sm" loading={resending} onClick={async () => { setResending(true); await request(sent.phone); setResending(false); }}>Resend code</Button>
    </div>
  </div>;
}

function Login() {
  const q = useSearchParams();
  const as = q.get('as') ?? '';
  const next = safeNext(q.get('next'));
  const auth = useAuth(next);
  const [tab, setTab] = useState<'email' | 'otp'>('email');
  const [demo, setDemo] = useState<string | null>(null);
  const [title, sub] = ['contractor', 'supplier', 'admin'].includes(as) ? TITLES[as] : TITLES.customer;
  const reg = new URLSearchParams();
  if (ROLES.some(r => r.id === as)) reg.set('as', as);
  if (next) reg.set('next', next);
  const accounts = [...DEMO_ACCOUNTS].sort((a, b) => Number(b.role === as) - Number(a.role === as));

  return <Shell title={title} sub={sub} aside={isDemo && <Card className="self-start p-5">
    <h2 className="font-bold">Try a demo account</h2>
    <p className="mb-4 mt-1 text-xs text-mc-muted">One click signs you in with sample data.</p>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-1">{accounts.map(a => <Button key={a.email} variant={a.role === as ? 'dark' : 'outline'} loading={demo === a.email} disabled={!!demo}
      onClick={async () => { setDemo(a.email); await auth.signIn(api => api.login(a.email, DEMO_PASSWORD)); setDemo(null); }}>{a.label}</Button>)}</div>
  </Card>}>
    {auth.existing}
    <div className="[&>div]:w-fit [&>div]:rounded-full [&>div]:bg-mc-mist"><Tabs tabs={[{ id: 'email', label: 'Email' }, { id: 'otp', label: 'Mobile OTP' }]} value={tab} onChange={t => { setTab(t); auth.setError(null); }} /></div>
    {auth.error && <div className="mb-4"><Notice tone="red">{auth.error}</Notice></div>}
    {tab === 'email'
      ? <SchemaForm cols={1} schema={loginSchema} defaults={{ email: '', password: '' }} submit="Sign in" onSubmit={v => auth.signIn(api => api.login(v.email, v.password))}
        fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }, { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password' }]} />
      : <OtpForm auth={auth} />}
    {as !== 'admin' && <p className="mt-6 text-center text-sm text-mc-muted">New to MaterialsCart? <Link className="font-semibold text-mc-ink underline" href={`/register${reg.toString() ? `?${reg}` : ''}`}>Create an account</Link></p>}
  </Shell>;
}

const registerSchema = z.object({
  role: z.enum(['customer', 'contractor', 'supplier']),
  name: rules.text('Name'), email: rules.email, phone: rules.phone, password: rules.password, confirm: z.string(),
  company: z.string().trim().max(120, 'Company name is too long'), gstin: z.string().trim().toUpperCase(),
}).superRefine((v, ctx) => {
  const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (v.confirm !== v.password) bad('confirm', 'Passwords do not match');
  if (v.role === 'customer') return;
  if (v.company.length < 2) bad('company', 'Enter your company name');
  if (v.role === 'supplier' && !v.gstin) bad('gstin', 'GSTIN is required for suppliers');
  else if (!rules.optGstin.safeParse(v.gstin).success) bad('gstin', 'Enter a valid 15-character GSTIN');
});

function Register() {
  const q = useSearchParams();
  const next = safeNext(q.get('next'));
  const initial = ROLES.find(r => r.id === q.get('as'))?.id ?? 'customer';
  const auth = useAuth(next, r => (r === 'supplier' ? '/supplier' : next ?? homeFor(r)));
  const form = useZodForm<z.infer<typeof registerSchema>>(registerSchema, { role: initial, name: '', email: '', phone: '', password: '', confirm: '', company: '', gstin: '' });
  const role = useWatch({ control: form.control, name: 'role' });
  const submit = form.handleSubmit(({ name, email, phone, password, role, company, gstin }) => auth.signIn(api => api.register({ name, email, phone, password, role, ...(role !== 'customer' && { company, gstin: gstin || undefined }) })));
  const login = `/login?as=${role}${next ? `&next=${encodeURIComponent(next)}` : ''}`;

  return <Shell title="Create your account" sub="Buy, build or sell with verified suppliers across Tamil Nadu.">
    {auth.existing}
    <form noValidate onSubmit={submit}>
      <fieldset className="mb-5"><legend className="mb-2 text-sm font-medium">I am a</legend>
        <div className="grid grid-cols-3 gap-2">{ROLES.map(r => <label key={r.id} className={cx('cursor-pointer rounded-xl border p-3 text-center focus-within:ring-2 focus-within:ring-mc-yellow', role === r.id ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line hover:border-mc-ink')}>
          <input type="radio" value={r.id} className="sr-only" {...form.register('role', { onChange: () => { form.clearErrors(['company', 'gstin']); auth.setError(null); } })} />
          <span className="block text-sm font-bold">{r.label}</span><span className="mt-0.5 hidden text-xs opacity-75 sm:block">{r.hint}</span>
        </label>)}</div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field form={form} def={{ name: 'name', label: 'Full name', autoComplete: 'name', full: true }} />
        <Field form={form} def={{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }} />
        <Field form={form} def={{ name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national' }} />
        {role !== 'customer' && <>
          <Field form={form} def={{ name: 'company', label: 'Company name', autoComplete: 'organization' }} />
          <Field form={form} def={{ name: 'gstin', label: role === 'supplier' ? 'GSTIN' : 'GSTIN (optional)', placeholder: '33ABCDE1234F1Z5' }} />
        </>}
        <Field form={form} def={{ name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password', hint: '8+ characters with a letter and a number' }} />
        <Field form={form} def={{ name: 'confirm', label: 'Confirm password', type: 'password', autoComplete: 'new-password' }} />
      </div>
      {role === 'supplier' && <div className="mt-4"><Notice tone="grey">After signing up, complete your business profile and upload documents for verification.</Notice></div>}
      {auth.error && <div className="mt-4"><Notice tone="red">{auth.error}</Notice></div>}
      <Button type="submit" className="mt-5 w-full" loading={form.formState.isSubmitting}>Create account</Button>
    </form>
    <p className="mt-6 text-center text-sm text-mc-muted">Already have an account? <Link className="font-semibold text-mc-ink underline" href={login}>Sign in</Link></p>
  </Shell>;
}

const Fallback = <Page><Loading /></Page>;
export const LoginPage = () => <Suspense fallback={Fallback}><Login /></Suspense>;
export const RegisterPage = () => <Suspense fallback={Fallback}><Register /></Suspense>;
