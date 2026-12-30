import { ApiError, type MaterialsCartApi } from './api';
import type { Payment, Session } from './types';

export interface TokenStore { get(): string | null; set(t: string | null): void }

export interface GatewayConfig { gateway: string; enabled: boolean; keyId: string }
export interface GatewayProof { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }
/** Platform-specific payment sheet (Razorpay Checkout on web, the native SDK on mobile). */
export type PaymentSheet = (cfg: GatewayConfig, payment: Payment, customer: { name: string; email: string; phone: string }) => Promise<GatewayProof>;

/** REST client usable from browsers and React Native. */
export function createHttpApi(baseUrl: string, tokens: TokenStore, sheet?: PaymentSheet): MaterialsCartApi {
  const base = baseUrl.replace(/\/$/, '');
  async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const t = tokens.get();
    if (t) headers.Authorization = `Bearer ${t}`;
    const form = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body) });
    } catch { throw new ApiError('Cannot reach the MaterialsCart server. Check your connection and try again.', 0, 'NETWORK'); }
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401 && t) tokens.set(null);
      throw new ApiError(data?.message ?? `Request failed (${res.status}).`, res.status, data?.code ?? 'ERROR');
    }
    return data as T;
  }
  const session = async (p: Promise<Session>) => { const s = await p; tokens.set(s.token); return s; };
  return {
    mode: 'live',
    snapshot: () => req('GET', '/snapshot'),
    create: (c, d) => req('POST', `/${c}`, d),
    update: (c, id, p) => req('PATCH', `/${c}/${id}`, p),
    remove: (c, id) => req('DELETE', `/${c}/${id}`),
    login: (email, password) => session(req('POST', '/auth/login', { email, password })),
    register: i => session(req('POST', '/auth/register', i)),
    requestOtp: phone => req('POST', '/auth/otp/request', { phone }),
    verifyOtp: (phone, code) => session(req('POST', '/auth/otp/verify', { phone, code })),
    me: async () => {
      if (!tokens.get()) return null;
      try { return await req<Session>('GET', '/auth/me'); } catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e; }
    },
    logout: async () => { try { await req('POST', '/auth/logout'); } finally { tokens.set(null); } },
    checkout: i => req('POST', '/checkout', i),
    orderAction: (id, a) => req('POST', `/orders/${id}/actions`, a),
    updateDelivery: (id, u) => req('PATCH', `/deliveries/${id}/status`, u),
    upload: (file, name, opts) => { const f = new FormData(); f.append('file', file, name); return req('POST', `/uploads${opts?.private ? '?private=true' : ''}`, f); },
    privateFile: async url => {
      // Rebuild the address from the file name so the token only ever goes to our own API.
      const name = /\/uploads\/private\/([0-9a-f]{32}\.[a-z]{3,4})$/.exec(url)?.[1];
      if (!name) throw new ApiError('This file cannot be opened.', 400);
      const t = tokens.get();
      const res = await fetch(`${base}/uploads/private/${name}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} }).catch(() => { throw new ApiError('Cannot reach the MaterialsCart server.', 0, 'NETWORK'); });
      if (!res.ok) throw new ApiError(res.status === 403 || res.status === 401 ? 'You do not have access to this file.' : 'This file could not be opened.', res.status);
      return res.blob();
    },
    professionals: () => req('GET', '/professionals'),
    professionalAction: a => req('POST', '/professionals/actions', a),
    assistant: (message, state) => req('POST', '/assistant', { message, state }),
    payOnline: sheet && (async (payment, customer) => {
      const cfg = await req<GatewayConfig>('GET', '/payments/config');
      if (!cfg.enabled) throw new ApiError('Online payments are unavailable right now.', 503);
      return req<Payment>('POST', '/payments/razorpay/verify', await sheet(cfg, payment, customer));
    }),
  };
}
