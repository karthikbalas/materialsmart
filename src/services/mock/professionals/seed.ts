/**
 * DEMONSTRATION DATA. Every contractor, project, customer and review below is fictional, and the photographs are
 * stock images. All contractors carry `demo: true`, which the UI shows as a "Demo profile" label.
 */
import {
  type ConstructionProject, type Contractor, type ContractorDocument, type CustomerReview, type ProSnapshot, type ProjectVerification, type VerificationStage, type WorkCategory,
} from '@shared/professionals';
import { stateOf } from '@shared/professionals';

const L = 1e5;
type Area = string | [string, string];
interface Seed {
  id: string; name: string; owner: string; user?: string; since: number; team: number; city: string; pin: string; budget: [number, number]; cover: string; about: string;
  specs: [WorkCategory, string[]][]; areas: Area[]; status?: Contractor['status']; sponsored?: boolean; phone?: boolean; type?: Contractor['businessType'];
}
const CONTRACTORS: Seed[] = [
  { id: 'ramesh', name: 'Ramesh Constructions', owner: 'Ramesh Builders', user: 'contractor', since: 2008, team: 42, city: 'Coimbatore', pin: '641004', budget: [15 * L, 300 * L], cover: 'villa-4', phone: true,
    about: 'Family-run builders delivering independent houses and small commercial buildings across Coimbatore. One site engineer stays with each project from excavation to handover, with weekly progress photographs.',
    specs: [['residential', ['Turnkey construction', 'Structural work', 'Approvals']], ['commercial', ['Office build', 'Project management']]], areas: ['Coimbatore', 'Tiruppur'] },
  { id: 'nest', name: 'Nilgiri Nest Builders', owner: 'Divya Krishnan', since: 2012, team: 28, city: 'Coimbatore', pin: '641002', budget: [20 * L, 200 * L], cover: 'villa-2', sponsored: true, type: 'llp',
    about: 'Climate-aware homes designed for western Tamil Nadu: shaded courtyards, cross ventilation and rainwater harvesting as standard. Fixed-price contracts with stage payments.',
    specs: [['residential', ['Turnkey construction', 'Architecture & plans', 'Approvals']]], areas: ['Coimbatore', 'Erode', 'Salem'] },
  { id: 'loft', name: 'Kovai Loft Interiors', owner: 'Harini Subramaniam', since: 2016, team: 19, city: 'Coimbatore', pin: '641012', budget: [3 * L, 40 * L], cover: 'living-2', phone: true,
    about: 'Full-home interiors and modular kitchens made in our own joinery workshop. You approve 3D views and a material board before any cutting starts.',
    specs: [['interior', ['Interior design', 'Modular kitchens', 'False ceiling', 'Custom furniture']]], areas: [['Coimbatore', 'R.S. Puram'], ['Coimbatore', 'Gandhipuram'], ['Coimbatore', 'Peelamedu'], ['Coimbatore', 'Saravanampatti']] },
  { id: 'anai', name: 'Anaimalai Renovations', owner: 'Prakash Muthusamy', since: 2005, team: 24, city: 'Coimbatore', pin: '641005', budget: [2 * L, 60 * L], cover: 'facade-1',
    about: 'Extensions, structural repair and waterproofing for occupied homes. We plan work in phases so families can keep living in the house.',
    specs: [['renovation', ['Structural repair', 'Waterproofing', 'Floor additions', 'Façade work']], ['residential', ['Structural work']]], areas: ['Coimbatore', 'Tiruppur', 'Erode'] },
  { id: 'bay', name: 'Bay & Beam Projects', owner: 'Farhan Ali', since: 2003, team: 110, city: 'Chennai', pin: '600001', budget: [80 * L, 2500 * L], cover: 'apartment-2', type: 'private_limited',
    about: 'Mid-rise apartments, offices and clinics in and around Chennai. In-house structural, MEP and safety teams with third-party cube testing on every pour.',
    specs: [['commercial', ['Office build', 'Industrial sheds', 'Project management']], ['residential', ['Turnkey construction', 'Structural work']]], areas: ['Chennai', 'Puducherry'] },
  { id: 'cubbon', name: 'Cubbon Craft Homes', owner: 'Meghana Rao', since: 2014, team: 36, city: 'Bengaluru', pin: '560001', budget: [40 * L, 500 * L], cover: 'villa-1', sponsored: true, type: 'private_limited',
    about: 'Contemporary villas and duplex homes with architecture, construction and interiors under one contract. Clients follow daily logs and spending online.',
    specs: [['residential', ['Turnkey construction', 'Architecture & plans']], ['interior', ['Interior design', 'Custom furniture']]], areas: ['Bengaluru', 'Mysuru'] },
  { id: 'deccan', name: 'Deccan Slate Projects', owner: 'Vikram Reddy', since: 2010, team: 85, city: 'Hyderabad', pin: '500001', budget: [50 * L, 1500 * L], cover: 'office-2', type: 'private_limited',
    about: 'Workplaces, warehouses and retail fit-outs delivered around business hours. Night and weekend crews available for live sites.',
    specs: [['commercial', ['Office build', 'Industrial sheds', 'Retail fit-out']]], areas: ['Hyderabad', 'Vijayawada'] },
  { id: 'sahya', name: 'Sahyadri Space Studio', owner: 'Aditi Kulkarni', since: 2018, team: 14, city: 'Pune', pin: '411001', budget: [4 * L, 80 * L], cover: 'living-1',
    about: 'A small design-and-build studio for apartment makeovers, cafés and boutique offices. We take on a limited number of projects each quarter.',
    specs: [['interior', ['Interior design', 'Custom furniture', 'False ceiling']], ['renovation', ['Structural repair']]], areas: ['Pune', 'Mumbai'] },
  { id: 'periyar', name: 'Periyar Backwater Homes', owner: 'Joseph Mathew', since: 2001, team: 31, city: 'Kochi', pin: '682001', budget: [25 * L, 400 * L], cover: 'villa-3', type: 'partnership',
    about: 'Homes built for coastal weather, with raised plinths, treated steel and sloped roofs. Specialists in waterlogged and narrow-access sites.',
    specs: [['residential', ['Turnkey construction', 'Structural work', 'Approvals']], ['renovation', ['Waterproofing', 'Restoration']]], areas: ['Kochi', 'Kozhikode', 'Thiruvananthapuram'] },
  { id: 'irfan', name: 'Irfan Infra', owner: 'Mohammed Irfan', user: 'buyer3', since: 2019, team: 16, city: 'Coimbatore', pin: '641005', budget: [10 * L, 120 * L], cover: 'block-1', status: 'pending',
    about: 'Civil contractor for small commercial buildings, compound walls and site development in Coimbatore and Tiruppur.',
    specs: [['commercial', ['Industrial sheds', 'Project management']]], areas: ['Coimbatore', 'Tiruppur'] },
];

