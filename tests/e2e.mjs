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

const fillAll = async o => { for (const [k, v] of Object.entries(o)) await fill(`[name=${k}]`, v); };
const tick = sel => until(s => { const el = document.querySelector(s); el?.click(); return !!el; }, sel, sel);
const attach = () => until(async () => {
  const el = (document.querySelector('dialog[open]') || document).querySelector('input[type=file]'); if (!el) return false;
  const d = new DataTransfer(); d.items.add(new File([await (await fetch('/images/pros/villa-1.jpg')).blob()], 'evidence.jpg', { type: 'image/jpeg' }));
  el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true })); return true;
}, null, 'file input');
const row = t => until(t => { const b = [...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes(t))?.querySelector('button'); b?.click(); return !!b; }, t, `row "${t}"`);
const twice = async t => { await click(t); await click(t); };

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
  await step('professionals directory', async () => {
    await go('/professionals'); await see('Demonstration data'); await see('all verified by MaterialsCart'); await shot('pro-directory');
    await click('Interior'); await until(() => location.search.includes('cat=interior'), null, 'category filter');
    await go('/professionals?loc=Peelamedu'); await see('Contractors serving Peelamedu');
    await go('/professionals?loc=Zzzz'); await see('No contractors match');
    await go('/professionals'); if (await ev(() => document.body.innerText.includes('Not verified yet'))) throw new Error('unverified contractor shown by default');
    await go('/professionals?all=1'); await see('Not verified yet');
  });
  await step('contractor profile and project', async () => {
    await go('/professionals'); await until(() => { const a = [...document.querySelectorAll('#results h3 a')][0]; a?.click(); return !!a; }, null, 'contractor'); await until(() => /^\/professionals\/[a-z-]+$/.test(location.pathname), null, 'profile'); await settle(); await see('Customer reviews'); await shot('pro-profile');
    await go('/professionals/projects'); await until(() => { const a = [...document.querySelectorAll('article h3 a')][0]; a?.click(); return !!a; }, null, 'project'); await at('/professionals/projects/'); await settle(); await see('Materials and brands'); await shot('pro-project');
  });
  await step('compare contractors and send enquiry', async () => {
    await go('/professionals'); await ev(() => [...document.querySelectorAll('button[aria-label^="Compare "]')].filter(window.__t.vis).filter((b, i, a) => a.findIndex(x => x.ariaLabel === b.ariaLabel) === i).slice(-2).forEach((b, i) => setTimeout(() => b.click(), i * 150))); await see('2 of 4 contractors');
    await go('/professionals/compare'); await see('After-service'); await shot('pro-compare');
    await click('Request quotation from'); await at('/professionals/request'); await settle(); await fill('select[name=budget]', '25-50'); await fill('textarea[name=message]', 'Two-bedroom house on a corner plot, plans are ready.');
    await ev(() => document.querySelector('input[name=consentShare]').click()); await shot('pro-request'); await click('Send'); await see('Enquiry sent');
  });
  await step('customer redeems code and reviews', async () => {
    await go('/account/professionals?code=DEMK2345AB'); await see('Enquiries and quotations'); await shot('pro-account'); await click('Link project'); await see('Project linked'); await until(() => [...document.querySelectorAll('button')].filter(b => b.textContent === 'Write a review').length === 2, null, 'two reviewable projects');
    await click('Write a review'); await ev(() => document.querySelectorAll('dialog[open] input[type=radio][value="5"]').forEach(r => r.click())); await sleep(200);
    await fill('dialog[open] textarea', 'They finished on time and fixed two small leaks after handover.'); await ev(() => document.querySelector('dialog[open] input[type=checkbox]').click()); await shot('pro-review'); await click('Submit review'); await see('Our team checks each review');
  });
  await step('customer blocked from contractor dashboard', async () => { await go('/contractor'); await see('You need a contractor account'); });
  await step('customer blocked from admin', async () => { await go('/admin'); await see("don't have access"); });

  await step('contractor login', async () => { await login('Contractor', '/account'); await go('/contractor'); await see('Customer rating'); }); await shot('contractor');
  for (const p of ['enquiries', 'projects', 'reviews', 'profile', 'documents']) { await visit('/contractor/' + p); await shot('contractor-' + p); }
  await step('contractor replies to a review', async () => { await go('/contractor/reviews'); await click('Respond publicly'); await fill('dialog[open] textarea', 'Thank you. It was a pleasure to build your home.'); await click('Publish response'); await see('Thank you. It was a pleasure'); });
  await step('contractor sends a quotation', async () => { await go('/contractor/enquiries'); await click('Send quotation'); await fill('[name=amount]', '1750000'); await click('Send quotation'); await see('Quotation sent'); });
  await step('contractor adds a project', async () => {
    await go('/contractor/projects'); await click('Add project');
    await fillAll({ title: 'Garden studio and store room', kind: 'residential|Independent house', completedOn: '2025-05-10', description: 'A single-room studio with a covered sit-out.', locality: 'Hidden Nagar', siteAddress: '12 Private Lane, Sulur', customerName: 'Meena Selvam', customerPhone: '9811111111' });
    await tick('[name=contactConsent]'); await attach(); await see('Photographs (1 of 12)'); await click('Add material'); await fill('[aria-label="Material 1"]', 'Cement'); await fill('[aria-label="Brand 1"]', 'TestBrand');
    await click('Submit for verification'); await see('Project submitted for verification');
  });
  await size(390, 844); for (const p of ['', '/enquiries', '/projects', '/reviews', '/profile']) await visit('/contractor' + p); await size(1366);
  await step('contractor blocked from admin', async () => { await go('/admin/project-verification'); await see("don't have access"); });

  await step('supplier login', () => login('Supplier', '/supplier')); await shot('supplier');
  for (const p of ['orders', 'deliveries', 'products', 'discounts', 'quotations', 'reports', 'payments', 'verification', 'settings']) await visit('/supplier/' + p);
  await step('supplier accepts order', async () => { await go('/supplier/orders'); await shot('supplier-orders'); await click('Accept'); await sleep(800); });

  await step('admin login', () => login('Admin', '/admin')); await shot('admin');
  for (const p of ['orders', 'deliveries', 'quotations', 'customers', 'suppliers', 'products', 'categories', 'inventory', 'payments', 'commissions', 'coupons', 'support', 'team', 'contractors', 'project-verification', 'contractor-reviews', 'contractor-enquiries']) await visit('/admin/' + p);

  await step('admin reviews contractor project', async () => { await go('/admin/project-verification'); await shot('admin-projects'); await click('Review'); await see('Verification record'); await shot('admin-project'); });
  await step('admin verifies and publishes a project', async () => {
    await go('/admin/project-verification'); await row('Garden studio'); await twice('Move to documentation review'); await twice('Move to customer contact pending');
    await tick('dialog[open] input[type=checkbox]'); await fill('dialog[open] [name=note]', 'Customer confirmed the work.'); await click('Save call record'); await twice('Move to site verification pending');
    await fill('dialog[open] [name=note]', 'Checked on site.'); await click('Save site check'); await see('Attach at least one photograph'); await attach(); await see('evidence.jpg'); await click('Save site check');
    await click('Verify and publish'); await tick('dialog[open] input[type=checkbox]'); await click('Verify and publish'); await see('Customer review code');
    const href = await ev(() => document.querySelector('dialog[open] a[href^="/professionals/projects/"]').getAttribute('href'));
    await go(href); await see('TestBrand');
    if (await ev(() => /Private Lane|9811111111|Meena|Hidden Nagar/.test(document.querySelector('main').innerText))) throw new Error('private project details published');
  });
  await step('admin resolves a dispute', async () => { await go('/admin/contractor-reviews'); await click('Disputed'); await click('Review'); await click('Dismiss dispute'); await fill('[name=resolution]', 'The review describes the variation fairly.'); await click('Dismiss dispute'); await see('Dispute resolved'); });
  await step('admin publishes a review', async () => {
    await go('/admin/contractor-reviews'); await until(() => { const b = [...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes('two small leaks'))?.querySelector('button'); b?.click(); return !!b; }, null, 'pending review');
    await see('Relationship checks'); await shot('admin-review'); await click('Publish review'); await click('Publish review'); await until(() => !document.querySelector('tbody')?.innerText.includes('two small leaks'), null, 'review published');
  });
  await step('admin opens contractor', async () => { await go('/admin/contractors'); await click('Review'); await see('Sponsored listing'); await shot('admin-contractor');
    await click('Accept'); await click('Accept'); await twice('Verify contractor'); await see('Contractor verified');
    await row('Irfan Infra'); await fill('[name=reference]', 'INV-100'); await click('Start sponsorship'); await see('Sponsorship saved');
  });
  await step('support staff have no contractor tools', async () => { await login('Support', '/admin'); await go('/admin/project-verification'); await see('Access restricted'); await login('Admin', '/admin'); });

  await step('support cannot suspend customers', async () => {
    await go('/admin/customers'); await see('Suspend');
    await login('Support', '/admin'); await go('/admin/customers'); await see('Homeowners and contractors');
    if (await ev(() => !!window.__t.find('Suspend'))) throw new Error('suspend visible to support');
    await login('Admin', '/admin');
  });

  await step('customer accepts a quotation', async () => { await login('Customer', '/account'); await go('/account/professionals'); await click('Accept'); await click('Accept quotation'); await see('Quotation accepted'); });
  await size(390, 844); await visit('/account/professionals'); await size(1366);
  await step('new contractor registers a business', async () => {
    await ev(() => localStorage.removeItem('mc.demo.session')); await go('/register?as=contractor&next=/contractor');
    await fillAll({ name: 'New Builder', email: 'new@example.com', phone: '9876501234', company: 'Madurai Test Builders', password: 'abcdefg1', confirm: 'abcdefg1' }); await click('Create account'); await at('/contractor'); await settle();
    await fillAll({ about: 'We build small homes and extensions around Madurai and nearby towns.', address: '1 Main Road', pincode: '625001' });
    await tick('fieldset input[type=checkbox]'); await fill('[aria-label="City to add"]', 'Madurai'); await click('Add'); await tick('form button[type=submit]'); await see('Business registered');
    await go('/contractor/documents'); await attach(); await click('Submit for verification'); await see('Our team is reviewing your documents');
    await go('/professionals/madurai-test-builders'); await see('Not verified yet');
  });
  await step('admin login again', () => login('Admin', '/admin'));

  for (const w of [390, 820, 1024, 1280]) {
    await size(w, 844);
    for (const p of ['/', '/products', '/product/dalmia-opc-53-cement', '/compare', '/planner', '/professionals', '/professionals/ramesh-constructions', '/professionals/projects', '/professionals/projects/cp1', '/professionals/compare', '/professionals/request', '/admin', '/admin/orders', '/admin/project-verification']) { await visit(p); if (w === 390) await shot('m' + (p.replace(/\W+/g, '-') || 'home')); }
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
