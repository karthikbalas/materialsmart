import type { Location, Role, VehicleType } from './types';

export const DEFAULT_LOCATION = 'coimbatore';

export const LOCATIONS: Location[] = [
  { id: 'coimbatore', name: 'Coimbatore (city)', city: 'Coimbatore', pincode: '641001', distanceKm: 8 },
  { id: 'gandhipuram', name: 'Gandhipuram', city: 'Coimbatore', pincode: '641012', distanceKm: 6 },
  { id: 'rs-puram', name: 'R.S. Puram', city: 'Coimbatore', pincode: '641002', distanceKm: 7 },
  { id: 'peelamedu', name: 'Peelamedu', city: 'Coimbatore', pincode: '641004', distanceKm: 10 },
  { id: 'ganapathy', name: 'Ganapathy', city: 'Coimbatore', pincode: '641006', distanceKm: 9 },
  { id: 'singanallur', name: 'Singanallur', city: 'Coimbatore', pincode: '641005', distanceKm: 12 },
  { id: 'saravanampatti', name: 'Saravanampatti', city: 'Coimbatore', pincode: '641035', distanceKm: 14 },
  { id: 'vadavalli', name: 'Vadavalli', city: 'Coimbatore', pincode: '641041', distanceKm: 13 },
  { id: 'sulur', name: 'Sulur', city: 'Coimbatore', pincode: '641402', distanceKm: 22 },
  { id: 'tiruppur', name: 'Tiruppur', city: 'Tiruppur', pincode: '641601', distanceKm: 55 },
  { id: 'erode', name: 'Erode', city: 'Erode', pincode: '638001', distanceKm: 100 },
  { id: 'salem', name: 'Salem', city: 'Salem', pincode: '636001', distanceKm: 165 },
  { id: 'chennai', name: 'Chennai', city: 'Chennai', pincode: '600001', distanceKm: 500 },
];
export const getLocation = (id: string): Location => LOCATIONS.find(l => l.id === id) ?? LOCATIONS[0];

export const VEHICLES: { type: VehicleType; maxKg: number; maxM3: number; factor: number }[] = [
  { type: 'Tata Ace', maxKg: 750, maxM3: 3, factor: 1 },
  { type: 'Mini truck', maxKg: 1500, maxM3: 5, factor: 1.2 },
  { type: 'LCV', maxKg: 4000, maxM3: 12, factor: 1.5 },
  { type: 'Lorry', maxKg: 10000, maxM3: 20, factor: 1.9 },
  { type: 'Taurus', maxKg: 25000, maxM3: 30, factor: 2.4 },
];

export const NAV_GROUPS = ['Building Materials', 'Steel & Metal', 'Cement & Concrete', 'Tools & Hardware', 'Plumbing', 'Electrical', 'Paints & Coatings'];

export const COD_LIMIT = 50000;
export const EXPRESS_MULTIPLIER = 1.5;
export const RETURN_WINDOW_DAYS = 7;

export type Permission = 'customers' | 'suppliers' | 'verification' | 'catalogue' | 'inventory' | 'orders' | 'payments' | 'coupons' | 'commissions' | 'deliveries' | 'analytics' | 'support' | 'quotations' | 'team' | 'professionals' | 'project_verification' | 'review_moderation' | 'sponsorship';
const ALL: Permission[] = ['customers', 'suppliers', 'verification', 'catalogue', 'inventory', 'orders', 'payments', 'coupons', 'commissions', 'deliveries', 'analytics', 'support', 'quotations', 'team', 'professionals', 'project_verification', 'review_moderation', 'sponsorship'];
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  ops: ['catalogue', 'inventory', 'orders', 'deliveries', 'quotations', 'analytics', 'professionals', 'project_verification', 'review_moderation'],
  support: ['support', 'customers', 'orders'],
  customer: [], contractor: [], supplier: [],
};
export const can = (role: Role | undefined, p: Permission) => !!role && ROLE_PERMISSIONS[role].includes(p);
export const isStaff = (role: Role | undefined) => role === 'admin' || role === 'ops' || role === 'support';
export const homeFor = (role: Role) => (isStaff(role) ? '/admin' : role === 'supplier' ? '/supplier' : '/account');