type P = {
  id: string; c: string; title: string; cat: WorkCategory; type: string; loc: string; city: string; sqft: number; floors: number; cost: number; months: number; ago: number; photos: string[]; about: string;
  mats?: [string, string, boolean?][]; stage?: VerificationStage; noLocality?: boolean; user?: string; code?: string; customer?: [string, string];
};
const PROJECTS: P[] = [
  { id: 'cp1', c: 'ramesh', title: 'Courtyard house for a family of five', cat: 'residential', type: 'Independent house', loc: 'Saravanampatti', city: 'Coimbatore', sqft: 2150, floors: 2, cost: 52 * L, months: 11, ago: 60, photos: ['villa-4', 'plan-1', 'living-2'], user: 'customer', customer: ['Priya Venkatesh', '9000000001'],
    about: 'RCC framed G+1 house around an open courtyard, with a separate entrance for the first floor. Foundation depth was revised after a soil test.', mats: [['Cement', 'Dalmia OPC 53', true], ['TMT steel', 'Fe 550D', true], ['Bricks', 'Wire-cut clay bricks', true], ['Tiles', 'Client supplied']] },
  { id: 'cp2', c: 'ramesh', title: 'Two-storey office for a textile exporter', cat: 'commercial', type: 'Office', loc: 'Peelamedu', city: 'Coimbatore', sqft: 6400, floors: 2, cost: 145 * L, months: 13, ago: 210, photos: ['office-1', 'office-2'], user: 'buyer2', customer: ['Anitha Raj', '9000000007'],
    about: 'Column-free workspace with a glazed north face and a rooftop solar-ready slab. Handed over in two phases so the client could move in early.', mats: [['Cement', 'UltraTech PPC', true], ['AAC blocks', '', true]] },
  { id: 'cp3', c: 'ramesh', title: 'Compact duplex on a 3-cent plot', cat: 'residential', type: 'Duplex', loc: 'Ganapathy', city: 'Coimbatore', sqft: 1480, floors: 2, cost: 34 * L, months: 9, ago: 420, photos: ['villa-5', 'bath-1'], user: 'demo-rev-1', about: 'Narrow-plot duplex with a stilt car park, skylit staircase and split-level living room.', mats: [['Cement', 'Ramco PPC', true]] },
  { id: 'cp4', c: 'nest', title: 'Shaded villa with rainwater harvesting', cat: 'residential', type: 'Villa', loc: 'Vadavalli', city: 'Coimbatore', sqft: 3200, floors: 2, cost: 96 * L, months: 14, ago: 130, photos: ['villa-2', 'living-1', 'kitchen-1'], user: 'demo-rev-2', about: 'Deep overhangs and a west-facing screen wall keep the living areas cool. All roof runoff goes to a 20,000-litre sump.', mats: [['Cement', 'UltraTech OPC 53', true], ['Steel', 'Fe 550D', true]] },
  { id: 'cp5', c: 'nest', title: 'Farmhouse with clay-tile roof', cat: 'residential', type: 'Independent house', loc: 'Perundurai', city: 'Erode', sqft: 1900, floors: 1, cost: 41 * L, months: 8, ago: 330, photos: ['villa-3'], user: 'demo-rev-3', noLocality: true, about: 'Single-storey home on black cotton soil with an under-reamed pile foundation and a reclaimed-tile roof.' },
  { id: 'cp6', c: 'loft', title: 'Warm minimal 3BHK interior', cat: 'interior', type: 'Full home interior', loc: 'R.S. Puram', city: 'Coimbatore', sqft: 1650, floors: 1, cost: 18 * L, months: 3, ago: 45, photos: ['living-2', 'kitchen-1', 'living-1'], user: 'demo-rev-4', about: 'Oak veneer storage, a concealed utility and layered lighting for a family apartment. Completed while the family stayed nearby.', mats: [['Plywood', 'BWP grade', true], ['Paint', 'Low-VOC emulsion', true]] },
  { id: 'cp7', c: 'loft', title: 'Handle-less modular kitchen', cat: 'interior', type: 'Modular kitchen', loc: 'Gandhipuram', city: 'Coimbatore', sqft: 140, floors: 1, cost: 5.2 * L, months: 1, ago: 95, photos: ['kitchen-1'], user: 'demo-rev-5', about: 'L-shaped kitchen with quartz counters, tall pantry and a marine-ply carcass.' },
  { id: 'cp8', c: 'anai', title: 'Façade upgrade and first-floor extension', cat: 'renovation', type: 'Extension', loc: 'Singanallur', city: 'Coimbatore', sqft: 980, floors: 2, cost: 22 * L, months: 5, ago: 75, photos: ['facade-1', 'block-1'], user: 'demo-rev-6', about: 'Added two bedrooms over an existing ground floor after a rebound hammer and core test. New timber-look façade with concealed drainage.', mats: [['Waterproofing', 'Polymer-modified', true]] },
  { id: 'cp9', c: 'anai', title: 'Bathroom remodel with full re-waterproofing', cat: 'renovation', type: 'Home renovation', loc: 'Avinashi Road', city: 'Tiruppur', sqft: 95, floors: 1, cost: 2.8 * L, months: 1, ago: 160, photos: ['bath-1'], user: 'demo-rev-7', about: 'Leak traced to a failed floor trap. Stripped to slab, re-waterproofed, flood tested for 48 hours and retiled.' },
  { id: 'cp10', c: 'bay', title: 'Stilt + 5 apartment building, 20 homes', cat: 'residential', type: 'Apartment building', loc: 'Velachery', city: 'Chennai', sqft: 28500, floors: 6, cost: 780 * L, months: 22, ago: 180, photos: ['apartment-2', 'apartment-1'], user: 'demo-rev-8', about: 'Twenty two-bedroom homes with a pile foundation, STP and full power backup. Completed two weeks ahead of the RERA date.', mats: [['Ready-mix concrete', 'M30', true], ['TMT steel', 'Fe 550D CRS', true]] },
  { id: 'cp11', c: 'bay', title: 'Diagnostic centre with shielded rooms', cat: 'commercial', type: 'Clinic', loc: 'Anna Nagar', city: 'Chennai', sqft: 7200, floors: 3, cost: 260 * L, months: 12, ago: 400, photos: ['block-1', 'office-1'], user: 'demo-rev-9', about: 'Three-storey clinic with lead-lined imaging rooms and separate patient and service circulation.' },
  { id: 'cp12', c: 'cubbon', title: 'White villa with lap pool', cat: 'residential', type: 'Villa', loc: 'Whitefield', city: 'Bengaluru', sqft: 4600, floors: 2, cost: 285 * L, months: 16, ago: 90, photos: ['villa-1', 'villa-5', 'living-1'], user: 'demo-rev-10', about: 'Four-bedroom villa with a cantilevered terrace, 15-metre pool and integrated interiors.', mats: [['Windows', 'uPVC, double glazed', true], ['Cement', 'UltraTech OPC 53', true]] },
  { id: 'cp13', c: 'cubbon', title: 'Duplex on a sloping site', cat: 'residential', type: 'Duplex', loc: 'Vijayanagar', city: 'Mysuru', sqft: 2700, floors: 2, cost: 118 * L, months: 12, ago: 290, photos: ['villa-2', 'living-2'], user: 'demo-rev-11', noLocality: true, about: 'Split-level duplex that follows a 2.4-metre slope and avoids most of the retaining wall in the original design.' },
  { id: 'cp14', c: 'deccan', title: '180-seat technology workplace', cat: 'commercial', type: 'Office', loc: 'Madhapur', city: 'Hyderabad', sqft: 14500, floors: 1, cost: 410 * L, months: 6, ago: 110, photos: ['office-2', 'office-1'], user: 'demo-rev-12', about: 'Exposed services, acoustic baffles and a training room for 60. Built with night shifts in an occupied tower.' },
  { id: 'cp15', c: 'deccan', title: 'Pre-engineered distribution warehouse', cat: 'commercial', type: 'Warehouse', loc: 'Gannavaram', city: 'Vijayawada', sqft: 52000, floors: 1, cost: 940 * L, months: 9, ago: 250, photos: ['warehouse-1'], user: 'demo-rev-13', about: 'Clear-span steel structure with laser-screeded FM2 floor, eight docks and an ESFR sprinkler system.' },
  { id: 'cp16', c: 'sahya', title: 'Neighbourhood café with planted walls', cat: 'interior', type: 'Office interior', loc: 'Koregaon Park', city: 'Pune', sqft: 1200, floors: 1, cost: 26 * L, months: 3, ago: 70, photos: ['cafe-1'], user: 'demo-rev-14', about: 'Fifty-cover café with an open bar, reclaimed-wood ceiling and hidden acoustic panels.' },
  { id: 'cp17', c: 'sahya', title: 'Sunlit apartment makeover', cat: 'interior', type: 'Full home interior', loc: 'Bandra', city: 'Mumbai', sqft: 980, floors: 1, cost: 21 * L, months: 4, ago: 200, photos: ['living-1', 'bath-1'], user: 'demo-rev-15', noLocality: true, about: 'Opened the kitchen to the living room after a structural check and rebuilt both bathrooms.' },
  { id: 'cp18', c: 'periyar', title: 'Raised-plinth family home', cat: 'residential', type: 'Independent house', loc: 'Aluva', city: 'Kochi', sqft: 2900, floors: 2, cost: 88 * L, months: 13, ago: 150, photos: ['villa-3', 'kitchen-1'], user: 'demo-rev-16', about: 'Built 1.2 metres above the 2018 flood line with a ventilated plinth and epoxy-coated reinforcement.', mats: [['TMT steel', 'Epoxy coated', true]] },
  { id: 'cp19', c: 'loft', title: 'Study and guest-room joinery', cat: 'interior', type: 'Full home interior', loc: 'Peelamedu', city: 'Coimbatore', sqft: 320, floors: 1, cost: 4.1 * L, months: 2, ago: 25, photos: ['living-2'], code: 'DEMK2345AB', about: 'Fold-away guest bed, study wall and window seat for a compact two-bedroom flat.' },
  // In the verification pipeline: visible to the contractor and the verification team only.
  { id: 'cp20', c: 'ramesh', title: 'Independent house with home clinic', cat: 'residential', type: 'Independent house', loc: 'Vadavalli', city: 'Coimbatore', sqft: 2400, floors: 2, cost: 61 * L, months: 12, ago: 20, photos: ['villa-5', 'plan-1'], stage: 'site_verification_pending', about: 'Ground-floor consulting room with a separate entrance and a family home above.', mats: [['Cement', 'Dalmia OPC 53'], ['TMT steel', 'Fe 550D']] },
  { id: 'cp21', c: 'ramesh', title: 'Showroom frontage and mezzanine', cat: 'commercial', type: 'Retail', loc: 'Gandhipuram', city: 'Coimbatore', sqft: 1800, floors: 1, cost: 28 * L, months: 4, ago: 35, photos: ['office-1'], stage: 'customer_contact_pending', about: 'New glass frontage and a steel mezzanine built above a trading showroom.' },
  { id: 'cp22', c: 'ramesh', title: 'Rental homes, three units', cat: 'residential', type: 'Apartment building', loc: 'Sulur', city: 'Coimbatore', sqft: 2600, floors: 3, cost: 58 * L, months: 10, ago: 15, photos: ['apartment-1'], stage: 'submitted', about: 'Three single-bedroom rental homes stacked on a corner plot with shared parking.' },
  { id: 'cp23', c: 'ramesh', title: 'Terrace room addition', cat: 'renovation', type: 'Extension', loc: 'Singanallur', city: 'Coimbatore', sqft: 420, floors: 1, cost: 9 * L, months: 3, ago: 300, photos: ['facade-1'], stage: 'rejected', about: 'Single room and open deck added on an existing terrace slab.' },
  { id: 'cp24', c: 'irfan', title: 'Workshop shed with mezzanine office', cat: 'commercial', type: 'Warehouse', loc: 'Singanallur', city: 'Coimbatore', sqft: 5200, floors: 1, cost: 74 * L, months: 6, ago: 50, photos: ['warehouse-1'], stage: 'documentation_review', about: 'Steel portal-frame shed with a 40-tonne floor rating and a mezzanine office.' },
];

