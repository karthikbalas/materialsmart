import { LOCATIONS } from '@shared/config';
import type { Brand, Category, Offer, Product, Supplier, Unit } from '@shared/types';

export const T0 = '2026-10-01T09:00:00.000Z';
export const stamp = (id: string, at = T0) => ({ id, createdAt: at, updatedAt: at });
export const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const img = (k: string) => `/images/${k}.jpg`;

export const units: Unit[] = ([
  ['bag', 'Bag', 'bag', 1], ['kg', 'Kilogram', 'kg', 10], ['tonne', 'Tonne', 'tonne', 1], ['piece', 'Piece', 'pc', 1],
  ['cft', 'Cubic feet', 'cu.ft', 10], ['cum', 'Cubic metre', 'cu.m', 1], ['sqft', 'Square feet', 'sq.ft', 10],
  ['bundle', 'Bundle', 'bundle', 1], ['box', 'Box', 'box', 1], ['litre', 'Litre', 'litre', 1], ['coil', 'Coil', 'coil', 1], ['bucket', 'Bucket', 'bucket', 1],
] as const).map(([code, label, short, step]) => ({ ...stamp(code), code, label, short, step }));

const CATS: [string, string, string, string, string[]][] = [
  ['cement', 'Cement', 'Cement & Concrete', 'cement', ['OPC Cement', 'PPC Cement', 'Ready Mix Concrete']],
  ['tmt-steel', 'TMT Steel', 'Steel & Metal', 'rebar', ['Fe 500D', 'Fe 550D', 'Binding Wire & Sections']],
  ['bricks-blocks', 'Bricks & Blocks', 'Building Materials', 'bricks', ['Clay Bricks', 'Solid & Hollow Blocks', 'AAC Blocks']],
  ['sand-aggregates', 'Sand & Aggregates', 'Building Materials', 'sand', ['M-Sand', 'P-Sand', 'Aggregates']],
  ['tiles-stone', 'Tiles & Stone', 'Flooring', 'tiles', ['Floor Tiles', 'Wall Tiles', 'Granite & Stone']],
  ['paints-coatings', 'Paints & Coatings', 'Paints & Coatings', 'paint', ['Interior Paint', 'Exterior Paint', 'Primer & Putty']],
  ['plumbing', 'Plumbing', 'Plumbing', 'pipes', ['Pipes & Fittings', 'Sanitaryware', 'Taps & Showers']],
  ['electrical', 'Electrical', 'Electrical', 'wire', ['Wires & Cables', 'Switches & Sockets', 'MCB & Distribution']],
  ['construction-chemicals', 'Construction Chemicals', 'Chemicals', 'chem', ['Waterproofing', 'Tile Adhesives & Grout']],
  ['tools-hardware', 'Tools & Hardware', 'Tools & Hardware', 'tools', ['Power Tools', 'Hand Tools', 'Safety Gear']],
];
export const categories: Category[] = CATS.flatMap(([id, name, group, image, subs], i) => [
  { ...stamp(id), slug: id, name, parentId: null, image: img(image), description: `Compare ${name.toLowerCase()} from verified suppliers.`, group, order: i, active: true },
  ...subs.map((s, j) => ({ ...stamp(slugify(s)), slug: slugify(s), name: s, parentId: id, image: img(image), description: s, group, order: j, active: true })),
]);

