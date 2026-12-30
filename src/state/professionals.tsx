'use client';
/** Data for Find Professionals. Loaded only on the pages that need it, so shopping pages carry none of it. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { EMPTY_PRO, proIndex, type ProAction, type ProResult, type ProSnapshot } from '@shared/professionals';
import { getApi } from '@/services';
import { errMsg } from '@/lib/format';
import { useStore } from './store';

export const PRO_COMPARE_KEY = 'mc.pro.compare';
const MAX_COMPARE = 4;

function useProValue(initial?: ProSnapshot) {
  const { user, ready: signedInKnown, toast } = useStore();
  const [pro, setPro] = useState(initial ?? EMPTY_PRO);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compare, setCompareState] = useState<string[]>([]);
  const userId = user?.id;

  const refresh = useCallback(async () => {
    try { setPro({ ...EMPTY_PRO, ...(await getApi().professionals()) }); setError(null); } catch (e) { setError(errMsg(e)); }
    setReady(true);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request resolves
  useEffect(() => { if (signedInKnown) void refresh(); }, [signedInKnown, userId, refresh]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate browser-only state after SSR
    try { const v: unknown = JSON.parse(localStorage.getItem(PRO_COMPARE_KEY) ?? '[]'); if (Array.isArray(v)) setCompareState(v.filter(x => typeof x === 'string').slice(0, MAX_COMPARE)); } catch { /* ignore bad data */ }
  }, []);

  const setCompare = useCallback((ids: string[]) => { setCompareState(ids); try { localStorage.setItem(PRO_COMPARE_KEY, JSON.stringify(ids)); } catch { /* storage unavailable */ } }, []);
  const toggleCompare = (id: string) => {
    if (compare.includes(id)) setCompare(compare.filter(x => x !== id));
    else if (compare.length >= MAX_COMPARE) toast(`You can compare up to ${MAX_COMPARE} contractors.`, 'error');
    else setCompare([...compare, id]);
  };
  /** Runs a command, reloads the caller's view and reports the outcome. */
  const act = async (a: ProAction, ok?: string): Promise<{ ok: true; data: ProResult } | { ok: false; error: string }> => {
    try { const data = await getApi().professionalAction(a); await refresh(); if (ok) toast(ok); return { ok: true, data }; }
    catch (e) { const m = errMsg(e); toast(m, 'error'); await refresh(); return { ok: false, error: m }; }
  };
  const index = useMemo(() => proIndex(pro), [pro]);
  return { pro, index, ready, error, refresh, act, compare, setCompare, toggleCompare };
}

const Ctx = createContext<ReturnType<typeof useProValue> | null>(null);
export function ProProvider({ initial, children }: { initial?: ProSnapshot; children: ReactNode }) {
  return <Ctx.Provider value={useProValue(initial)}>{children}</Ctx.Provider>;
}
export function usePro() { const s = useContext(Ctx); if (!s) throw new Error('usePro outside ProProvider'); return s; }