type R = [project: string, days: number, scores: [number, number, number, number, number], named: string | null, text: string, reply?: string];
const REVIEWS: R[] = [
  ['cp2', 150, [5, 4, 4, 5, 4], 'Anitha R.', 'The first phase was ready on the promised date and the second slipped by about two weeks. Finishing quality is very good and the site engineer answered every question.', 'Thank you. The delay came from the glazing supplier, and we now order façade glass earlier in the schedule.'],
  ['cp3', 380, [4, 3, 3, 4, 4], null, 'Solid construction on a difficult plot. The final cost was about 8% over the quotation because of extra plumbing, which we agreed in writing.'],
  ['cp4', 100, [5, 5, 4, 5, 5], 'Karthik S.', 'They explained every drawing before starting. The house stays noticeably cool in April. Weekly cost sheets made the budget easy to follow.'],
  ['cp5', 300, [5, 4, 5, 5, 4], null, 'Careful with the foundation and honest about what we could save on. We would use them again for the compound wall.'],
  ['cp6', 30, [5, 5, 5, 5, 5], 'Lakshmi N.', 'The 3D views matched the finished rooms almost exactly. Two shutters needed adjusting after a month and they came the next day.'],
  ['cp7', 80, [4, 4, 5, 4, 4], null, 'Good value kitchen, installed in four days. The chimney ducting needed a second visit.'],
  ['cp8', 50, [5, 4, 4, 4, 5], 'Senthil V.', 'We lived in the house throughout. Dust control was better than expected and the crew cleaned up every evening.'],
  ['cp9', 140, [4, 5, 4, 4, 5], null, 'They found the real cause of a leak two other contractors had only patched. No dampness since.'],
  ['cp10', 150, [4, 5, 4, 4, 3], 'Block Owners Association', 'Structure and services are good and handover was early. Snag closure in a few flats took longer than it should have.', 'All open snags were closed in March and we have added a dedicated handover team.'],
  ['cp11', 360, [5, 4, 4, 5, 4], null, 'Technically strong team that worked well with our equipment vendor. Documentation for approvals was complete.'],
  ['cp12', 60, [5, 4, 3, 5, 5], 'Nikhil P.', 'Beautiful finish and very responsive. Pool equipment cost more than first estimated, so ask for that quotation early.'],
  ['cp13', 250, [5, 5, 4, 5, 4], null, 'Their redesign for the slope saved us a large retaining wall. Daily site logs were genuinely useful.'],
  ['cp14', 85, [4, 5, 5, 4, 4], 'Facilities team', 'Night shifts were well managed and no working day was lost. Minor paint touch-ups were completed within a week.'],
  ['cp15', 220, [5, 4, 4, 4, 4], null, 'Floor flatness was tested and certified. Steel delivery delayed the start by ten days, but most of it was recovered.'],
  ['cp16', 40, [5, 4, 4, 5, 5], 'Rhea D.', 'They understood the character we wanted and sourced excellent reclaimed wood. The opening moved by one week.'],
  ['cp17', 170, [4, 3, 4, 4, 4], null, 'Lovely result in a small space. Society working hours slowed the job and that should have been planned for.'],
  ['cp18', 120, [5, 4, 5, 5, 5], 'Thomas K.', 'They designed for flood levels without us asking. Clear stage payments and no surprises.'],
];