const CITY = LOCATIONS.filter(l => l.city === 'Coimbatore').map(l => l.id);
const CORE = CITY.filter(id => id !== 'sulur');
const sup = (id: string, name: string, contactName: string, address: string, o: Partial<Supplier> = {}): Supplier => ({
  ...stamp(id), name, owned: false, contactName, email: `${id}@demo.materialscart.test`, phone: '9000000000', gstin: '33AAAAA0000A1Z5', pan: 'AAAAA0000A',
  address, city: 'Coimbatore', status: 'verified', verificationNote: '', documents: ['GST certificate', 'Trade licence'], commissionRate: 5, rating: 4.5,
  serviceAreas: CITY, codAllowed: true, delivery: { baseCharge: 350, perKm: 22, perTonne: 120, perCubicMetre: 60, freeAbove: 75000, dispatchDays: 2 }, ...o,
});
export const suppliers: Supplier[] = [
  sup('mc', 'MaterialsCart Direct', 'Fulfilment Team', 'Neelambur Logistics Park', { owned: true, commissionRate: 0, rating: 4.8, serviceAreas: LOCATIONS.map(l => l.id), delivery: { baseCharge: 300, perKm: 20, perTonne: 110, perCubicMetre: 50, freeAbove: 50000, dispatchDays: 1 } }),
  sup('kongu', 'Kongu Building Supplies', 'Senthil Kumar', 'Avinashi Road, Peelamedu', { email: 'supplier@demo.materialscart.test', phone: '9000000003', rating: 4.6, serviceAreas: [...CITY, 'tiruppur', 'erode'] }),
  sup('kovai', 'Kovai Steel Traders', 'Meena Raghavan', 'Trichy Road, Singanallur', { commissionRate: 3, rating: 4.7, codAllowed: false, serviceAreas: [...CITY, 'tiruppur', 'erode', 'salem'], delivery: { baseCharge: 500, perKm: 25, perTonne: 150, perCubicMetre: 40, freeAbove: 150000, dispatchDays: 2 } }),
  sup('noyyal', 'Noyyal Blue Metals', 'Arul Prakash', 'Pollachi Main Road, Eachanari', { commissionRate: 6, rating: 4.4, serviceAreas: CORE, delivery: { baseCharge: 600, perKm: 30, perTonne: 80, perCubicMetre: 90, freeAbove: null, dispatchDays: 1 } }),
  sup('siruvani', 'Siruvani Aggregates', 'Divya Murugan', 'Thadagam Road', { commissionRate: 6, rating: 4.2, delivery: { baseCharge: 550, perKm: 28, perTonne: 90, perCubicMetre: 80, freeAbove: null, dispatchDays: 2 } }),
  sup('marudham', 'Marudham Tiles & Sanitary', 'Karthik Selvam', 'Cross Cut Road, Gandhipuram', { commissionRate: 8, rating: 4.6, serviceAreas: [...CITY, 'tiruppur'], delivery: { baseCharge: 250, perKm: 18, perTonne: 140, perCubicMetre: 70, freeAbove: 40000, dispatchDays: 3 } }),
  sup('anbu', 'Anbu Electricals & Hardware', 'Fathima Begum', 'Big Bazaar Street', { commissionRate: 10, rating: 4.5, delivery: { baseCharge: 150, perKm: 12, perTonne: 100, perCubicMetre: 60, freeAbove: 15000, dispatchDays: 1 } }),
  sup('velliangiri', 'Velliangiri Paints Depot', 'Joseph Antony', 'Mettupalayam Road', { commissionRate: 8, rating: 4.3, serviceAreas: CORE, delivery: { baseCharge: 200, perKm: 14, perTonne: 100, perCubicMetre: 60, freeAbove: 25000, dispatchDays: 2 } }),
  sup('perur', 'Perur Brick Works', 'Lakshmi Narayanan', 'Siruvani Road, Perur', { status: 'pending', rating: 0, documents: ['GST certificate', 'Udyam registration'] }),
];

