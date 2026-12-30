import { describe, expect, it } from 'vitest';
import { ASSISTANT_PROMPTS, runAssistant } from '@shared/assistant';
import { parseQuery, searchCatalog } from '@shared/catalog';
import { estimateHouse } from '@shared/estimate';
import { deliveryQuote, pickVehicle, priceCart, unitPrice } from '@shared/pricing';
import type { AssistantReply, AssistantState } from '@shared/types';
import { buildSeed } from '@/services/mock/seed';
import { createMockApi, memoryKV } from '@/services/mock';
import { DEMO_PASSWORD } from '@/services/mock/seed';
import { invoicePdf } from '@/lib/invoice';

const db = buildSeed();
const offer = (id: string) => db.offers.find(o => o.id === id)!;

describe('catalogue', () => {
  it('has consistent seed references', () => {
    for (const p of db.products) {
      expect(db.categories.some(c => c.id === p.subcategoryId && c.parentId === p.categoryId), p.name).toBe(true);
      expect(db.units.some(u => u.code === p.unit)).toBe(true);
    }
    expect(new Set(db.products.map(p => p.slug)).size).toBe(db.products.length);
  });
  it('parses natural language', () => {
    expect(parseQuery('cheap cement under ₹1,200')).toMatchObject({ terms: ['cement'], maxPrice: 1200, sort: 'price_asc' });
    const r = searchCatalog(db, { q: 'cement under 400' }, 'coimbatore');
    expect(r.total).toBeGreaterThan(0);
    expect(r.items.every(l => l.offer.price <= 400)).toBe(true);
  });
  it('filters, sorts and paginates', () => {
    const r = searchCatalog(db, { category: 'cement', sort: 'price_asc', brands: ['UltraTech'] }, 'coimbatore');
    expect(r.items.every(l => l.product.brand === 'UltraTech')).toBe(true);
    expect(searchCatalog(db, { page: 2 }, 'coimbatore').items).toHaveLength(12);
    const chennai = searchCatalog(db, { availableOnly: true, pageSize: 100 }, 'chennai');
    expect(chennai.items.every(l => l.supplier.id === 'mc')).toBe(true);
  });
});

describe('pricing', () => {
  it('applies bulk tiers', () => { const o = offer('o1-mc'); expect(unitPrice(o, 10)).toBe(o.price); expect(unitPrice(o, 100)).toBe(o.bulkTiers[0].price); });
  it('groups by supplier and totals correctly', () => {
    const c = priceCart(db, [{ offerId: 'o1-mc', qty: 20 }, { offerId: 'o2-kongu', qty: 20 }], { locationId: 'coimbatore', couponCode: 'BUILD5' });
    expect(c.groups).toHaveLength(2);
    expect(c.discount).toBeCloseTo(c.subtotal * 0.05, 1);
    expect(c.total).toBeCloseTo(c.subtotal - c.discount + c.tax + c.deliveryCharge, 1);
  });
  it('rejects invalid coupons and unserviceable locations', () => {
    expect(priceCart(db, [{ offerId: 'o1-mc', qty: 20 }], { locationId: 'coimbatore', couponCode: 'NOPE' }).couponError).toBeTruthy();
    expect(priceCart(db, [{ offerId: 'o2-kongu', qty: 20 }], { locationId: 'chennai' }).blocked).toBe(true);
  });
  it('scales delivery with distance and load', () => {
    const s = db.suppliers[0];
    expect(pickVehicle(500, 1).type).toBe('Tata Ace'); expect(pickVehicle(60000, 10).trips).toBe(3);
    expect(deliveryQuote(s, 'erode', 1000, 1, 100).charge).toBeGreaterThan(deliveryQuote(s, 'coimbatore', 1000, 1, 100).charge);
    expect(deliveryQuote(s, 'coimbatore', 1000, 1, 60000).charge).toBe(0);
  });
});

