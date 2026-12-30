import { ApiError } from '@shared/api';
import { EMPTY_PRO, type ProAction, type ProResult, type ProSnapshot } from '@shared/professionals';
import type { User } from '@shared/types';
import type { KV } from '../index';
import { applyPro, scopePro } from './engine';
import { buildProSeed } from './seed';

export { scopePro } from './engine';
export { buildProSeed } from './seed';

/** Stored under its own key, so adding or resetting this module never touches demo carts and orders. */
const KEY = 'mc.demo.pro.v1';

export function createMockPro(kv: KV, current: () => User | null) {
  let cache: ProSnapshot | null = null;
  const save = (p: ProSnapshot) => {
    try { kv.setItem(KEY, JSON.stringify(p)); } catch { throw new ApiError('Browser storage is full. Remove some uploaded images or reset demo data.', 507); }
    cache = p;
  };
  const load = (): ProSnapshot => {
    if (cache) return cache;
    const raw = kv.getItem(KEY);
    if (raw) { try { cache = { ...EMPTY_PRO, ...(JSON.parse(raw) as ProSnapshot) }; return cache; } catch { /* reseed below */ } }
    const s = buildProSeed(); save(s); return s;
  };
  return {
    peek: load,
    reset() { kv.removeItem(KEY); cache = null; },
    snapshot: () => structuredClone(scopePro(load(), current())),
    /** Works on a copy so a rejected command leaves nothing half-written. */
    act(a: ProAction): ProResult { const draft = structuredClone(load()); const r = applyPro(draft, a, current()); save(draft); return r; },
  };
}