type Row = [name: string, brand: string, tier: Brand['tier'], cat: string, sub: string, grade: string, unit: string, price: number, image: string, key: string, weight: number, vol: number, moq: number, sups: string, rating: number, specs: string, kw: string];
const R: Row[] = [
  ['UltraTech OPC 53 Cement', 'UltraTech', 'premium', 'cement', 'OPC Cement', 'OPC 53 Grade', 'bag', 425, 'cement', 'cement-opc', 50, 0.035, 10, 'mc,kongu', 4.7, 'Pack size=50 kg;Standard=IS 269;28-day strength=53 MPa (min);Initial setting=30 min (min)', 'cement opc rcc slab'],
  ['Dalmia OPC 53 Cement', 'Dalmia', 'standard', 'cement', 'OPC Cement', 'OPC 53 Grade', 'bag', 405, 'cement', 'cement-opc', 50, 0.035, 10, 'kongu,mc', 4.5, 'Pack size=50 kg;Standard=IS 269;28-day strength=53 MPa (min);Initial setting=30 min (min)', 'cement opc rcc slab'],
  ['Ramco Supergrade PPC Cement', 'Ramco', 'standard', 'cement', 'PPC Cement', 'PPC', 'bag', 395, 'cement', 'cement-ppc', 50, 0.035, 10, 'kongu,mc', 4.6, 'Pack size=50 kg;Standard=IS 1489 (Part 1);Type=Fly ash based PPC;Use=Masonry & plastering', 'cement ppc plaster'],
  ['UltraTech Super PPC Cement', 'UltraTech', 'premium', 'cement', 'PPC Cement', 'PPC', 'bag', 410, 'cement', 'cement-ppc', 50, 0.035, 10, 'mc', 4.7, 'Pack size=50 kg;Standard=IS 1489 (Part 1);Type=Fly ash based PPC;Use=Masonry & plastering', 'cement ppc plaster'],
  ['Dalmia DSP Cement', 'Dalmia', 'premium', 'cement', 'PPC Cement', 'Blended cement', 'bag', 430, 'cement', 'cement-ppc', 50, 0.035, 10, 'kongu', 4.6, 'Pack size=50 kg;Standard=IS 1489 (Part 1);Type=Blended cement;Use=Foundations & slabs', 'cement dsp'],
  ['Chettinad OPC 43 Cement', 'Chettinad', 'value', 'cement', 'OPC Cement', 'OPC 43 Grade', 'bag', 375, 'cement', 'cement-opc', 50, 0.035, 10, 'kongu', 4.3, 'Pack size=50 kg;Standard=IS 269;28-day strength=43 MPa (min);Initial setting=30 min (min)', 'cement opc'],
  ['Chettinad PPC Cement', 'Chettinad', 'value', 'cement', 'PPC Cement', 'PPC', 'bag', 370, 'cement', 'cement-ppc', 50, 0.035, 10, 'mc,kongu', 4.2, 'Pack size=50 kg;Standard=IS 1489 (Part 1);Type=Fly ash based PPC;Use=Masonry & plastering', 'cement ppc'],
  ['Ready Mix Concrete M25', 'UltraTech', 'premium', 'cement', 'Ready Mix Concrete', 'M25', 'cum', 5600, 'mixer', 'rmc', 2400, 1, 6, 'kongu', 4.5, 'Grade=M25;Standard=IS 4926;Slump=100–150 mm;Supply=Transit mixer', 'rmc concrete ready mix'],
  ['Tata Tiscon 550SD TMT Bar 12 mm', 'Tata Tiscon', 'premium', 'tmt-steel', 'Fe 550D', 'Fe 550D', 'kg', 72, 'rebar', 'tmt', 1, 0.0002, 100, 'kovai,mc', 4.8, 'Diameter=12 mm;Length=12 m;Standard=IS 1786;Yield strength=550 MPa (min)', 'tmt steel bar'],
  ['JSW Neosteel Fe 550D TMT 12 mm', 'JSW Neosteel', 'standard', 'tmt-steel', 'Fe 550D', 'Fe 550D', 'kg', 67, 'rebar', 'tmt', 1, 0.0002, 100, 'kovai,kongu', 4.6, 'Diameter=12 mm;Length=12 m;Standard=IS 1786;Yield strength=550 MPa (min)', 'tmt steel bar'],
  ['ARS 550D TMT Bar 16 mm', 'ARS Steel', 'standard', 'tmt-steel', 'Fe 550D', 'Fe 550D', 'kg', 64, 'rebar', 'tmt', 1, 0.0002, 100, 'kovai', 4.5, 'Diameter=16 mm;Length=12 m;Standard=IS 1786;Yield strength=550 MPa (min)', 'tmt steel bar'],
  ['Agni Fe 500D TMT Bar 10 mm', 'Agni Steels', 'value', 'tmt-steel', 'Fe 500D', 'Fe 500D', 'kg', 60, 'rebar', 'tmt', 1, 0.0002, 100, 'kovai,kongu', 4.3, 'Diameter=10 mm;Length=12 m;Standard=IS 1786;Yield strength=500 MPa (min)', 'tmt steel bar'],
  ['JSW Neosteel Fe 500D TMT (Bulk)', 'JSW Neosteel', 'standard', 'tmt-steel', 'Fe 500D', 'Fe 500D', 'tonne', 64000, 'rebar', '', 1000, 0.2, 1, 'kovai', 4.6, 'Diameter=8–25 mm assorted;Length=12 m;Standard=IS 1786;Yield strength=500 MPa (min)', 'tmt steel bulk'],
  ['GI Binding Wire 18 Gauge', 'Tata Wiron', 'standard', 'tmt-steel', 'Binding Wire & Sections', '18 SWG', 'bundle', 1900, 'steel', 'binding-wire', 25, 0.02, 1, 'kovai,anbu', 4.4, 'Bundle weight=25 kg;Gauge=18 SWG;Type=Annealed', 'binding wire'],
  ['MS Angle 50×50×5 mm', 'Jindal', 'standard', 'tmt-steel', 'Binding Wire & Sections', 'IS 2062 E250', 'piece', 1450, 'steel', '', 22.6, 0.015, 5, 'kovai', 4.4, 'Section=50×50×5 mm;Length=6 m;Standard=IS 2062', 'angle steel section'],
  ['First Class Red Clay Bricks', 'Kongu Kilns', 'standard', 'bricks-blocks', 'Clay Bricks', 'Class 7.5', 'piece', 9, 'bricks', 'bricks', 3.2, 0.0022, 1000, 'kongu,mc', 4.6, 'Size=230×110×75 mm;Standard=IS 1077;Compressive strength=7.5 N/mm²;Water absorption=<20%', 'bricks clay red chamber'],
  ['Country Red Bricks', 'Kongu Kilns', 'value', 'bricks-blocks', 'Clay Bricks', 'Class 3.5', 'piece', 7, 'bricks', 'bricks', 3, 0.0022, 1000, 'kongu', 4.0, 'Size=220×105×70 mm;Standard=IS 1077;Compressive strength=3.5 N/mm²;Water absorption=<20%', 'bricks clay red'],
  ['Wire-Cut Facing Bricks', 'Wienerberger', 'premium', 'bricks-blocks', 'Clay Bricks', 'Class 15', 'piece', 16, 'bricks', 'bricks', 2.8, 0.0022, 500, 'mc', 4.7, 'Size=230×110×75 mm;Standard=IS 1077;Compressive strength=15 N/mm²;Water absorption=<15%', 'bricks wire cut'],
  ['Solid Concrete Block 6 inch', 'Noyyal', 'value', 'bricks-blocks', 'Solid & Hollow Blocks', 'M5', 'piece', 42, 'blocks', 'blocks', 22, 0.012, 200, 'noyyal,siruvani', 4.3, 'Size=400×200×150 mm;Standard=IS 2185;Compressive strength=5 N/mm²', 'blocks solid concrete'],
  ['Hollow Concrete Block 8 inch', 'Noyyal', 'standard', 'bricks-blocks', 'Solid & Hollow Blocks', 'M5', 'piece', 52, 'blocks', 'blocks', 19, 0.016, 200, 'noyyal', 4.2, 'Size=400×200×200 mm;Standard=IS 2185;Compressive strength=5 N/mm²', 'blocks hollow concrete'],
  ['AAC Block 600×200×150 mm', 'Magicrete', 'premium', 'bricks-blocks', 'AAC Blocks', 'Grade 1', 'piece', 78, 'aac', '', 12, 0.018, 100, 'mc,kongu', 4.6, 'Size=600×200×150 mm;Standard=IS 2185 (Part 3);Density=551–650 kg/m³', 'aac blocks lightweight'],
  ['Washed M-Sand', 'Noyyal', 'standard', 'sand-aggregates', 'M-Sand', 'Zone II', 'tonne', 1150, 'sand', 'm-sand', 1000, 0.62, 5, 'noyyal,siruvani,kongu', 4.6, 'Grading=Zone II;Standard=IS 383;Fines (<75 micron)=<10%;Use=Concreting', 'm-sand sand manufactured'],
  ['M-Sand (per cubic feet)', 'Siruvani', 'value', 'sand-aggregates', 'M-Sand', 'Zone II', 'cft', 52, 'sand', '', 45, 0.0283, 100, 'siruvani', 4.2, 'Grading=Zone II;Standard=IS 383;1 unit=100 cu.ft;Use=Concreting', 'm-sand sand manufactured'],
  ['Double-Washed M-Sand', 'Robo Silicon', 'premium', 'sand-aggregates', 'M-Sand', 'Zone II', 'tonne', 1350, 'sand', 'm-sand', 1000, 0.62, 5, 'mc,noyyal', 4.7, 'Grading=Zone II;Standard=IS 383;Fines (<75 micron)=<8%;Use=Concreting', 'm-sand sand manufactured'],
  ['P-Sand for Plastering', 'Noyyal', 'standard', 'sand-aggregates', 'P-Sand', 'Zone IV', 'tonne', 1400, 'sand', 'p-sand', 1000, 0.62, 3, 'noyyal,siruvani', 4.5, 'Grading=Zone IV;Standard=IS 1542;Max particle=2.36 mm;Use=Plastering', 'p-sand sand plastering'],
  ['20 mm Blue Metal Aggregate', 'Noyyal', 'standard', 'sand-aggregates', 'Aggregates', '20 mm graded', 'tonne', 950, 'gravel', 'aggregate', 1000, 0.65, 5, 'noyyal,siruvani,mc', 4.5, 'Size=20 mm;Standard=IS 383;Crushing value=<25%;Use=RCC work', 'aggregate jelly blue metal stone'],
  ['40 mm Coarse Aggregate', 'Siruvani', 'value', 'sand-aggregates', 'Aggregates', '40 mm', 'tonne', 850, 'gravel', '', 1000, 0.65, 5, 'siruvani', 4.1, 'Size=40 mm;Standard=IS 383;Use=PCC & foundations', 'aggregate jelly stone'],
  ['Vitrified Floor Tiles 600×600', 'Kajaria', 'standard', 'tiles-stone', 'Floor Tiles', 'GVT Glossy', 'sqft', 62, 'tiles', 'floor-tiles', 2, 0.001, 100, 'marudham,mc', 4.6, 'Size=600×600 mm;Thickness=9 mm;Finish=Glossy;Box coverage=15.5 sq.ft', 'tiles vitrified flooring floor'],
  ['Double Charge Vitrified Tiles', 'Somany', 'value', 'tiles-stone', 'Floor Tiles', 'Double charge', 'sqft', 48, 'tiles', 'floor-tiles', 2, 0.001, 100, 'marudham', 4.3, 'Size=600×600 mm;Thickness=9 mm;Finish=Polished;Box coverage=15.5 sq.ft', 'tiles vitrified flooring floor'],
  ['Large Format Slab Tiles 800×1600', 'Kajaria', 'premium', 'tiles-stone', 'Floor Tiles', 'GVT Satin', 'sqft', 115, 'tiles', 'floor-tiles', 2.1, 0.001, 100, 'marudham', 4.8, 'Size=800×1600 mm;Thickness=9 mm;Finish=Satin;Box coverage=27.5 sq.ft', 'tiles vitrified flooring floor'],
  ['Ceramic Wall Tiles 300×450', 'Somany', 'standard', 'tiles-stone', 'Wall Tiles', 'First quality', 'sqft', 45, 'tiles', 'wall-tiles', 1.4, 0.0008, 50, 'marudham,mc', 4.4, 'Size=300×450 mm;Thickness=7 mm;Finish=Glossy;Use=Bathroom & kitchen', 'tiles wall bathroom ceramic'],
  ['Anti-Skid Bathroom Floor Tiles', 'Johnson', 'standard', 'tiles-stone', 'Floor Tiles', 'R11 anti-skid', 'sqft', 55, 'tiles', 'antiskid-tiles', 1.6, 0.0009, 30, 'marudham', 4.5, 'Size=300×300 mm;Thickness=8 mm;Finish=Matte anti-skid;Use=Wet areas', 'tiles bathroom anti skid'],
  ['Polished Granite Slab', 'Granite India', 'premium', 'tiles-stone', 'Granite & Stone', '18 mm polished', 'sqft', 210, 'granite', 'granite', 4.8, 0.0017, 20, 'marudham,mc', 4.7, 'Thickness=18 mm;Finish=Mirror polish;Origin=South India;Use=Countertops & stairs', 'granite stone countertop'],
  ['Asian Paints Royale Interior Emulsion', 'Asian Paints', 'premium', 'paints-coatings', 'Interior Paint', 'Luxury emulsion', 'litre', 520, 'paint', 'paint-int', 1.4, 0.0012, 4, 'velliangiri,mc', 4.8, 'Coverage=140–160 sq.ft/L (2 coats);Finish=Soft sheen;Drying=30 min touch dry', 'paint emulsion interior'],
  ['Berger Easy Clean Emulsion', 'Berger', 'standard', 'paints-coatings', 'Interior Paint', 'Premium emulsion', 'litre', 340, 'paint', 'paint-int', 1.4, 0.0012, 4, 'velliangiri', 4.5, 'Coverage=120–140 sq.ft/L (2 coats);Finish=Matt;Drying=30 min touch dry', 'paint emulsion interior'],
  ['Asian Paints Tractor Emulsion', 'Asian Paints', 'value', 'paints-coatings', 'Interior Paint', 'Economy emulsion', 'litre', 190, 'paint', 'paint-int', 1.4, 0.0012, 4, 'velliangiri,mc', 4.3, 'Coverage=100–120 sq.ft/L (2 coats);Finish=Matt;Drying=30 min touch dry', 'paint emulsion interior'],
  ['Apex Ultima Exterior Emulsion', 'Asian Paints', 'premium', 'paints-coatings', 'Exterior Paint', 'Weatherproof', 'litre', 480, 'paint', 'paint-ext', 1.4, 0.0012, 10, 'velliangiri,mc', 4.7, 'Coverage=55–65 sq.ft/L (2 coats);Finish=Sheen;Feature=Anti-algal', 'paint exterior weather'],
  ['Berger WeatherCoat Exterior', 'Berger', 'standard', 'paints-coatings', 'Exterior Paint', 'Weatherproof', 'litre', 360, 'paint', 'paint-ext', 1.4, 0.0012, 10, 'velliangiri', 4.4, 'Coverage=55–60 sq.ft/L (2 coats);Finish=Matt;Feature=Anti-fungal', 'paint exterior weather'],
  ['Birla White Wall Putty', 'Birla White', 'standard', 'paints-coatings', 'Primer & Putty', 'White cement based', 'bag', 880, 'cement', 'putty', 40, 0.03, 2, 'velliangiri,kongu', 4.6, 'Pack size=40 kg;Coverage=14–16 sq.ft/kg (2 coats);Base=White cement', 'putty wall primer'],
  ['Astral CPVC Pipe 1 inch (3 m)', 'Astral', 'premium', 'plumbing', 'Pipes & Fittings', 'SDR 11', 'piece', 640, 'pipes', 'cpvc', 1.2, 0.003, 5, 'marudham,mc', 4.7, 'Diameter=25 mm;Length=3 m;Class=SDR 11;Max temp=93 °C', 'pipes cpvc plumbing'],
  ['Ashirvad CPVC Pipe 1 inch (3 m)', 'Ashirvad', 'standard', 'plumbing', 'Pipes & Fittings', 'SDR 11', 'piece', 580, 'pipes', 'cpvc', 1.2, 0.003, 5, 'marudham,anbu', 4.5, 'Diameter=25 mm;Length=3 m;Class=SDR 11;Max temp=93 °C', 'pipes cpvc plumbing'],
  ['Supreme SWR PVC Pipe 110 mm', 'Supreme', 'value', 'plumbing', 'Pipes & Fittings', 'Type B', 'piece', 720, 'pipes', 'swr', 4, 0.03, 2, 'anbu,marudham', 4.3, 'Diameter=110 mm;Length=3 m;Standard=IS 13592;Use=Drainage', 'pipes pvc drainage swr'],
  ['Wall-Hung Toilet with Soft Close', 'Jaquar', 'premium', 'plumbing', 'Sanitaryware', 'Rimless', 'piece', 14500, 'toilet', 'toilet', 28, 0.15, 1, 'marudham', 4.7, 'Mount=Wall hung;Trap=P-trap;Material=Vitreous china', 'toilet sanitaryware bathroom'],
  ['One-Piece Floor Mounted Toilet', 'Cera', 'standard', 'plumbing', 'Sanitaryware', 'S-trap 300 mm', 'piece', 8900, 'toilet', 'toilet', 38, 0.25, 1, 'marudham,mc', 4.5, 'Mount=Floor;Trap=S-trap 300 mm;Material=Vitreous china', 'toilet sanitaryware bathroom'],
  ['European Water Closet', 'Parryware', 'value', 'plumbing', 'Sanitaryware', 'S-trap 220 mm', 'piece', 4200, 'toilet', 'toilet', 18, 0.15, 1, 'marudham', 4.2, 'Mount=Floor;Trap=S-trap 220 mm;Material=Vitreous china', 'toilet sanitaryware bathroom'],
  ['Chrome Pillar Tap', 'Hindware', 'standard', 'plumbing', 'Taps & Showers', 'Quarter turn', 'piece', 1650, 'tap', 'tap', 0.8, 0.002, 1, 'marudham,anbu', 4.4, 'Material=Brass;Finish=Chrome;Inlet=15 mm', 'tap bathroom fittings'],
  ['Overhead Rain Shower 200 mm', 'Jaquar', 'premium', 'plumbing', 'Taps & Showers', 'Stainless steel', 'piece', 3200, 'tap', 'shower', 1, 0.004, 1, 'marudham', 4.6, 'Size=200 mm;Material=SS 304;Finish=Chrome', 'shower bathroom fittings'],
  ['Finolex FR Wire 2.5 sq mm (90 m)', 'Finolex', 'standard', 'electrical', 'Wires & Cables', 'FR PVC 1100 V', 'coil', 3150, 'wire', 'wire', 3.2, 0.006, 1, 'anbu,mc', 4.7, 'Size=2.5 sq mm;Length=90 m;Conductor=Copper;Standard=IS 694', 'wires electrical copper'],
  ['Polycab FRLS Wire 2.5 sq mm (90 m)', 'Polycab', 'premium', 'electrical', 'Wires & Cables', 'FRLS 1100 V', 'coil', 3450, 'wire', 'wire', 3.2, 0.006, 1, 'anbu', 4.7, 'Size=2.5 sq mm;Length=90 m;Conductor=Copper;Standard=IS 694', 'wires electrical copper'],
  ['Havells Life Line Wire 1.5 sq mm (90 m)', 'Havells', 'standard', 'electrical', 'Wires & Cables', 'HRFR 1100 V', 'coil', 2150, 'wire', 'wire-light', 2.1, 0.005, 1, 'anbu,mc', 4.6, 'Size=1.5 sq mm;Length=90 m;Conductor=Copper;Standard=IS 694', 'wires electrical copper'],
  ['Anchor Roma 6A Modular Switch (Box of 20)', 'Anchor', 'standard', 'electrical', 'Switches & Sockets', '6A 240V', 'box', 760, 'breaker', 'switch', 0.6, 0.003, 1, 'anbu,mc', 4.4, 'Rating=6 A;Pack=20 switches;Standard=IS 3854', 'switch modular electrical'],
  ['Legrand 32A DP MCB', 'Legrand', 'premium', 'electrical', 'MCB & Distribution', 'C curve 10 kA', 'piece', 980, 'breaker', 'mcb', 0.25, 0.0005, 1, 'anbu', 4.7, 'Rating=32 A;Poles=2;Breaking capacity=10 kA;Standard=IS/IEC 60898', 'mcb breaker electrical'],
  ['8-Way Distribution Board', 'Havells', 'standard', 'electrical', 'MCB & Distribution', 'SPN double door', 'piece', 2400, 'breaker', 'db', 3.5, 0.015, 1, 'anbu,mc', 4.5, 'Ways=8;Type=SPN;Protection=IP43', 'distribution board db electrical'],
  ['Dr. Fixit LW+ Waterproofing (5 L)', 'Dr. Fixit', 'standard', 'construction-chemicals', 'Waterproofing', 'Integral liquid', 'piece', 1050, 'chem', 'waterproof', 5.5, 0.007, 1, 'mc,kongu,velliangiri', 4.7, 'Pack size=5 L;Dosage=200 ml per 50 kg cement;Standard=IS 2645', 'waterproofing chemical'],
  ['Dr. Fixit Pidifin 2K (15 kg)', 'Dr. Fixit', 'premium', 'construction-chemicals', 'Waterproofing', '2-part cementitious', 'bucket', 2350, 'chem', 'waterproof-coat', 15, 0.015, 1, 'velliangiri,mc', 4.6, 'Pack size=15 kg;Coverage=~70 sq.ft (2 coats);Use=Bathrooms & terraces', 'waterproofing bathroom terrace coating'],
  ['Fosroc Brushbond RFX (20 kg)', 'Fosroc', 'standard', 'construction-chemicals', 'Waterproofing', 'Elastomeric coating', 'bucket', 2900, 'chem', 'waterproof-coat', 20, 0.02, 1, 'kongu', 4.5, 'Pack size=20 kg;Coverage=~100 sq.ft (2 coats);Use=Bathrooms & tanks', 'waterproofing bathroom coating'],
  ['Roff Tile Adhesive T01 (20 kg)', 'Roff', 'standard', 'construction-chemicals', 'Tile Adhesives & Grout', 'Type 1', 'bag', 480, 'chem', 'adhesive', 20, 0.015, 2, 'marudham,mc', 4.5, 'Pack size=20 kg;Coverage=~50 sq.ft;Standard=IS 15477', 'tile adhesive'],
  ['Epoxy Tile Grout (5 kg)', 'MYK Laticrete', 'premium', 'construction-chemicals', 'Tile Adhesives & Grout', 'Stain-free epoxy', 'bucket', 3400, 'chem', 'grout', 5, 0.005, 1, 'marudham', 4.7, 'Pack size=5 kg;Type=3-component epoxy;Use=Wet areas', 'grout epoxy tile'],
  ['Bosch GSB 600 Impact Drill', 'Bosch', 'premium', 'tools-hardware', 'Power Tools', '600 W', 'piece', 4600, 'tools', '', 1.8, 0.01, 1, 'anbu,mc', 4.7, 'Power=600 W;Chuck=13 mm;Speed=0–3000 rpm', 'drill tools power'],
  ['Mason Trowel & Float Set', 'Taparia', 'standard', 'tools-hardware', 'Hand Tools', 'Carbon steel', 'box', 650, 'tools', '', 1.2, 0.006, 1, 'anbu', 4.3, 'Contents=3 trowels, 1 float;Material=Carbon steel', 'trowel tools mason'],
  ['Industrial Safety Helmet', 'Karam', 'standard', 'tools-hardware', 'Safety Gear', 'IS 2925', 'piece', 320, 'tools', '', 0.4, 0.01, 5, 'anbu,mc', 4.5, 'Material=HDPE;Standard=IS 2925;Harness=Ratchet', 'helmet safety'],
];

