/** Pure rules for Find Professionals: vocabulary, workflow, derived ratings and directory search. */
import { LOCATIONS } from '../config';
import type {
  ConstructionProject, Contractor, ContractorSpecialisation, CustomerReview, DisputeReason, DocumentKind, ProjectMedia, ProjectVerification,
  ProSnapshot, RemovalReason, ReviewRatings, ServiceArea, VerificationStage, WorkCategory,
} from './types';

export * from './types';

export const EMPTY_PRO: ProSnapshot = {
  contractors: [], contractorDocuments: [], contractorSpecialisations: [], serviceAreas: [], constructionProjects: [], projectMedia: [],
  projectVerifications: [], customerReviews: [], reviewVerifications: [], reviewModerations: [], contractorEnquiries: [],
};

/* ---------- vocabulary ---------- */
export const CATEGORIES: { id: WorkCategory; label: string; hint: string; types: string[]; services: string[] }[] = [
  { id: 'residential', label: 'Residential', hint: 'Homes, villas and apartments', types: ['Independent house', 'Villa', 'Apartment building', 'Duplex'], services: ['Turnkey construction', 'Structural work', 'Architecture & plans', 'Approvals'] },
  { id: 'commercial', label: 'Commercial', hint: 'Offices, shops and industrial', types: ['Office', 'Retail', 'Warehouse', 'Restaurant', 'Clinic', 'School'], services: ['Office build', 'Industrial sheds', 'Retail fit-out', 'Project management'] },
  { id: 'renovation', label: 'Renovation', hint: 'Extensions and restoration', types: ['Home renovation', 'Extension', 'Façade upgrade', 'Restoration'], services: ['Structural repair', 'Waterproofing', 'Floor additions', 'Façade work'] },
  { id: 'interior', label: 'Interior', hint: 'Design, joinery and fit-out', types: ['Full home interior', 'Modular kitchen', 'Office interior', 'Bathroom remodel'], services: ['Interior design', 'Modular kitchens', 'False ceiling', 'Custom furniture'] },
];
export const categoryLabel = (c: string) => CATEGORIES.find(x => x.id === c)?.label ?? c;
export const WORK_CATEGORIES = CATEGORIES.map(c => c.id);

