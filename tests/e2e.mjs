// End-to-end smoke test against a running demo-mode server. Drives headless Chrome/Edge over CDP (Node 22+, no dependencies).
// Usage: BASE_URL=http://localhost:3000 SHOTS=./shots node tests/e2e.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SHOTS;
const browser = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && fs.existsSync(p));
if (!browser) { console.error('Set CHROME_PATH to a Chrome or Edge binary.'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-e2e-'));
const proc = spawn(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let target;
for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* starting */ } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let seq = 0; const pending = new Map(); const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300));
};
ws.onclose = () => { for (const f of pending.values()) f({ error: { message: 'browser disconnected' } }); pending.clear(); };
const send = (method, params = {}) => new Promise((res, rej) => {
  if (ws.readyState !== WebSocket.OPEN) return rej(new Error('browser disconnected'));
  const id = ++seq;
  const timer = setTimeout(() => { pending.delete(id); rej(new Error(`${method} timed out`)); }, 30000);
  pending.set(id, m => { clearTimeout(timer); if (m.error) rej(new Error(m.error.message)); else res(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
const ev = async (fn, ...args) => { const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const until = async (fn, arg, what, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await ev(fn, arg); if (v) return v; } catch (e) { if (e.message === 'browser disconnected') throw e; /* navigating */ } await sleep(200); } throw new Error(`Timed out waiting for ${what}`); };

const helpers = () => {
  window.__t = {
    vis: el => el.getClientRects().length > 0,
    find(t) {
      const root = document.querySelector('dialog[open]') || document;
      const els = [...root.querySelectorAll('button,a,[role=tab],summary')].filter(window.__t.vis);
      const name = el => (el.getAttribute('aria-label') || el.textContent).trim();
      return els.find(el => name(el) === t) || els.find(el => el.textContent.trim() === t) || els.find(el => name(el).startsWith(t));
    },
    fill(sel, v) {
      const el = [...document.querySelectorAll(sel)].find(window.__t.vis); if (!el) return false;
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true;
    },
  };
};
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${helpers})()` });

const size = (width, height = 900) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
const settle = async () => { await until(() => document.readyState === 'complete' && !!localStorage.getItem('mc.cart') && !document.querySelector('[aria-label=Loading]'), null, 'page ready'); await sleep(350); };
const go = async p => { await ev(() => { window.__old = true; }); await send('Page.navigate', { url: BASE + p }); await until(() => !window.__old && !!window.__t, null, `load ${p}`, 60000); await settle(); };
const click = async t => { await until(t => { const el = window.__t.find(t); if (!el || el.disabled) return false; el.click(); return true; }, t, `"${t}"`); await sleep(300); };
const fill = (sel, v) => until(([s, v]) => window.__t.fill(s, v), [sel, v], sel);
const see = t => until(t => document.body.innerText.includes(t), t, `text "${t}"`);
const at = p => until(p => location.pathname.startsWith(p), p, `url ${p}`);
const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(700); fs.writeFileSync(path.join(SHOTS, `${n}.jpg`), Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data, 'base64')); };
const login = async (who, dest) => { await ev(() => localStorage.removeItem('mc.demo.session')); await go('/login'); await click(who); await at(dest); await settle(); };

const failures = [];
const step = async (name, fn) => {
  const before = errors.length;
  try { await fn(); if (errors.length > before) throw new Error('console: ' + errors.slice(before).join(' | ')); console.log('ok   ', name); }
  catch (e) { failures.push(name); console.log('FAIL ', name, '-', e.message.slice(0, 400)); }
};
const visit = async p => step(`visit ${p}`, async () => {
  await go(p);
  const r = await ev(() => ({ text: document.body.innerText, over: document.documentElement.scrollWidth - innerWidth, w: innerWidth }));
  if (/This page failed to load|couldn't find that page|don't have access/.test(r.text)) throw new Error('error page');
  if (r.over > 2) throw new Error(`horizontal overflow ${r.over}px at ${r.w}px`);
});

try {
  await size(1366);
  await step('home', async () => { await go('/'); await see('Trending Products'); });
  await step('search and filter', async () => {
    await fill('input[role=combobox]', 'cement under 420'); await ev(() => [...document.querySelectorAll('form[role=search]')].find(window.__t.vis).requestSubmit());
    await at('/products'); await see('Results for'); await shot('catalog');
    await fill('select[aria-label="Sort products"]', 'price_desc'); await until(() => location.search.includes('price_desc'), null, 'sort');
    await go('/products?q=zzzzqq'); await see('No products match');
  });
  await step('compare', async () => { await go('/products?category=cement'); await click('Compare UltraTech'); await click('Compare Ramco'); await go('/compare'); await see('Best bulk price'); await shot('compare'); });
  await step('product and cart', async () => {
    await go('/product/dalmia-opc-53-cement'); await see('Bulk pricing'); await shot('product');
    await click('Add to Cart'); await go('/'); await click('Add UltraTech OPC 53 Cement to cart');
    await go('/cart'); await see('2 suppliers');
    await fill('input[aria-label="Coupon code"]', 'build5'); await click('Apply'); await see('Coupon discount'); await shot('cart');
    await click('Save for later'); await see('Saved for later'); await click('Move to cart');
  });
  await step('checkout', async () => {
    await click('Proceed to checkout'); await at('/checkout'); await click('Sign in'); await at('/login'); await click('Customer'); await at('/checkout');
    await click('Continue to delivery'); await shot('checkout'); await click('Continue to payment');
    await ev(() => document.querySelector('input[value=upi]').click()); await click('Review order'); await click('Simulate payment');
    await at('/order-confirmed'); await settle(); await shot('confirmed');
  });
  await step('assistant', async () => {
    await go('/assistant'); await click('I want to construct'); await click('G+1'); await click('Entire project'); await click('Standard'); await see('Preliminary checklist'); await shot('assistant');
  });
  for (const p of ['/categories', '/planner', '/bulk-orders', '/quote?product=p1&qty=100', '/help', '/contact', '/about', '/policies/returns', '/register?as=supplier']) await visit(p);
  for (const p of ['', '/profile', '/addresses', '/orders', '/wishlist', '/projects', '/quotes', '/support']) await visit('/account' + p);
  await step('order detail', async () => { await go('/account/orders'); await until(() => { const a = document.querySelector('a[href^="/account/orders/"]'); a?.click(); return !!a; }, null, 'order link'); await at('/account/orders/'); await settle(); await see('Total'); await shot('order'); });
  await step('customer blocked from admin', async () => { await go('/admin'); await see("don't have access"); });

  await step('supplier login', () => login('Supplier', '/supplier')); await shot('supplier');
  for (const p of ['orders', 'deliveries', 'products', 'discounts', 'quotations', 'reports', 'payments', 'verification', 'settings']) await visit('/supplier/' + p);
  await step('supplier accepts order', async () => { await go('/supplier/orders'); await shot('supplier-orders'); await click('Accept'); await sleep(800); });

  await step('admin login', () => login('Admin', '/admin')); await shot('admin');
  for (const p of ['orders', 'deliveries', 'quotations', 'customers', 'suppliers', 'products', 'categories', 'inventory', 'payments', 'commissions', 'coupons', 'support', 'team']) await visit('/admin/' + p);

  await step('support cannot suspend customers', async () => {
    await go('/admin/customers'); await see('Suspend');
    await login('Support', '/admin'); await go('/admin/customers'); await see('Homeowners and contractors');
    if (await ev(() => !!window.__t.find('Suspend'))) throw new Error('suspend visible to support');
    await login('Admin', '/admin');
  });

  for (const w of [390, 820, 1024]) {
    await size(w, 844);
    for (const p of ['/', '/products', '/product/dalmia-opc-53-cement', '/compare', '/planner', '/admin', '/admin/orders']) { await visit(p); if (w === 390) await shot('m' + (p.replace(/\W+/g, '-') || 'home')); }
  }
  await size(390, 844);
  await step('mobile cart', async () => { await go('/'); await click('Add UltraTech OPC 53 Cement to cart'); await go('/cart'); await see('Order summary'); await shot('m-cart'); });
  await visit('/cart');
} finally {
  ws.close(); proc.kill(); await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log(failures.length ? `\n${failures.length} failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