const GST: Record<string, number> = { 'bricks-blocks': 12, 'sand-aggregates': 5 };
const USE: Record<string, string> = {
  cement: 'Suitable for residential and commercial concrete, masonry and plastering work. Store in a dry place off the floor.',
  'tmt-steel': 'Supplied with a mill test certificate. Confirm grade and bar diameters against your structural drawings.',
  'bricks-blocks': 'Uniformly sized masonry units for load-bearing and partition walls.',
  'sand-aggregates': 'Sourced from licensed quarries around Coimbatore and delivered by tipper.',
  'tiles-stone': 'Order about 10% extra to allow for cutting and future replacements.',
  'paints-coatings': 'Apply over a clean, primed surface. Shades can be confirmed with the supplier.',
  plumbing: 'Designed for dependable everyday performance in homes and apartments.',
  electrical: 'For safe domestic wiring. Installation should be carried out by a licensed electrician.',
  'construction-chemicals': 'Follow the manufacturer’s technical data sheet for surface preparation and dosage.',
  'tools-hardware': 'Built for daily use on construction sites.',
};
const ALT: Record<string, string> = { cement: 'hero', rebar: 'steel', steel: 'rebar', bricks: 'hero', blocks: 'aac', aac: 'blocks', sand: 'gravel', gravel: 'sand', tiles: 'granite', granite: 'tiles', paint: 'plan', pipes: 'tap', tap: 'toilet', toilet: 'tap', wire: 'breaker', breaker: 'wire', chem: 'mixer', tools: 'hero', mixer: 'cement' };

