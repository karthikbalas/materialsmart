import type { Address, Coupon, OrderStatus, PaymentMethod, Role, Snapshot, User } from '@shared/types';
import { brands, categories, offers, products, suppliers, stamp, units } from './catalog-seed';
import { applyDeliveryUpdate, applyOrderAction, placeOrder } from './engine';

/** Demo-only credentials for the browser mock backend. */
export const DEMO_PASSWORD = 'Demo@1234';
export const DEMO_ACCOUNTS: { role: Role; email: string; label: string }[] = [
  { role: 'customer', email: 'customer@demo.materialscart.test', label: 'Customer' },
  { role: 'contractor', email: 'contractor@demo.materialscart.test', label: 'Contractor' },
  { role: 'supplier', email: 'supplier@demo.materialscart.test', label: 'Supplier' },
  { role: 'admin', email: 'admin@demo.materialscart.test', label: 'Admin' },
  { role: 'ops', email: 'ops@demo.materialscart.test', label: 'Operations' },
  { role: 'support', email: 'support@demo.materialscart.test', label: 'Support' },
];

const user = (id: string, name: string, role: Role, n: number, extra: Partial<User> = {}): User => ({
  ...stamp(id), name, email: `${id}@demo.materialscart.test`, phone: `900000000${n}`, role, status: 'active', wishlist: [], ...extra,
});
const addr = (id: string, userId: string, name: string, line1: string, locationId: string, pincode: string): Address => ({
  ...stamp(id), userId, label: 'Site', name, phone: '9000000001', line1, locationId, city: 'Coimbatore', state: 'Tamil Nadu', pincode, isDefault: true,
});

