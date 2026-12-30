import { describe, expect, it } from 'vitest';
import { proIndex, searchContractors, summarise, type EnquiryInput, type ProAction, type ProjectInput, type ReviewInput } from '@shared/professionals';
import { createMockApi, memoryKV } from '@/services/mock';
import { buildProSeed, scopePro } from '@/services/mock/professionals';
import { DEMO_PASSWORD } from '@/services/mock/seed';

const pub = scopePro(buildProSeed(), null);
const names = (r: ReturnType<typeof searchContractors>) => r.items.map(l => l.contractor.id);
const setup = () => {
  const api = createMockApi(memoryKV());
  const as = (who: string) => api.login(`${who}@demo.materialscart.test`, DEMO_PASSWORD);
  const act = (a: ProAction) => api.professionalAction(a);
  return { api, as, act };
};
const review = (o: Partial<ReviewInput> = {}): ReviewInput => ({ ratings: { quality: 5, timeline: 4, budget: 4, communication: 5, afterService: 4 }, text: 'Work was completed neatly and the team explained each stage to us.', consentPublish: true, consentName: true, ...o });
const project = (o: Partial<ProjectInput> = {}): ProjectInput => ({
  title: 'Garden studio and store room', description: 'A single-room studio with a covered sit-out and store.', category: 'residential', projectType: 'Independent house', city: 'Coimbatore', state: 'Tamil Nadu', locality: 'Sulur', builtUpSqft: 380, floors: 1, approxCost: 900000,
  durationMonths: 3, completedOn: '2024-05-10', siteAddress: '12 Private Lane, Sulur', customerName: 'Meena S', customerPhone: '9811111111', customerEmail: '', materials: [{ name: 'Cement', brand: 'Ramco' }, { name: 'Paint', brand: 'Asian' }], media: [{ url: '/images/pros/villa-1.jpg', caption: '' }], contactConsent: true, ...o,
});
const enquiry = (o: Partial<EnquiryInput> = {}): EnquiryInput => ({ name: 'Priya', phone: '9000000001', email: 'p@x.in', category: 'residential', city: 'Coimbatore', state: 'Tamil Nadu', locality: '', areaSqft: 1200, budget: 3e6, startBy: '2099-01-01', message: 'Looking for a contractor for a small house.', consentShare: true, ...o });

describe('directory', () => {
  it('filters by location, category, budget, experience and rating', () => {
    expect(names(searchContractors(pub, { location: 'Chennai' }))).toEqual(['bay']);
    expect(names(searchContractors(pub, { location: 'maharashtra' }))).toEqual(['sahya']);
    // Interior firm serves named localities only.
    expect(names(searchContractors(pub, { location: 'Peelamedu' }))).toContain('loft');
    expect(names(searchContractors(pub, { location: 'Sulur' }))).not.toContain('loft');
    expect(names(searchContractors(pub, { location: '641004' }))).toContain('ramesh');
    expect(names(searchContractors(pub, { categories: ['interior'] })).sort()).toEqual(['cubbon', 'loft', 'sahya']);
    expect(names(searchContractors(pub, { budget: '500' })).sort()).toEqual(['bay', 'deccan']);
    expect(searchContractors(pub, { minExperience: 15 }).items.every(l => l.contractor.establishedYear <= new Date().getFullYear() - 15)).toBe(true);
    expect(searchContractors(pub, { minRating: 4.5 }).items.every(l => l.rating.value >= 4.5)).toBe(true);
    expect(searchContractors(pub, { q: 'modular kitchens' }).total).toBe(1);
  });
  it('hides unverified contractors unless asked, and never gives them a rating', () => {
    expect(searchContractors(pub, { pageSize: 50 }).items.every(l => l.verified)).toBe(true);
    const l = searchContractors(pub, { includeUnverified: true, pageSize: 50 }).items.find(x => x.contractor.id === 'irfan')!;
    expect(l).toMatchObject({ verified: false, projects: [], reviews: [] });
  });
  it('keeps sponsorship out of ranking', () => {
    const a = structuredClone(pub), b = structuredClone(pub);
    a.contractors.forEach(c => (c.sponsoredUntil = null)); b.contractors.forEach(c => (c.sponsoredUntil = '2099-01-01'));
    expect(names(searchContractors(a, {}))).toEqual(names(searchContractors(b, {})));
    expect(searchContractors(a, {}).sponsored).toHaveLength(0);
    expect(proIndex(a).byId.get('nest')!.rating).toEqual(proIndex(b).byId.get('nest')!.rating);
  });
  it('averages the five criteria and tempers small samples', () => {
    const r = proIndex(pub).byId.get('loft')!.reviews[0];
    expect(summarise([{ ...r, ratings: { quality: 5, timeline: 5, budget: 5, communication: 5, afterService: 5 } }])).toMatchObject({ value: 5, count: 1, score: 4.25 });
    expect(summarise([]).value).toBe(0);
  });
});