export const brands: Brand[] = [...new Map(R.map(r => [r[1], r[2]])).entries()].map(([name, tier]) => ({ ...stamp(slugify(name)), name, tier }));
const TREND = new Set([0, 8, 15, 21, 27, 33, 39, 47, 53, 32]);
const nice = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 4) / 4);

export const products: Product[] = R.map((r, i) => {
  const [name, brand, , categoryId, sub, grade, unit, , image, key, weightKg, volumeM3, , , rating, specs, kw] = r;
  const sp = Object.fromEntries(specs.split(';').map(s => s.split('=') as [string, string]));
  const at = new Date(Date.parse(T0) + i * 3600e3 * 7).toISOString();
  return {
    ...stamp(`p${i + 1}`, at), slug: slugify(name), name, brand, categoryId, subcategoryId: slugify(sub), grade,
    description: `${name} from ${brand} (${grade}). ${USE[categoryId]}`, specs: sp,
    certifications: sp.Standard ? [`Conforms to ${sp.Standard}`, 'Manufacturer test certificate'] : ['Manufacturer test certificate', 'Supplier quality check'],
    images: [img(image), img(`${image}-2`), img(ALT[image])], unit, weightKg, volumeM3, gstRate: GST[categoryId] ?? 18,
    rating, reviewCount: 40 + ((i * 137) % 900), tag: i === 0 ? 'Best Seller' : i === 8 ? 'Top Rated' : i === 21 ? 'Popular' : undefined,
    trending: TREND.has(i), active: true, keywords: kw.split(' '), materialKey: key || undefined,
  };
});

export const offers: Offer[] = R.flatMap((r, i) => {
  const price = r[7], moq = r[12];
  const t1 = moq >= 100 ? moq * 3 : moq >= 5 ? moq * 10 : 10;
  return r[13].split(',').map((supplierId, j) => {
    const p = nice(price * (1 + j * 0.025));
    const stock = i === 14 ? 0 : i === 5 || i === 43 ? Math.max(moq, 12) : moq >= 100 ? moq * 60 : moq >= 5 ? 1500 : 120;
    return {
      ...stamp(`o${i + 1}-${supplierId}`), productId: `p${i + 1}`, supplierId, price: p, stock, minOrderQty: moq,
      lowStockThreshold: Math.max(10, moq * 2), active: true,
      bulkTiers: [{ minQty: t1, price: nice(p * 0.97) }, { minQty: t1 * 3, price: nice(p * 0.94) }],
    };
  });
});