describe('orders', () => {
  const setup = async () => { const api = createMockApi(memoryKV()); await api.login('customer@demo.materialscart.test', DEMO_PASSWORD); return api; };
  const input = { items: [{ offerId: 'o2-kongu', qty: 20 }], couponCode: null, addressId: 'a1', deliverySpeed: 'standard' as const, scheduledDate: '2030-01-01', method: 'upi' as const };
  it('runs the full lifecycle', async () => {
    const api = await setup();
    const { orders: [o] } = await api.checkout(input);
    await expect(api.orderAction(o.id, { type: 'accept' })).rejects.toThrow();
    await api.login('supplier@demo.materialscart.test', DEMO_PASSWORD);
    await api.orderAction(o.id, { type: 'accept' });
    await api.orderAction(o.id, { type: 'advance', status: 'packed' });
    await expect(api.orderAction(o.id, { type: 'advance', status: 'dispatched' })).rejects.toThrow(/driver/);
    const d = (await api.snapshot()).deliveries.find(x => x.orderId === o.id)!;
    await api.updateDelivery(d.id, { vehicleNumber: 'TN38A1', driverName: 'Ravi', driverPhone: '9000000010', status: 'in_transit' });
    await api.updateDelivery(d.id, { status: 'delivered', proof: { receivedBy: 'Priya', note: '', at: new Date().toISOString() } });
    await api.login('customer@demo.materialscart.test', DEMO_PASSWORD);
    expect((await api.orderAction(o.id, { type: 'return', reason: 'Damaged bags' })).status).toBe('return_requested');
  });
  it('restores stock and refunds on cancel', async () => {
    const api = await setup(); const before = api.peek().offers.find(o => o.id === 'o2-kongu')!.stock;
    const { orders: [o], payment } = await api.checkout(input);
    await api.orderAction(o.id, { type: 'cancel', reason: 'Changed plans' });
    expect(api.peek().offers.find(x => x.id === 'o2-kongu')!.stock).toBe(before);
    expect(api.peek().payments.find(p => p.id === payment.id)!.status).toBe('refunded');
  });
  it('enforces permissions', async () => {
    const api = await setup();
    await expect(api.update('users', 'customer', { role: 'admin' })).rejects.toThrow();
    await expect(api.update('offers', 'o1-mc', { price: 1 })).rejects.toThrow();
    expect((await api.snapshot()).orders.every(o => o.userId === 'customer')).toBe(true);
    await expect(api.login('customer@demo.materialscart.test', 'wrong')).rejects.toThrow();
  });
  it('supports registration and OTP', async () => {
    const api = createMockApi(memoryKV());
    const s = await api.register({ name: 'Test', email: 't@x.in', phone: '9876543210', password: 'abcdefg1', role: 'supplier', company: 'T Co' });
    expect(s.user.supplierId).toBeTruthy();
    const { demoCode } = await api.requestOtp('9876543210');
    expect((await api.verifyOtp('9876543210', demoCode!)).user.id).toBe(s.user.id);
  });
  it('builds a PDF invoice', () => { const pdf = invoicePdf(db.orders[0], db.suppliers[1], db.payments[0], c => c); expect(pdf.startsWith('%PDF-1.4')).toBe(true); expect(pdf).toContain('%%EOF'); });
});

describe('assistant', () => {
  const talk = (...msgs: string[]) => { let st: AssistantState = {}; let r!: AssistantReply; for (const m of msgs) { r = runAssistant(db, m, st); st = r.state; } return r; };
  it('asks follow-ups then builds a checklist from catalogue data', () => {
    expect(talk(ASSISTANT_PROMPTS[0]).state).toMatchObject({ areaSqft: 1500, awaiting: 'floors' });
    const r = talk(ASSISTANT_PROMPTS[0], 'G+1', 'Entire project', 'Standard');
    expect(r.recommendations.length).toBe(estimateHouse(1500, 2).length);
    for (const x of r.recommendations) { expect(offer(x.offerId).productId).toBe(x.productId); expect(x.reason).toBeTruthy(); }
    expect(r.disclaimers.length).toBeGreaterThan(0);
  });
  it('handles the example prompts', () => {
    const c = talk(ASSISTANT_PROMPTS[1]);
    expect(new Set(c.comparison!.map(x => db.products.find(p => p.id === x.productId)!.brand))).toEqual(new Set(['UltraTech', 'Dalmia']));
    expect(talk(ASSISTANT_PROMPTS[2]).recommendations.length).toBeGreaterThan(1);
    const sand = talk(ASSISTANT_PROMPTS[3]).recommendations.map(x => offer(x.offerId).price);
    expect(sand.length).toBeGreaterThan(1); expect(sand[0]).toBeLessThanOrEqual(sand[1]);
    expect(talk(ASSISTANT_PROMPTS[4], '50 sq.ft', 'Premium').checklist.length).toBeGreaterThan(5);
    expect(talk(ASSISTANT_PROMPTS[5]).state.areaSqft).toBe(950);
  });
  it('refuses structural decisions and automatic purchases', () => {
    expect(talk('What column size do I need?').recommendations).toHaveLength(0);
    expect(talk('place the order').text).toMatch(/never place orders/);
  });
});