/** Adding a city here opens it for service areas, projects and search. */
export const CITIES: Record<string, string[]> = {
  'Andhra Pradesh': ['Vijayawada', 'Visakhapatnam'], Assam: ['Guwahati'], Bihar: ['Patna'], Chandigarh: ['Chandigarh'], Chhattisgarh: ['Raipur'], Delhi: ['New Delhi'], Goa: ['Panaji'],
  Gujarat: ['Ahmedabad', 'Surat', 'Vadodara'], Haryana: ['Gurugram', 'Faridabad'], Jharkhand: ['Ranchi'], Karnataka: ['Bengaluru', 'Mangaluru', 'Mysuru'], Kerala: ['Kochi', 'Kozhikode', 'Thiruvananthapuram'],
  'Madhya Pradesh': ['Bhopal', 'Indore'], Maharashtra: ['Mumbai', 'Nagpur', 'Pune'], Odisha: ['Bhubaneswar'], Puducherry: ['Puducherry'], Punjab: ['Ludhiana'], Rajasthan: ['Jaipur'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Erode', 'Madurai', 'Salem', 'Tiruchirappalli', 'Tiruppur'], Telangana: ['Hyderabad'], 'Uttar Pradesh': ['Lucknow', 'Noida'], Uttarakhand: ['Dehradun'], 'West Bengal': ['Kolkata'],
};
export const ALL_CITIES = Object.entries(CITIES).flatMap(([state, cs]) => cs.map(city => ({ city, state })));
export const stateOf = (city: string) => ALL_CITIES.find(c => c.city === city)?.state ?? '';

export const BUDGETS: { id: string; label: string; min: number; max: number }[] = [
  { id: '0-10', label: 'Under ₹10 L', min: 0, max: 10e5 }, { id: '10-25', label: '₹10 – 25 L', min: 10e5, max: 25e5 }, { id: '25-50', label: '₹25 – 50 L', min: 25e5, max: 50e5 },
  { id: '50-100', label: '₹50 L – 1 Cr', min: 50e5, max: 1e7 }, { id: '100-500', label: '₹1 – 5 Cr', min: 1e7, max: 5e7 }, { id: '500', label: 'Above ₹5 Cr', min: 5e7, max: 1e12 },
];
export const EXPERIENCE = [3, 5, 10, 15];

export const DOCUMENT_KINDS: { id: DocumentKind; label: string }[] = [
  { id: 'gst', label: 'GST certificate' }, { id: 'pan', label: 'Business PAN' }, { id: 'udyam', label: 'Udyam registration' },
  { id: 'licence', label: 'Contractor or trade licence' }, { id: 'insurance', label: 'Insurance' }, { id: 'other', label: 'Other document' },
];
export const documentLabel = (k: string) => DOCUMENT_KINDS.find(d => d.id === k)?.label ?? k;

export const CRITERIA: { id: keyof ReviewRatings; label: string; ask: string }[] = [
  { id: 'quality', label: 'Construction quality', ask: 'Workmanship, finish and materials' },
  { id: 'timeline', label: 'Timelines', ask: 'Was work completed when promised?' },
  { id: 'budget', label: 'Budget management', ask: 'Did the final cost match the quotation?' },
  { id: 'communication', label: 'Communication', ask: 'Updates, clarity and responsiveness' },
  { id: 'afterService', label: 'After-service', ask: 'Handling of defects after handover' },
];

/** A low rating is not a ground for removal. */
export const REMOVAL_REASONS: { id: RemovalReason; label: string }[] = [
  { id: 'privacy', label: 'Reveals private information' }, { id: 'abusive', label: 'Abusive or hateful language' }, { id: 'not_customer', label: 'Not a genuine customer' },
  { id: 'conflict_of_interest', label: 'Conflict of interest' }, { id: 'off_topic', label: 'Not about this project' }, { id: 'legal', label: 'Legal requirement' },
];
export const DISPUTE_REASONS: { id: DisputeReason; label: string }[] = [
  { id: 'factual_error', label: 'Contains a factual error' }, { id: 'not_customer', label: 'Not our customer' }, { id: 'privacy', label: 'Reveals private information' },
  { id: 'abusive', label: 'Abusive language' }, { id: 'other', label: 'Other' },
];
export const reasonLabel = (r: string) => [...REMOVAL_REASONS, ...DISPUTE_REASONS].find(x => x.id === r)?.label ?? r;

/** Slugs that would collide with fixed routes under /professionals. */
export const RESERVED_SLUGS = ['projects', 'compare', 'request', 'review'];

/* ---------- verification workflow ---------- */
export const STAGES: { id: VerificationStage; label: string; hint: string }[] = [
  { id: 'submitted', label: 'Submitted', hint: 'Waiting for our team to begin' },
  { id: 'documentation_review', label: 'Documentation review', hint: 'Project details and photos are being checked' },
  { id: 'customer_contact_pending', label: 'Customer contact pending', hint: 'We are contacting the customer to confirm the project' },
  { id: 'site_verification_pending', label: 'Site verification pending', hint: 'A site check is being arranged' },
  { id: 'verified', label: 'Verified', hint: 'Published on your profile' },
  { id: 'rejected', label: 'Rejected', hint: 'Not published' },
];
export const stageLabel = (s: string) => STAGES.find(x => x.id === s)?.label ?? s;
const NEXT: Record<VerificationStage, VerificationStage[]> = {
  submitted: ['documentation_review', 'rejected'],
  documentation_review: ['customer_contact_pending', 'rejected'],
  customer_contact_pending: ['site_verification_pending', 'rejected'],
  site_verification_pending: ['verified', 'customer_contact_pending', 'rejected'],
  // Reopening unpublishes the project and its review until it is verified again.
  verified: ['documentation_review'],
  rejected: ['documentation_review'],
};
export const nextStages = (s: VerificationStage) => NEXT[s];
export const projectEditable = (s: VerificationStage) => s === 'submitted' || s === 'rejected';

/** Checks made before a rejection no longer count, because the contractor may have changed the details since. */
const currentRound = (log: ProjectVerification[]) => {
  const cut = log.filter(v => v.kind === 'stage' && v.stage === 'rejected').reduce((m, v) => (v.createdAt > m ? v.createdAt : m), '');
  return cut ? log.filter(v => v.createdAt > cut) : log;
};
/** The latest call decides consent, so a customer can change their mind. */
export const lastCall = (log: ProjectVerification[]) => currentRound(log).filter(v => v.kind === 'call' && v.call && ['confirmed', 'denied'].includes(v.call.outcome)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.call ?? null;

/** Returns why a stage change is not allowed yet, or null. */
export function stageBlocker(p: ConstructionProject, to: VerificationStage, ctx: { log: ProjectVerification[]; photos: number; contractor?: Contractor }): string | null {
  if (!NEXT[p.stage].includes(to)) return `A project cannot move from ${stageLabel(p.stage)} to ${stageLabel(to)}.`;
  if (to === 'site_verification_pending' || to === 'verified') {
    const call = lastCall(ctx.log);
    if (call?.outcome !== 'confirmed') return 'Record a customer call that confirms the project first.';
    if (to === 'verified') {
      if (ctx.contractor?.status !== 'verified') return 'Verify the contractor before publishing their projects.';
      if (!call.consentPublish) return 'The customer has not agreed to publish this project.';
      if (!currentRound(ctx.log).some(v => v.kind === 'site_visit' && v.evidence.length)) return 'Record a site verification with supporting evidence first.';
      if (!ctx.photos) return 'Add at least one project photograph first.';
    }
  }
  return null;
}

const digits = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Signals for the verification team. They inform a person; nothing is rejected automatically. */
export function projectFlags(pro: ProSnapshot, p: ConstructionProject): string[] {
  const out: string[] = [];
  const c = pro.contractors.find(x => x.id === p.contractorId);
  const others = pro.constructionProjects.filter(x => x.id !== p.id);
  if (c && (c.phone === p.customerPhone || (!!p.customerEmail && c.email.toLowerCase() === p.customerEmail.toLowerCase()))) out.push('Customer contact matches the contractor');
  if (others.some(x => x.contractorId !== p.contractorId && x.siteAddress && digits(x.siteAddress) === digits(p.siteAddress) && x.city === p.city)) out.push('Same site address submitted by another contractor');
  if (others.some(x => x.contractorId === p.contractorId && (x.customerPhone === p.customerPhone || digits(x.title) === digits(p.title)))) out.push('Possible duplicate of another project from this contractor');
  const mine = new Set(pro.projectMedia.filter(m => m.projectId === p.id).map(m => m.url));
  if (pro.projectMedia.some(m => m.projectId !== p.id && mine.has(m.url))) out.push('A photograph is also used on another project');
  return out;
}

/* ---------- ratings ---------- */
const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const overall = (r: ReviewRatings) => mean(CRITERIA.map(c => r[c.id]));
export interface RatingSummary { value: number; count: number; score: number; criteria: ReviewRatings; spread: number[] }
/** Plain average for display. `score` pulls small samples towards 4.0 so one review cannot top the list. */
export function summarise(reviews: CustomerReview[]): RatingSummary {
  const xs = reviews.map(r => overall(r.ratings));
  const sum = xs.reduce((a, b) => a + b, 0);
  return {
    value: round1(mean(xs)), count: xs.length, score: (sum + 4 * 3) / (xs.length + 3),
    criteria: Object.fromEntries(CRITERIA.map(c => [c.id, round1(mean(reviews.map(r => r.ratings[c.id])))])) as unknown as ReviewRatings,
    spread: [5, 4, 3, 2, 1].map(n => xs.filter(x => Math.round(x) === n).length),
  };
}

/* ---------- directory ---------- */
export interface ProjectCard { project: ConstructionProject; photos: ProjectMedia[]; contractor: Contractor }
export interface ProListing {
  contractor: Contractor; specialisations: ContractorSpecialisation[]; areas: ServiceArea[];
  projects: ProjectCard[]; reviews: CustomerReview[]; rating: RatingSummary; verified: boolean;
}
export interface ProIndex { listings: ProListing[]; byId: Map<string, ProListing>; projects: ProjectCard[] }

const cache = new WeakMap<ProSnapshot, ProIndex>();
/** What the public may see. Only verified projects, and only published reviews of verified projects, count. */
export function proIndex(pro: ProSnapshot): ProIndex {
  const hit = cache.get(pro);
  if (hit) return hit;
  const group = <T,>(xs: T[], key: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of xs) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };
  const specs = group(pro.contractorSpecialisations, s => s.contractorId), areas = group(pro.serviceAreas, s => s.contractorId);
  // Staff and owners hold fuller records, so public pages apply the publication rules again.
  const projects = group(pro.constructionProjects.filter(p => p.stage === 'verified' && p.consentPublish)
    .map(p => ({ ...p, locality: p.consentLocality ? p.locality : '', materials: p.materials.filter(m => m.verified) })), p => p.contractorId);
  const media = group(pro.projectMedia, m => m.projectId), reviews = group(pro.customerReviews.filter(r => r.status === 'published'), r => r.contractorId);
  const listings = pro.contractors.filter(c => c.status === 'verified' || c.status === 'pending')
    .map(c => (c.showPhone && c.status === 'verified' ? c : { ...c, phone: '' })).map((contractor): ProListing => {
    const verified = contractor.status === 'verified';
    const cards = (verified ? projects.get(contractor.id) ?? [] : []).map(project => ({ project, contractor, photos: [...(media.get(project.id) ?? [])].sort((a, b) => a.order - b.order) }))
      .sort((a, b) => b.project.completedOn.localeCompare(a.project.completedOn));
    const ok = new Set(cards.map(c => c.project.id));
    const rs = (reviews.get(contractor.id) ?? []).filter(r => ok.has(r.projectId)).sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
    return { contractor, verified, specialisations: specs.get(contractor.id) ?? [], areas: areas.get(contractor.id) ?? [], projects: cards, reviews: rs, rating: summarise(rs) };
  });
  const out: ProIndex = {
    listings, byId: new Map(listings.map(l => [l.contractor.id, l])),
    projects: listings.flatMap(l => l.projects).sort((a, b) => b.project.completedOn.localeCompare(a.project.completedOn)),
  };
  cache.set(pro, out);
  return out;
}

export type ProSort = 'recommended' | 'rating' | 'experience' | 'projects';
export interface ProFilters {
  q?: string; location?: string; categories?: string[]; budget?: string; minExperience?: number; minRating?: number;
  includeUnverified?: boolean; sort?: ProSort; page?: number; pageSize?: number;
}
export const experienceYears = (c: Contractor, year = new Date().getFullYear()) => Math.max(0, year - c.establishedYear);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Accepts a city, state, locality or PIN code. Known localities and PIN codes resolve to their city. */
export function matchesLocation(l: Pick<ProListing, 'areas' | 'contractor'>, input: string): boolean {
  const q = norm(input);
  if (!q) return true;
  const known = LOCATIONS.find(x => x.pincode === q || norm(x.name) === q || norm(`${x.name} ${x.city}`) === q);
  const city = ALL_CITIES.find(c => norm(c.city) === q)?.city ?? known?.city;
  if (city) {
    const here = l.areas.filter(a => a.city === city);
    // A contractor limited to certain localities only matches those localities or a city-wide search.
    return here.length > 0 && (!known || norm(known.name) === norm(city) || known.id === 'coimbatore' || here.some(a => !a.locality || norm(a.locality) === norm(known.name)));
  }
  return l.areas.some(a => norm(a.locality).includes(q) || norm(a.city).startsWith(q) || norm(a.state) === q) || (q.length === 6 && l.contractor.pincode === q);
}

export function searchContractors(pro: ProSnapshot, f: ProFilters) {
  const { listings } = proIndex(pro);
  const terms = norm(f.q ?? '').split(' ').filter(Boolean);
  const band = BUDGETS.find(b => b.id === f.budget);
  const base = listings.filter(l => {
    const c = l.contractor;
    if (!l.verified && !f.includeUnverified) return false;
    if (terms.length) {
      const text = norm([c.businessName, c.about, c.city, ...l.specialisations.flatMap(s => [categoryLabel(s.category), ...s.services]), ...l.projects.flatMap(p => [p.project.title, p.project.projectType, p.project.locality])].join(' '));
      if (!terms.every(t => text.includes(t))) return false;
    }
    if (f.categories?.length && !l.specialisations.some(s => f.categories!.includes(s.category))) return false;
    if (band && (c.budgetMin >= band.max || c.budgetMax <= band.min)) return false;
    if (f.minExperience && experienceYears(c) < f.minExperience) return false;
    if (f.minRating && l.rating.value < f.minRating) return false;
    return true;
  });
  const counts = new Map<string, number>();
  for (const l of base) for (const city of new Set(l.areas.map(a => a.city))) counts.set(city, (counts.get(city) ?? 0) + 1);
  const found = base.filter(l => matchesLocation(l, f.location ?? ''));
  const by: Record<ProSort, (a: ProListing, b: ProListing) => number> = {
    recommended: (a, b) => b.rating.score + Math.min(b.projects.length, 10) * 0.03 - (a.rating.score + Math.min(a.projects.length, 10) * 0.03),
    rating: (a, b) => b.rating.value - a.rating.value || b.rating.count - a.rating.count,
    experience: (a, b) => a.contractor.establishedYear - b.contractor.establishedYear,
    projects: (a, b) => b.projects.length - a.projects.length,
  };
  const ranked = [...found].sort((a, b) => Number(b.verified) - Number(a.verified) || by[f.sort ?? 'recommended'](a, b) || a.contractor.businessName.localeCompare(b.contractor.businessName));
  const size = f.pageSize ?? 12, pages = Math.max(1, Math.ceil(ranked.length / size)), page = Math.min(Math.max(1, f.page ?? 1), pages);
  return {
    total: ranked.length, page, pages, items: ranked.slice((page - 1) * size, page * size),
    // Shown in a separate labelled row. Sponsors must match the same filters and keep their normal place in the results.
    sponsored: ranked.filter(l => l.verified && l.contractor.sponsoredUntil).slice(0, 2),
    cities: [...counts].map(([city, count]) => ({ city, count })).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)),
  };
}

/** "Priya Venkatesh" -> "Priya V." */
export const shortName = (n: string) => { const [a, ...r] = n.trim().split(/\s+/); return r.length ? `${a} ${r[r.length - 1][0].toUpperCase()}.` : a; };
export const placeOf = (p: Pick<ConstructionProject, 'locality' | 'city'>) => [p.locality, p.city].filter(Boolean).join(', ');
