'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { MaterialsCartApi } from '@shared/api';
import { DEFAULT_LOCATION } from '@shared/config';
import type { AssistantState, Cart, CartItem, ChatMessage, Session, Snapshot, User } from '@shared/types';
import { EMPTY_DB, getApi } from '@/services';
import { errMsg } from '@/lib/format';

const EMPTY_CART: Cart = { items: [], saved: [], couponCode: null };
interface Chat { id: string | null; messages: ChatMessage[]; state: AssistantState }
const EMPTY_CHAT: Chat = { id: null, messages: [], state: {} };
interface Toast { id: number; text: string; tone: 'ok' | 'error' }

function read<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

function useStoreValue(initial: Snapshot) {
  const router = useRouter();
  const [db, setDb] = useState(initial);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [compare, setCompare] = useState<string[]>([]);
  const [locationId, setLocationId] = useState(DEFAULT_LOCATION);
  const [chat, setChat] = useState<Chat>(EMPTY_CHAT);
  const [chatBusy, setChatBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const chatRef = useRef(chat);
  const busyRef = useRef(false);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const api = getApi();
    try {
      const s = await api.me();
      const snap = { ...EMPTY_DB, ...(await api.snapshot()) };
      setDb(snap); setUser(s ? snap.users.find(u => u.id === s.user.id) ?? s.user : null); setLoadError(null);
    } catch (e) { setLoadError(errMsg(e)); }
  }, []);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- hydrate browser-only state after SSR */
    setCart({ ...EMPTY_CART, ...read('mc.cart', EMPTY_CART) });
    setCompare(read<string[]>('mc.compare', []));
    setLocationId(read('mc.location', DEFAULT_LOCATION));
    chatRef.current = read('mc.chat', EMPTY_CHAT); setChat(chatRef.current);
    /* eslint-enable react-hooks/set-state-in-effect */
    refresh().finally(() => setReady(true));
    const sync = (e: StorageEvent) => { if (e.key === 'mc.cart') setCart({ ...EMPTY_CART, ...read('mc.cart', EMPTY_CART) }); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [refresh]);

  useEffect(() => { if (ready) { write('mc.cart', cart); write('mc.compare', compare); write('mc.location', locationId); } }, [ready, cart, compare, locationId]);

  const putChat = useCallback((c: Chat) => { chatRef.current = c; setChat(c); write('mc.chat', { ...c, messages: c.messages.slice(-30) }); }, []);

  /** Runs an API mutation, refreshes data and reports the outcome. */
  const run = useCallback(async <T,>(fn: (api: MaterialsCartApi) => Promise<T>, ok?: string): Promise<{ ok: true; data: T } | { ok: false; error: string }> => {
    try { const data = await fn(getApi()); await refresh(); if (ok) toast(ok); return { ok: true, data }; }
    catch (e) { const error = errMsg(e); toast(error, 'error'); await refresh(); return { ok: false, error }; }
  }, [refresh, toast]);

  const actions = useMemo(() => {
    const clamp = (offerId: string, qty: number) => {
      const o = db.offers.find(x => x.id === offerId);
      return o ? Math.max(o.minOrderQty, Math.min(Math.round(qty) || o.minOrderQty, Math.max(o.stock, o.minOrderQty))) : qty;
    };
    const merge = (items: CartItem[], add: CartItem[]) => add.reduce((acc, it) => {
      const ex = acc.find(x => x.offerId === it.offerId);
      return ex ? acc.map(x => (x === ex ? { ...x, qty: clamp(it.offerId, x.qty + it.qty) } : x)) : [...acc, { offerId: it.offerId, qty: clamp(it.offerId, it.qty) }];
    }, items);
    return {
      addToCart(offerId: string, qty?: number, silent = false) {
        const o = db.offers.find(x => x.id === offerId);
        if (!o || o.stock < o.minOrderQty || o.stock <= 0) { toast('This item is out of stock.', 'error'); return false; }
        setCart(c => ({ ...c, items: merge(c.items, [{ offerId, qty: qty ?? o.minOrderQty }]) }));
        if (!silent) toast(`Added ${db.products.find(p => p.id === o.productId)?.name ?? 'item'} to cart`);
        return true;
      },
      addMany(items: CartItem[]) { setCart(c => ({ ...c, items: merge(c.items, items) })); toast(`Added ${items.length} item${items.length === 1 ? '' : 's'} to cart`); },
      setQty: (offerId: string, qty: number) => setCart(c => ({ ...c, items: c.items.map(i => (i.offerId === offerId ? { ...i, qty: clamp(offerId, qty) } : i)) })),
      removeItem: (offerId: string) => setCart(c => { const items = c.items.filter(i => i.offerId !== offerId); return { ...c, items, couponCode: items.length ? c.couponCode : null }; }),
      saveForLater: (offerId: string) => setCart(c => { const it = c.items.find(i => i.offerId === offerId); if (!it) return c; const items = c.items.filter(i => i !== it); return { items, saved: merge(c.saved, [it]), couponCode: items.length ? c.couponCode : null }; }),
      moveToCart: (offerId: string) => setCart(c => { const it = c.saved.find(i => i.offerId === offerId); return it ? { ...c, items: merge(c.items, [it]), saved: c.saved.filter(i => i !== it) } : c; }),
      removeSaved: (offerId: string) => setCart(c => ({ ...c, saved: c.saved.filter(i => i.offerId !== offerId) })),
      setCoupon: (couponCode: string | null) => setCart(c => ({ ...c, couponCode })),
      clearCart: () => setCart(c => ({ ...c, items: [], couponCode: null })),
      toggleCompare(id: string) {
        if (compare.includes(id)) setCompare(compare.filter(x => x !== id));
        else if (compare.length >= 4) toast('You can compare up to 4 products.', 'error');
        else setCompare([...compare, id]);
      },
      setCompare,
      async toggleWishlist(id: string) {
        if (!user) { toast('Sign in to save items to your wishlist.'); router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); return; }
        const has = user.wishlist.includes(id);
        await run(api => api.update('users', user.id, { wishlist: has ? user.wishlist.filter(x => x !== id) : [...user.wishlist, id] }), has ? 'Removed from wishlist' : 'Saved to wishlist');
      },
      async signedIn(s: Session) { setUser(s.user); await refresh(); },
      async logout() { await getApi().logout().catch(() => undefined); setUser(null); putChat(EMPTY_CHAT); await refresh(); toast('You have been signed out'); router.push('/'); },
      async ask(message: string) {
        const text = message.trim();
        if (!text || busyRef.current) return;
        busyRef.current = true; setChatBusy(true);
        const before = chatRef.current;
        const msgs: ChatMessage[] = [...before.messages, { role: 'user', text }];
        putChat({ ...before, messages: msgs });
        try {
          const api = getApi();
          const reply = await api.assistant(text, { ...before.state, locationId: before.state.locationId ?? locationId });
          const next: Chat = { id: before.id, messages: [...msgs, { role: 'assistant', text: reply.text, reply }], state: reply.state };
          putChat(next);
          if (user) {
            const payload = { messages: next.messages.slice(-30), state: next.state };
            try {
              if (next.id) await api.update('conversations', next.id, payload);
              else { const c = await api.create('conversations', { userId: user.id, ...payload }); putChat({ ...chatRef.current, id: c.id }); }
              await refresh();
            } catch { /* history sync is best effort */ }
          }
        } catch (e) {
          putChat({ ...before, messages: [...msgs, { role: 'assistant', text: `Sorry, I couldn't answer that. ${errMsg(e)}` }] });
        } finally { busyRef.current = false; setChatBusy(false); }
      },
      resetChat: () => putChat(EMPTY_CHAT),
      loadChat: (c: Chat) => putChat(c),
    };
  }, [db, user, compare, locationId, toast, run, refresh, router, putChat]);

  const openAi = useCallback((prompt?: string) => { setAiOpen(true); if (prompt?.trim()) void actions.ask(prompt); }, [actions]);
  const unitLabel = useCallback((code: string) => db.units.find(u => u.code === code)?.short ?? code, [db.units]);
  const unitStep = useCallback((code: string) => db.units.find(u => u.code === code)?.step ?? 1, [db.units]);

  return { db, user, ready, loadError, refresh, run, toast, toasts, cart, cartCount: cart.items.length, compare, locationId, setLocationId, chat, chatBusy, cartOpen, setCartOpen, aiOpen, setAiOpen, openAi, unitLabel, unitStep, ...actions };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);
export function StoreProvider({ initial, children }: { initial: Snapshot; children: ReactNode }) {
  return <Ctx.Provider value={useStoreValue(initial)}>{children}</Ctx.Provider>;
}
export function useStore() { const s = useContext(Ctx); if (!s) throw new Error('useStore outside provider'); return s; }
