import type { MaterialsCartApi } from '@shared/api';
import { createHttpApi } from '@shared/http';
import type { AssistantReply, Snapshot } from '@shared/types';
import { env } from '@/lib/env';
import { createMockApi } from './mock';
import { razorpaySheet } from './razorpay';

let client: MaterialsCartApi | null = null;
let mock: ReturnType<typeof createMockApi> | null = null;

/** The only entry point UI code uses to reach data. */
export function getApi(): MaterialsCartApi {
  if (client) return client;
  if (env.apiMode === 'live') {
    const K = 'mc.token';
    client = createHttpApi(env.apiUrl, { get: () => sessionStorage.getItem(K), set: t => (t ? sessionStorage.setItem(K, t) : sessionStorage.removeItem(K)) }, razorpaySheet);
  } else {
    mock = createMockApi(localStorage, {
      latency: 120,
      assistant: async (message, state) => {
        const r = await fetch('/api/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, state }) });
        if (!r.ok) throw new Error('assistant unavailable');
        return (await r.json()) as AssistantReply;
      },
    });
    client = mock;
  }
  return client;
}
export const resetDemo = () => { getApi(); mock?.reset(); };

export const EMPTY_DB: Snapshot = { users: [], suppliers: [], categories: [], brands: [], units: [], products: [], offers: [], addresses: [], coupons: [], orders: [], payments: [], deliveries: [], quotations: [], projects: [], tickets: [], reviews: [], payouts: [], conversations: [] };