export function buildSeed(now = Date.now()): Snapshot {
  const ago = (d: number) => new Date(now - d * 86400e3).toISOString();
  const day = (d: number) => ago(-d).slice(0, 10);
  const coupon = (code: string, description: string, o: Partial<Coupon>): Coupon => ({ ...stamp(code), code, description, type: 'percent', value: 5, minOrder: 5000, maxDiscount: 2500, expiresAt: day(180), active: true, usageLimit: 1000, used: 0, supplierId: null, ...o });

  const db: Snapshot = structuredClone({
    users: [
      user('customer', 'Priya Venkatesh', 'customer', 1, { wishlist: ['p28', 'p34'] }),
      user('contractor', 'Ramesh Builders', 'contractor', 2, { company: 'Ramesh Constructions', gstin: '33BBBBB1111B1Z5' }),
      user('supplier', 'Senthil Kumar', 'supplier', 3, { supplierId: 'kongu', company: 'Kongu Building Supplies' }),
      user('admin', 'Platform Admin', 'admin', 4), user('ops', 'Kavya (Operations)', 'ops', 5), user('support', 'Naveen (Support)', 'support', 6),
      user('buyer2', 'Anitha Raj', 'customer', 7), user('buyer3', 'Mohammed Irfan', 'contractor', 8, { company: 'Irfan Infra' }),
    ],
    suppliers, categories, brands, units, products, offers,
    addresses: [
      addr('a1', 'customer', 'Priya Venkatesh', 'Plot 14, Keeranatham Road', 'saravanampatti', '641035'),
      addr('a2', 'contractor', 'Ramesh Builders', 'Site 3, Kalapatti Main Road', 'peelamedu', '641048'),
      addr('a3', 'buyer2', 'Anitha Raj', '22, Thadagam Road', 'rs-puram', '641002'),
      addr('a4', 'buyer3', 'Mohammed Irfan', 'Survey 88, Kamarajar Road', 'singanallur', '641005'),
    ],
    coupons: [
      coupon('BUILD5', '5% off orders above ₹5,000 (up to ₹2,500)', {}),
      coupon('KOVAI500', '₹500 off orders above ₹10,000', { type: 'flat', value: 500, minOrder: 10000, maxDiscount: null }),
      coupon('BULK10K', '₹10,000 off bulk orders above ₹2,00,000', { type: 'flat', value: 10000, minOrder: 200000, maxDiscount: null }),
      coupon('DIRECT8', '8% off MaterialsCart Direct items', { value: 8, minOrder: 3000, maxDiscount: 3000, supplierId: 'mc' }),
    ],
    orders: [], payments: [], deliveries: [],
    quotations: [{
      ...stamp('q1', ago(2)), number: 'QT2001', userId: 'contractor', name: 'Ramesh Builders', phone: '9000000002', email: 'contractor@demo.materialscart.test',
      locationId: 'peelamedu', items: [{ productId: 'p2', name: 'Dalmia OPC 53 Cement', qty: 800, unit: 'bag' }, { productId: 'p16', name: 'First Class Red Clay Bricks', qty: 20000, unit: 'piece' }],
      notes: 'Phased delivery over 6 weeks.', requiredBy: day(14), supplierIds: ['kongu', 'mc'], responses: [], status: 'open',
    }, {
      ...stamp('q2', ago(6)), number: 'QT2002', userId: 'customer', name: 'Priya Venkatesh', phone: '9000000001', email: 'customer@demo.materialscart.test',
      locationId: 'saravanampatti', items: [{ productId: 'p3', name: 'Ramco Supergrade PPC Cement', qty: 300, unit: 'bag' }],
      notes: '', requiredBy: day(10), supplierIds: ['kongu', 'mc'], responses: [{ supplierId: 'kongu', amount: 111000, validUntil: day(7), note: 'Excludes GST. Delivery included.', at: ago(5) }], status: 'quoted',
    }],
    projects: [{
      ...stamp('pr1', ago(20)), userId: 'customer', name: 'Saravanampatti House', type: 'house', areaSqft: 1500, locationId: 'saravanampatti', budget: 'standard',
      materials: [
        { id: 'm1', name: 'Cement for RCC work (50 kg)', qty: 330, unit: 'bag', offerId: 'o2-kongu', purchased: false, basis: 'estimate' },
        { id: 'm2', name: 'TMT reinforcement steel', qty: 5650, unit: 'kg', offerId: 'o10-kovai', purchased: false, basis: 'estimate' },
        { id: 'm3', name: 'M-Sand', qty: 60, unit: 'tonne', offerId: 'o22-noyyal', purchased: true, basis: 'verified' },
      ],
    }],
    tickets: [{ ...stamp('t1', ago(1)), userId: 'customer', name: 'Priya Venkatesh', email: 'customer@demo.materialscart.test', subject: 'Need GST invoice for earlier order', status: 'open', priority: 'normal', messages: [{ from: 'customer', text: 'Can I add my GSTIN to an invoice after delivery?', at: ago(1) }] }],
    reviews: products.slice(0, 61).filter((_, i) => i % 3 === 0).map((p, i) => ({ ...stamp(`r${i}`, ago(10 + i)), productId: p.id, userId: 'buyer2', author: ['Anitha R.', 'Suresh K.', 'Vignesh M.'][i % 3], rating: i % 4 === 3 ? 4 : 5, text: ['Delivered on schedule and the material matched the specification.', 'Good quality. Unloading was quick.', 'Consistent quality across batches. Would order again.'][i % 3] })),
    payouts: [{ ...stamp('po1', ago(15)), supplierId: 'kongu', amount: 42000, reference: 'UTR-DEMO-55120', status: 'settled' }],
    conversations: [],
  });

  const plan: [string, string, [string, number][], number, OrderStatus, PaymentMethod][] = [
    ['contractor', 'a2', [['o2-kongu', 200]], 150, 'delivered', 'netbanking'],
    ['buyer3', 'a4', [['o10-kovai', 2000]], 125, 'delivered', 'netbanking'],
    ['customer', 'a1', [['o1-mc', 60], ['o22-kongu', 10]], 100, 'delivered', 'upi'],
    ['contractor', 'a2', [['o16-kongu', 8000], ['o3-kongu', 100]], 75, 'delivered', 'netbanking'],
    ['buyer2', 'a3', [['o28-marudham', 600]], 52, 'delivered', 'card'],
    ['buyer3', 'a4', [['o12-kongu', 1500]], 38, 'delivered', 'upi'],
    ['contractor', 'a2', [['o5-kongu', 250]], 24, 'delivered', 'netbanking'],
    ['buyer2', 'a3', [['o48-anbu', 4], ['o34-velliangiri', 20]], 16, 'delivered', 'upi'],
    ['customer', 'a1', [['o3-kongu', 50]], 9, 'cancelled', 'upi'],
    ['buyer3', 'a4', [['o21-kongu', 600]], 6, 'delivered', 'card'],
    ['customer', 'a1', [['o54-mc', 3], ['o7-kongu', 40]], 3, 'delivered', 'upi'],
    ['contractor', 'a2', [['o2-kongu', 150]], 2, 'dispatched', 'netbanking'],
    ['buyer2', 'a3', [['o16-kongu', 3000]], 1, 'accepted', 'card'],
    ['customer', 'a1', [['o39-kongu', 10]], 0.5, 'placed', 'cod'],
    ['buyer3', 'a4', [['o10-kongu', 800]], 0.2, 'placed', 'upi'],
  ];
  for (const [u, a, items, d, target, method] of plan) {
    const at = ago(d);
    const res = placeOrder(db, db.users.find(x => x.id === u)!, { items: items.map(([offerId, qty]) => ({ offerId, qty })), couponCode: null, addressId: a, deliverySpeed: 'standard', scheduledDate: ago(d - 2).slice(0, 10), method }, at);
    const later = (h: number) => new Date(Date.parse(at) + h * 3600e3).toISOString();
    for (const o of res.orders) {
      const del = db.deliveries.find(x => x.orderId === o.id)!;
      if (target === 'cancelled') { applyOrderAction(db, o, { type: 'cancel', reason: 'Ordered by mistake' }, 'buyer', later(2)); continue; }
      if (target === 'placed') continue;
      applyOrderAction(db, o, { type: 'accept' }, 'seller', later(2));
      if (target === 'accepted') continue;
      applyOrderAction(db, o, { type: 'advance', status: 'packed' }, 'seller', later(6));
      applyDeliveryUpdate(db, del, { vehicleNumber: 'TN 38 BX 4521', driverName: 'Murugesan P', driverPhone: '9000000099', status: 'in_transit' }, later(10));
      if (target === 'delivered') applyDeliveryUpdate(db, del, { status: 'delivered', proof: { receivedBy: o.customerName, note: 'Received in good condition', at: later(20) } }, later(20));
    }
    if (d > 20) { res.payment.reconciled = true; res.payment.refunds.forEach(r => (r.status = 'completed')); }
  }
  return db;
}