describe('privacy', () => {
  const secret = /siteAddress":"[^"]|customerPhone":"[^"]|customerName":"[^"]|inviteCode":"[^"]|"gstin":"[^"]|DEMK2345AB|98000 00040|Demo site|Demo office|demo-document/;
  it('publishes nothing private to guests', () => {
    expect(JSON.stringify(pub)).not.toMatch(secret);
    for (const k of ['contractorDocuments', 'projectVerifications', 'reviewVerifications', 'reviewModerations', 'contractorEnquiries'] as const) expect(pub[k], k).toHaveLength(0);
    expect(pub.constructionProjects.every(p => p.stage === 'verified')).toBe(true);
    expect(pub.customerReviews.every(r => r.status === 'published' && !r.userId)).toBe(true);
    expect(pub.constructionProjects.flatMap(p => p.materials).every(m => m.verified)).toBe(true);
  });
  it('shows the locality and phone number only with consent', () => {
    expect(pub.constructionProjects.find(p => p.id === 'cp5')).toMatchObject({ locality: '', city: 'Erode' });
    expect(pub.constructionProjects.find(p => p.id === 'cp4')!.locality).toBe('Vadavalli');
    expect(pub.contractors.find(c => c.id === 'nest')!.phone).toBe('');
    expect(pub.contractors.find(c => c.id === 'ramesh')!.phone).not.toBe('');
    // Public pages follow the same rules when staff are browsing.
    const staffView = proIndex(buildProSeed());
    expect(staffView.projects.find(p => p.project.id === 'cp5')!.project.locality).toBe('');
    expect(staffView.byId.get('nest')!.contractor.phone).toBe('');
  });
  it('scopes support staff like the public, and contractors to their own records', async () => {
    const { api, as } = setup();
    await as('support'); expect(JSON.stringify(await api.professionals())).not.toMatch(secret);
    await as('contractor'); const s = await api.professionals();
    expect(s.contractorEnquiries.every(e => e.contractorId === 'ramesh')).toBe(true);
    expect(s.contractorDocuments.every(d => d.contractorId === 'ramesh')).toBe(true);
    // Internal notes, call records and unpublished feedback stay with staff.
    expect(s.projectVerifications.length).toBeGreaterThan(0);
    expect(s.projectVerifications.every(v => v.kind === 'stage' && !v.note && !v.call && !v.evidence.length)).toBe(true);
    await as('admin'); expect((await api.professionals()).customerReviews.some(r => r.status === 'pending')).toBe(true);
    await as('buyer3'); expect((await api.professionals()).contractorEnquiries).toHaveLength(0);
  });
});