export function buildProSeed(now = Date.now()): ProSnapshot {
  const ago = (d: number) => new Date(now - d * 86400e3).toISOString();
  const day = (d: number) => ago(d).slice(0, 10);
  const st = (id: string, d: number) => ({ id, createdAt: ago(d), updatedAt: ago(d) });
  const img = (n: string) => `/images/pros/${n}.jpg`;
  const projects = PROJECTS.map((p, i): ConstructionProject => {
    const stage = p.stage ?? 'verified', done = stage === 'verified';
    const [customerName, customerPhone] = p.customer ?? [`Demo Customer ${i + 1}`, `98000000${String(10 + i)}`];
    return {
      ...st(p.id, Math.max(4, p.ago - 12)), contractorId: p.c, title: p.title, description: p.about, category: p.cat, projectType: p.type, city: p.city, state: stateOf(p.city), locality: p.loc,
      builtUpSqft: p.sqft, floors: p.floors, approxCost: p.cost, durationMonths: p.months, completedOn: day(p.ago), materials: (p.mats ?? []).map(([name, brand, ok]) => ({ name, brand, verified: done && !!ok })),
      stage, verifiedAt: done ? ago(Math.max(2, p.ago - 20)) : null, siteAddress: `Demo site ${i + 1}, ${p.loc}`, customerName, customerPhone, customerEmail: '', customerUserId: p.user ?? null, inviteCode: p.code ?? '',
      consentPublish: done, consentLocality: done && !p.noLocality,
    };
  });
  // Belongs to the review waiting for moderation below.
  projects.push({ ...projects.find(p => p.id === 'cp19')!, id: 'cp25', title: 'Two-bedroom wardrobe and TV unit package', description: 'Floor-to-ceiling wardrobes in two bedrooms and a wall-hung TV unit in the living room.', approxCost: 3.4 * L, completedOn: day(120), createdAt: ago(100), updatedAt: ago(100), verifiedAt: ago(95), customerUserId: 'demo-rev-17', inviteCode: '', customerName: 'Demo Customer 25', customerPhone: '9800000040', siteAddress: 'Demo site 25, Peelamedu' });
  const log = (id: string, projectId: string, d: number, o: Partial<ProjectVerification>): ProjectVerification => ({ ...st(id, d), projectId, kind: 'stage', from: null, stage: 'submitted', note: '', contractorNote: '', evidence: [], call: null, actorId: 'ops', actorName: 'Kavya (Operations)', ...o });
  const ORDER: VerificationStage[] = ['submitted', 'documentation_review', 'customer_contact_pending', 'site_verification_pending', 'verified'];
  const logs = projects.flatMap(p => {
    const d = (Date.now() - Date.parse(p.createdAt)) / 86400e3 - (Date.now() - now) / 86400e3, name = p.contractorId, out: ProjectVerification[] = [];
    const reached = p.stage === 'rejected' ? 2 : ORDER.indexOf(p.stage);
    for (let i = 0; i <= reached; i++) out.push(log(`pv-${p.id}-${i}`, p.id, d - i * 0.6, { from: i ? ORDER[i - 1] : null, stage: ORDER[i], ...(i === 0 && { actorId: name, actorName: 'Contractor', contractorNote: 'Submitted for verification' }) }));
    if (reached >= 3) out.push(log(`pv-${p.id}-call`, p.id, d - 1.5, { kind: 'call', stage: 'customer_contact_pending', note: 'Customer confirmed the contractor, dates and scope. Read the publication statement aloud.', call: { outcome: 'confirmed', spokeTo: p.customerName, consentPublish: true, consentLocality: p.stage !== 'verified' || p.consentLocality } }));
    if (reached >= 4) out.push(log(`pv-${p.id}-site`, p.id, d - 2.1, { kind: 'site_visit', stage: 'site_verification_pending', note: 'Building matches the submitted photographs and floor count.', evidence: [{ name: 'site-check.jpg', url: img('plan-1') }] }));
    if (p.id === 'cp21') out.push(log('pv-cp21-na', p.id, 1, { kind: 'call', stage: p.stage, note: 'No answer. Try again after 6 pm.', call: { outcome: 'no_answer', spokeTo: '', consentPublish: false, consentLocality: false } }));
    if (p.stage === 'rejected') out.push(log(`pv-${p.id}-rej`, p.id, d - 3, { from: 'customer_contact_pending', stage: 'rejected', note: 'The number belongs to a different household.', contractorNote: 'We could not reach the customer on the number provided. Check the contact details and submit again.' }));
    return out;
  });

  const reviews = REVIEWS.map(([pid, d, s, named, text, reply], i): CustomerReview => {
    const p = projects.find(x => x.id === pid)!;
    return {
      ...st(`cr${i + 1}`, d), projectId: pid, contractorId: p.contractorId, userId: p.customerUserId!, displayName: named ?? 'Verified customer', ratings: { quality: s[0], timeline: s[1], budget: s[2], communication: s[3], afterService: s[4] }, text,
      consentPublish: true, consentName: !!named, consentAt: ago(d), status: 'published', publishedAt: ago(d - 1), reply: reply ? { text: reply, at: ago(d - 4) } : null,
    };
  });
  // Waiting for moderation, with a signal the moderator should notice.
  reviews.push({
    ...st('cr-pending', 1), projectId: 'cp25', contractorId: 'loft', userId: 'demo-rev-17', displayName: 'Verified customer', ratings: { quality: 3, timeline: 2, budget: 4, communication: 2, afterService: 3 },
    text: 'Wardrobes are fine but installation ran three weeks late and calls went unanswered. Reach me on 98000 00040 for details.', consentPublish: true, consentName: false, consentAt: ago(1), status: 'pending', publishedAt: null, reply: null,
  });

  const documents: ContractorDocument[] = CONTRACTORS.flatMap((c): ContractorDocument[] => {
    const ok = (c.status ?? 'verified') === 'verified';
    const doc = (n: number, kind: ContractorDocument['kind'], name: string): ContractorDocument => ({ ...st(`cd-${c.id}-${n}`, ok ? 200 : 2), contractorId: c.id, kind, name, url: 'demo-document.pdf', status: ok ? 'accepted' : 'submitted', note: '', reviewedAt: ok ? ago(198) : null });
    return [doc(1, 'gst', 'gst-certificate.pdf'), doc(2, 'licence', 'trade-licence.pdf')];
  });

  const enquiry = (id: string, n: number, d: number, contractorId: string, userId: string, name: string, phone: string, o: Partial<ProSnapshot['contractorEnquiries'][number]>): ProSnapshot['contractorEnquiries'][number] => ({
    ...st(id, d), number: `CE${n}`, contractorId, userId, name, phone, email: `${userId}@demo.materialscart.test`, category: 'residential', city: 'Coimbatore', state: 'Tamil Nadu', locality: 'Saravanampatti', areaSqft: 1500, budget: 40 * L,
    startBy: day(-30), message: 'Planning a two-storey house. Plans are ready and approval is in progress.', consentShare: true, status: 'new', quote: null, contractorNote: '', ...o,
  });

  return {
    contractors: CONTRACTORS.map((c, i): Contractor => {
      const status = c.status ?? 'verified';
      return {
        ...st(c.id, 220 - i), userId: c.user ?? null, slug: c.name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-'), businessName: c.name, ownerName: c.owner, about: c.about, cover: img(c.cover), businessType: c.type ?? 'proprietorship', establishedYear: c.since, teamSize: c.team,
        city: c.city, state: stateOf(c.city), pincode: c.pin, budgetMin: c.budget[0], budgetMax: c.budget[1], address: `Demo office ${i + 1}, ${c.city}`, gstin: c.id === 'ramesh' ? '33BBBBB1111B1Z5' : `33DEMOX${String(1000 + i)}X1Z5`, email: c.user ? `${c.user}@demo.materialscart.test` : `${c.id}@demo.materialscart.test`,
        phone: c.id === 'ramesh' ? '9000000002' : c.id === 'irfan' ? '9000000008' : `90000001${String(10 + i)}`, showPhone: !!c.phone, status, verificationNote: '', verifiedAt: status === 'verified' ? ago(190 - i) : null,
        sponsoredUntil: c.sponsored ? day(-60) : null, sponsorReference: c.sponsored ? 'DEMO-SPONSOR' : '', demo: true,
      };
    }),
    contractorDocuments: documents,
    contractorSpecialisations: CONTRACTORS.flatMap(c => c.specs.map(([category, services], i) => ({ ...st(`cs-${c.id}-${i}`, 220), contractorId: c.id, category, services }))),
    serviceAreas: CONTRACTORS.flatMap(c => c.areas.map((a, i) => { const [city, locality] = typeof a === 'string' ? [a, ''] : a; return { ...st(`ca-${c.id}-${i}`, 220), contractorId: c.id, state: stateOf(city), city, locality }; })),
    constructionProjects: projects,
    projectMedia: [...PROJECTS, { id: 'cp25', photos: ['kitchen-1'] }].flatMap(p => p.photos.map((n, order) => ({ ...st(`cm-${p.id}-${order}`, 60), projectId: p.id, url: img(n), caption: '', order }))),
    projectVerifications: logs,
    customerReviews: reviews,
    reviewVerifications: reviews.map(r => ({ ...st(`rv-${r.id}`, 1), reviewId: r.id, projectId: r.projectId, userId: r.userId, method: 'invite_code', checks: { projectVerified: true, customerLinked: true, independent: true, consentRecorded: true }, flags: r.id === 'cr-pending' ? ['May contain a phone number or email'] : [] })),
    reviewModerations: [{
      ...st('dm1', 3), reviewId: 'cr2', contractorId: 'ramesh', kind: 'dispute', action: 'dispute', reason: 'factual_error', details: 'The extra plumbing was a client change request and was billed separately. The construction contract itself finished on budget.', evidence: [{ name: 'signed-variation.pdf', url: 'demo-document.pdf' }],
      status: 'open', resolution: '', actorId: 'contractor', actorName: 'Ramesh Builders',
    }],
    contractorEnquiries: [
      enquiry('ce1', 3001, 2, 'ramesh', 'customer', 'Priya Venkatesh', '9000000001', { category: 'commercial', locality: 'Peelamedu', areaSqft: 900, budget: 18 * L, message: 'Small design studio on a rented plot. Looking for a quick, reusable structure.' }),
      enquiry('ce2', 3002, 9, 'ramesh', 'buyer2', 'Anitha Raj', '9000000007', { locality: 'R.S. Puram', areaSqft: 2200, budget: 60 * L, status: 'quoted', quote: { amount: 57.5 * L, durationMonths: 11, validUntil: day(-20), note: 'Includes structure, finishes and electrical. Excludes borewell and compound wall.', at: ago(6) } }),
      enquiry('ce3', 3003, 5, 'loft', 'customer', 'Priya Venkatesh', '9000000001', { category: 'interior', areaSqft: 1450, budget: 15 * L, message: 'Full interior for a new three-bedroom house, including kitchen and wardrobes.', status: 'quoted', quote: { amount: 14.2 * L, durationMonths: 3, validUntil: day(-25), note: 'Includes modular kitchen, four wardrobes and false ceiling. Appliances excluded.', at: ago(2) } }),
    ],
  };
}