describe('verification workflow', () => {
  it('requires confirmation, consent and site evidence before publishing', async () => {
    const { api, as, act } = setup();
    await as('contractor'); const { id } = await act({ type: 'project.save', data: project() });
    await expect(act({ type: 'verification.advance', projectId: id, to: 'verified', note: '', contractorNote: '' })).rejects.toThrow(/permission/);
    await as('ops');
    const go = (to: 'documentation_review' | 'customer_contact_pending' | 'site_verification_pending' | 'verified', m?: number[]) => act({ type: 'verification.advance', projectId: id, to, note: '', contractorNote: '', verifiedMaterials: m });
    await expect(go('verified')).rejects.toThrow(/cannot move/);
    await go('documentation_review'); await go('customer_contact_pending');
    await expect(go('site_verification_pending')).rejects.toThrow(/customer call/);
    const call = (consentPublish: boolean) => act({ type: 'verification.log', projectId: id, kind: 'call', note: 'Spoke to customer', evidence: [], call: { outcome: 'confirmed', spokeTo: 'Meena', consentPublish, consentLocality: false } });
    await call(false); await go('site_verification_pending');
    await expect(go('verified')).rejects.toThrow(/not agreed/);
    await new Promise(r => setTimeout(r, 5)); await call(true);
    await expect(go('verified')).rejects.toThrow(/site verification/);
    await expect(act({ type: 'verification.log', projectId: id, kind: 'site_visit', note: 'Checked', evidence: [] })).rejects.toThrow(/Attach/);
    await act({ type: 'verification.log', projectId: id, kind: 'site_visit', note: 'Checked on site', evidence: [{ name: 'a.jpg', url: '/images/pros/plan-1.jpg' }] });
    await go('verified', [0]);
    await api.logout(); const seen = (await api.professionals()).constructionProjects.find(p => p.id === id)!;
    expect(seen).toMatchObject({ stage: 'verified', locality: '', siteAddress: '', customerPhone: '', inviteCode: '', materials: [{ name: 'Cement', brand: 'Ramco', verified: true }] });

    // The customer redeems the code given on the call, then reviews.
    const code = api.peekPro().constructionProjects.find(p => p.id === id)!.inviteCode;
    await as('contractor'); await expect(act({ type: 'review.redeem', code })).rejects.toThrow(/own projects/);
    await expect(act({ type: 'project.remove', id })).rejects.toThrow(/cannot be removed/);
    await as('buyer2'); await act({ type: 'review.redeem', code: `${code.slice(0, 5)}-${code.slice(5).toLowerCase()}` });
    await as('customer'); await expect(act({ type: 'review.redeem', code })).rejects.toThrow(/not valid/);
    await expect(act({ type: 'review.submit', projectId: id, data: review() })).rejects.toThrow(/verified customer/);

    // Withdrawing consent on a later call unpublishes the project.
    await new Promise(r => setTimeout(r, 5)); await as('ops'); await call(false);
    await api.logout(); expect((await api.professionals()).constructionProjects.some(p => p.id === id)).toBe(false);
  });
  it('explains rejections and lets the contractor resubmit', async () => {
    const { api, as, act } = setup();
    await as('ops'); await expect(act({ type: 'verification.advance', projectId: 'cp22', to: 'rejected', note: '', contractorNote: '' })).rejects.toThrow(/Reason/);
    await as('contractor'); await act({ type: 'project.save', id: 'cp23', data: project() });
    expect(api.peekPro().constructionProjects.find(p => p.id === 'cp23')!.stage).toBe('submitted');
    await expect(act({ type: 'project.save', id: 'cp1', data: project() })).rejects.toThrow(/cannot be changed/);
    await expect(act({ type: 'project.save', id: 'cp4', data: project() })).rejects.toThrow(/not found/);
  });
  it('asks for fresh customer consent after a rejection', async () => {
    const { as, act } = setup();
    const go = (to: 'documentation_review' | 'customer_contact_pending' | 'site_verification_pending' | 'rejected') => act({ type: 'verification.advance', projectId: 'cp20', to, note: '', contractorNote: 'Please correct the details.' });
    await as('ops'); await go('rejected');
    await as('contractor'); await act({ type: 'project.save', id: 'cp20', data: project() });
    await as('ops'); await go('documentation_review'); await go('customer_contact_pending');
    await expect(go('site_verification_pending')).rejects.toThrow(/customer call/);
  });
});

describe('reviews', () => {
  it('needs consent, moderation and allows one per project', async () => {
    const { api, as, act } = setup(); await as('customer');
    await expect(act({ type: 'review.submit', projectId: 'cp1', data: review({ consentPublish: false }) })).rejects.toThrow(/consent/);
    await expect(act({ type: 'review.submit', projectId: 'cp1', data: review({ ratings: { ...review().ratings, quality: 6 } }) })).rejects.toThrow();
    const { id } = await act({ type: 'review.submit', projectId: 'cp1', data: review() });
    await expect(act({ type: 'review.submit', projectId: 'cp1', data: review() })).rejects.toThrow(/already reviewed/);
    const before = proIndex(await api.professionals()).byId.get('ramesh')!.rating.count;
    await as('contractor'); expect((await api.professionals()).customerReviews.some(r => r.id === id)).toBe(false);
    await expect(act({ type: 'review.moderate', id, decision: 'publish', reason: '', details: '' })).rejects.toThrow(/permission/);
    await as('ops'); await act({ type: 'review.moderate', id, decision: 'publish', reason: '', details: '' });
    await api.logout(); const after = proIndex(await api.professionals()).byId.get('ramesh')!;
    expect(after.rating.count).toBe(before + 1);
    expect(after.reviews.find(r => r.id === id)).toMatchObject({ displayName: 'Priya V.', userId: '' });
    await as('customer'); await act({ type: 'review.withdraw', id });
    expect(proIndex(await api.professionals()).byId.get('ramesh')!.rating.count).toBe(before);
  });
  it('gives contractors no route to change ratings', async () => {
    const { api, as, act } = setup(); await as('contractor');
    const rating = async () => proIndex(await api.professionals()).byId.get('ramesh')!.rating;
    const before = await rating();
    await expect(act({ type: 'review.dispute', id: 'cr2', reason: 'other', details: 'Raising this a second time to be sure.', evidence: [] })).rejects.toThrow(/already been disputed/);
    await act({ type: 'review.dispute', id: 'cr1', reason: 'factual_error', details: 'We believe the dates are wrong here.', evidence: [] });
    expect(await rating()).toEqual(before);
    await expect(act({ type: 'review.dispute', id: 'cr3', reason: 'other', details: 'Another contractor’s review entirely.', evidence: [] })).rejects.toThrow(/not found/);
    await expect(act({ type: 'review.withdraw', id: 'cr1' })).rejects.toThrow(/not found/);
    await expect(act({ type: 'review.reply', id: 'cr1', text: 'Call the owner on 90000 00007' })).rejects.toThrow(/phone numbers/);
    await expect(act({ type: 'sponsor.set', contractorId: 'ramesh', until: '2099-01-01', reference: 'paid' })).rejects.toThrow(/permission/);
    for (const c of ['contractors', 'customerReviews', 'constructionProjects']) await expect(api.update(c as never, 'cr1', { ratings: {} } as never)).rejects.toThrow();
  });
  it('removes a review only with a policy reason or an upheld dispute', async () => {
    const { api, as, act } = setup(); await as('ops');
    await expect(act({ type: 'review.moderate', id: 'cr1', decision: 'remove', reason: 'low_rating', details: 'The contractor asked us to.' })).rejects.toThrow(/reason/);
    await act({ type: 'dispute.resolve', id: 'dm1', outcome: 'dismissed', resolution: 'The variation is described fairly.' });
    expect(api.peekPro().customerReviews.find(r => r.id === 'cr2')!.status).toBe('published');
    await expect(act({ type: 'sponsor.set', contractorId: 'ramesh', until: '2099-01-01', reference: 'INV-1' })).rejects.toThrow(/permission/);
  });
});

describe('contractors and enquiries', () => {
  it('registers, submits and is approved only after document review', async () => {
    const { api, act, as } = setup();
    await api.register({ name: 'New Builder', email: 'n@x.in', phone: '9876501234', password: 'abcdefg1', role: 'contractor', company: 'Compare' });
    const data = { businessName: 'Compare', ownerName: 'New Builder', about: 'We build small homes and extensions around Madurai and nearby towns.', cover: '', businessType: 'proprietorship' as const, establishedYear: 2020, teamSize: 5, city: 'Madurai', state: 'Tamil Nadu', pincode: '625001', budgetMin: 0, budgetMax: 5e6, address: '1 Main Road', gstin: '', email: 'n@x.in', phone: '9876501234', showPhone: false, specialisations: [{ category: 'residential' as const, services: [] }], areas: [{ state: 'Tamil Nadu', city: 'Madurai', locality: '' }] };
    const { id } = await act({ type: 'contractor.save', data });
    expect(api.peekPro().contractors.find(c => c.id === id)!.slug).toBe('compare-2');
    await expect(act({ type: 'contractor.save', data: { ...data, gstin: '33BBBBB1111B1Z5' } })).rejects.toThrow(/already registered/);
    await expect(act({ type: 'contractor.submit' })).rejects.toThrow(/Upload/);
    const doc = await act({ type: 'document.add', kind: 'udyam', name: 'udyam.pdf', url: 'demo-document.pdf' });
    await act({ type: 'contractor.submit' });
    await as('ops'); await expect(act({ type: 'contractor.decide', id, decision: 'verified', note: '' })).rejects.toThrow(/Accept/);
    await act({ type: 'document.decide', id: doc.id, status: 'accepted', note: '' }); await act({ type: 'contractor.decide', id, decision: 'verified', note: '' });
    await api.login('n@x.in', 'abcdefg1'); await expect(act({ type: 'contractor.save', data: { ...data, establishedYear: 1990 } })).rejects.toThrow(/cannot be changed/);
    await as('ops'); await act({ type: 'contractor.decide', id, decision: 'suspended', note: 'Licence expired' });
    await api.logout(); expect((await api.professionals()).contractors.some(c => c.id === id)).toBe(false);
  });
  it('sends enquiries to several contractors and handles the quotation', async () => {
    const { as, act } = setup();
    await expect(act({ type: 'enquiry.create', contractorIds: ['irfan'], data: enquiry() })).rejects.toThrow(/cannot receive/);
    await expect(act({ type: 'enquiry.create', contractorIds: ['nest'], data: enquiry({ consentShare: false }) })).rejects.toThrow(/Agree/);
    await as('customer'); const r = await act({ type: 'enquiry.create', contractorIds: ['ramesh', 'nest', 'anai'], data: enquiry() });
    expect(r.count).toBe(2); // Ramesh already has an open enquiry from this customer.
    await as('contractor'); await act({ type: 'enquiry.quote', id: 'ce1', amount: 1700000, durationMonths: 4, validUntil: '2099-01-01', note: '' });
    await expect(act({ type: 'enquiry.quote', id: 'ce3', amount: 1700000, durationMonths: 4, validUntil: '2099-01-01', note: '' })).rejects.toThrow(/not found/);
    await as('customer'); await act({ type: 'enquiry.respond', id: 'ce1', decision: 'accepted' });
    await as('contractor'); await expect(act({ type: 'enquiry.quote', id: 'ce1', amount: 1, durationMonths: 4, validUntil: '2099-01-01', note: '' })).rejects.toThrow(/closed/);
  });
});
