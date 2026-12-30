/** Command handling for the Find Professionals mock backend. Mirrors ProfessionalsService in the Spring Boot API. */
import { ApiError } from '@shared/api';
import { can, isStaff, type Permission } from '@shared/config';
import {
  BUDGETS, CRITERIA, DISPUTE_REASONS, DOCUMENT_KINDS, REMOVAL_REASONS, RESERVED_SLUGS, WORK_CATEGORIES, lastCall, projectEditable, shortName, stageBlocker, stateOf,
  type ConstructionProject, type Contractor, type FileRef, type ProAction, type ProResult, type ProSnapshot, type ProjectVerification,
} from '@shared/professionals';
import type { User } from '@shared/types';
import { nowIso, uid } from '../engine';

const fail = (m: string, status = 400): never => { throw new ApiError(m, status); };
const deny = () => fail('You do not have permission to do this.', 403);
const text = (v: unknown, name: string, min: number, max: number) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(min <= 1 ? `${name} is required.` : `${name} must be at least ${min} characters.`);
  if (s.length > max) fail(`${name} is too long.`);
  return s;
};
const int = (v: unknown, name: string, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fail(`${name} must be a whole number from ${min} to ${max}.`));
const amount = (v: unknown, name: string, min = 1, max = 1e11) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(`${name} is not valid.`));
const oneOf = <T extends string>(v: T, name: string, list: readonly string[]) => (list.includes(v) ? v : fail(`Select a valid ${name}.`));
const phone = (v: string) => (/^[6-9]\d{9}$/.test(v) ? v : fail('Enter a valid 10-digit mobile number.'));
const email = (v: string, required = true) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || (!required && !v) ? v.toLowerCase() : fail('Enter a valid email address.'));
const place = (city: string, state: string) => { if (stateOf(city) !== state || !state) fail('Select a city we support.'); };
const files = (xs: FileRef[], max = 10) => { if (!Array.isArray(xs) || xs.length > max) fail(`Attach up to ${max} files.`); return xs.map(f => ({ name: text(f.name, 'File name', 1, 200), url: safeUrl(f.url) })); };
const safeUrl = (u: string) => (/^(https?:\/\/|\/(?!\/)|data:image\/|demo-)/.test(u) ? u : fail('Unsupported file link.'));
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const inviteCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map(b => ALPHABET[b % ALPHABET.length]).join('');
const CONTACT = /(\d[\s-]?){10}|[^\s@]+@[^\s@]+\.\w+/;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function applyPro(pro: ProSnapshot, a: ProAction, user: User | null, at = nowIso()): ProResult {
  const base = (p: string) => ({ id: uid(p), createdAt: at, updatedAt: at });
  const today = at.slice(0, 10);
  const signedIn = () => user ?? fail('Please sign in to continue.', 401);
  const staff = (p: Permission) => { const u = signedIn(); if (!isStaff(u.role) || !can(u.role, p)) deny(); return u; };
  const get = <T extends { id: string }>(xs: T[], id: string, what: string): T => xs.find(x => x.id === id) ?? fail(`${what} not found.`, 404);
  const own = (): Contractor => {
    const u = signedIn();
    if (u.role !== 'contractor') deny();
    const c = pro.contractors.find(x => x.userId === u.id) ?? fail('Register your business first.', 404);
    if (c.status === 'suspended') fail('Your contractor profile is suspended. Contact support.', 403);
    return c;
  };
  const touch = (x: { updatedAt: string }) => { x.updatedAt = at; };
  const log = (p: ConstructionProject, o: Partial<ProjectVerification>) => {
    const e: ProjectVerification = { ...base('pve'), projectId: p.id, kind: 'stage', from: null, stage: p.stage, note: '', contractorNote: '', evidence: [], call: null, actorId: user?.id ?? '', actorName: user?.name ?? '', ...o };
    pro.projectVerifications.push(e); return e;
  };
  const move = (p: ConstructionProject, to: ConstructionProject['stage'], note: string, contractorNote: string) => {
    const from = p.stage; p.stage = to; touch(p);
    if (to !== 'verified') { p.verifiedAt = null; p.consentPublish = false; p.consentLocality = false; }
    return log(p, { from, note, contractorNote });
  };
  const moderation = (reviewId: string, contractorId: string, o: Partial<ProSnapshot['reviewModerations'][number]>) => {
    const m: ProSnapshot['reviewModerations'][number] = { ...base('mod'), reviewId, contractorId, kind: 'decision', action: 'publish', reason: '', details: '', evidence: [], status: 'closed', resolution: '', actorId: user?.id ?? '', actorName: user?.name ?? '', ...o };
    pro.reviewModerations.push(m); return m;
  };

  switch (a.type) {
    /* ---------- contractor ---------- */
    case 'contractor.save': {
      const u = signedIn(); if (u.role !== 'contractor') deny();
      const d = a.data, year = Number(today.slice(0, 4));
      const cur = pro.contractors.find(x => x.userId === u.id);
      if (cur) own();
      place(d.city, d.state);
      const next = {
        businessName: text(d.businessName, 'Business name', 2, 150), ownerName: text(d.ownerName, 'Owner name', 2, 120), about: text(d.about, 'About', 40, 2000), cover: d.cover ? safeUrl(d.cover) : '',
        businessType: oneOf(d.businessType, 'business type', ['individual', 'proprietorship', 'partnership', 'llp', 'private_limited']), establishedYear: int(d.establishedYear, 'Year established', 1950, year), teamSize: int(d.teamSize, 'Team size', 1, 100000),
        city: d.city, state: d.state, pincode: /^[1-9]\d{5}$/.test(d.pincode) ? d.pincode : fail('Enter a valid 6-digit PIN code.'), budgetMin: amount(d.budgetMin, 'Minimum project budget', 0), budgetMax: amount(d.budgetMax, 'Maximum project budget'),
        address: text(d.address, 'Office address', 5, 400), gstin: text(d.gstin, 'GSTIN', 0, 15).toUpperCase(), email: email(d.email), phone: phone(d.phone), showPhone: !!d.showPhone,
      };
      if (next.budgetMax <= next.budgetMin) fail('Maximum budget must be more than the minimum.');
      if (!d.specialisations.length) fail('Select at least one specialisation.');
      if (!d.areas.length || d.areas.length > 60) fail('Add between 1 and 60 service locations.');
      if (next.gstin && pro.contractors.some(x => x !== cur && x.gstin === next.gstin)) fail('This GSTIN is already registered to another contractor.', 409);
      if (cur && (cur.status === 'verified' || cur.status === 'pending')) for (const k of ['businessName', 'gstin', 'businessType', 'establishedYear'] as const) if (cur[k] !== next[k]) fail('Verified business details cannot be changed here. Contact support to update them.', 403);
      let c = cur;
      if (!c) {
        const stem = next.businessName.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contractor';
        let slug = stem; for (let i = 2; RESERVED_SLUGS.includes(slug) || pro.contractors.some(x => x.slug === slug); i++) slug = `${stem}-${i}`;
        c = { ...base('con'), userId: u.id, slug, status: 'draft', verificationNote: '', verifiedAt: null, sponsoredUntil: null, sponsorReference: '', demo: true, ...next };
        pro.contractors.push(c);
      } else { Object.assign(c, next); touch(c); }
      const id = c.id;
      pro.contractorSpecialisations = pro.contractorSpecialisations.filter(s => s.contractorId !== id);
      for (const cat of WORK_CATEGORIES) { const s = d.specialisations.find(x => x.category === cat); if (s) pro.contractorSpecialisations.push({ ...base('spe'), contractorId: id, category: cat, services: [...new Set(s.services.map(x => text(x, 'Service', 2, 60)))].slice(0, 12) }); }
      pro.serviceAreas = pro.serviceAreas.filter(s => s.contractorId !== id);
      const seen = new Set<string>();
      for (const s of d.areas) { place(s.city, s.state); const locality = text(s.locality, 'Locality', 0, 80), k = `${s.city}|${locality.toLowerCase()}`; if (!seen.has(k)) { seen.add(k); pro.serviceAreas.push({ ...base('are'), contractorId: id, state: s.state, city: s.city, locality }); } }
      return { id };
    }
    case 'contractor.submit': {
      const c = own();
      if (c.status !== 'draft' && c.status !== 'rejected') fail('Your profile has already been submitted.');
      if (!pro.contractorDocuments.some(d => d.contractorId === c.id && d.status !== 'rejected' && ['gst', 'udyam', 'licence'].includes(d.kind))) fail('Upload a GST certificate, Udyam registration or trade licence first.');
      c.status = 'pending'; touch(c); return { id: c.id };
    }
    case 'document.add': {
      const c = own();
      if (pro.contractorDocuments.filter(d => d.contractorId === c.id).length >= 20) fail('You can keep up to 20 documents.');
      const d = { ...base('doc'), contractorId: c.id, kind: oneOf(a.kind, 'document type', DOCUMENT_KINDS.map(x => x.id)), name: text(a.name, 'File name', 1, 200), url: safeUrl(a.url), status: 'submitted' as const, note: '', reviewedAt: null };
      pro.contractorDocuments.push(d); return { id: d.id };
    }
    case 'document.remove': {
      const c = own(); const d = get(pro.contractorDocuments, a.id, 'Document');
      if (d.contractorId !== c.id) fail('Document not found.', 404);
      if (d.status === 'accepted') fail('Accepted documents stay on file.');
      pro.contractorDocuments = pro.contractorDocuments.filter(x => x !== d); return { id: d.id };
    }
    case 'project.save': {
      const c = own(), d = a.data;
      let p = a.id ? get(pro.constructionProjects, a.id, 'Project') : undefined;
      if (p && p.contractorId !== c.id) fail('Project not found.', 404);
      if (p && !projectEditable(p.stage)) fail('This project is being verified and cannot be changed.');
      if (p && pro.customerReviews.some(r => r.projectId === p!.id)) fail('A project with a customer review cannot be changed. Contact support.');
      place(d.city, d.state);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.completedOn) || d.completedOn > today || d.completedOn < '1990-01-01') fail('Enter a completion date in the past.');
      if (!d.contactConsent) fail('Confirm that your customer agreed to be contacted by MaterialsCart.');
      if (!d.media.length || d.media.length > 12) fail('Add between 1 and 12 photographs.');
      if (d.materials.length > 30) fail('Add up to 30 materials.');
      if (phone(d.customerPhone) === c.phone) fail('Enter your customer’s number, not your own.');
      const next = {
        title: text(d.title, 'Project title', 5, 120), description: text(d.description, 'Description', 20, 2000), category: oneOf(d.category, 'category', WORK_CATEGORIES), projectType: text(d.projectType, 'Project type', 2, 60), city: d.city, state: d.state, locality: text(d.locality, 'Locality', 2, 80),
        builtUpSqft: int(d.builtUpSqft, 'Built-up area', 20, 1e7), floors: int(d.floors, 'Floors', 1, 100), approxCost: amount(d.approxCost, 'Approximate cost', 10000), durationMonths: int(d.durationMonths, 'Duration', 1, 180), completedOn: d.completedOn,
        siteAddress: text(d.siteAddress, 'Site address', 5, 400), customerName: text(d.customerName, 'Customer name', 2, 120), customerPhone: d.customerPhone, customerEmail: email(d.customerEmail, false),
        materials: d.materials.map(m => ({ name: text(m.name, 'Material', 2, 80), brand: text(m.brand, 'Brand', 0, 80), verified: false })),
      };
      const created = !p, resubmitted = p?.stage === 'rejected';
      if (!p) { p = { ...base('cpr'), contractorId: c.id, stage: 'submitted', verifiedAt: null, customerUserId: null, inviteCode: '', consentPublish: false, consentLocality: false, ...next }; pro.constructionProjects.push(p); } else { Object.assign(p, next); touch(p); }
      const id = p.id;
      pro.projectMedia = pro.projectMedia.filter(m => m.projectId !== id);
      d.media.forEach((m, order) => pro.projectMedia.push({ ...base('med'), projectId: id, url: safeUrl(m.url), caption: text(m.caption, 'Caption', 0, 120), order }));
      if (resubmitted) { p.customerUserId = null; p.inviteCode = ''; }
      if (resubmitted) move(p, 'submitted', '', 'Resubmitted with changes'); else if (created) log(p, { contractorNote: 'Submitted for verification' });
      return { id };
    }
    case 'project.remove': {
      const c = own(), p = get(pro.constructionProjects, a.id, 'Project');
      if (p.contractorId !== c.id) fail('Project not found.', 404);
      // Otherwise a contractor could delete a project to erase its review.
      if (!projectEditable(p.stage) || pro.customerReviews.some(r => r.projectId === p.id)) fail('Projects under verification or with a review cannot be removed.');
      pro.constructionProjects = pro.constructionProjects.filter(x => x !== p); pro.projectMedia = pro.projectMedia.filter(m => m.projectId !== p.id); pro.projectVerifications = pro.projectVerifications.filter(v => v.projectId !== p.id);
      return { id: p.id };
    }
    case 'review.reply': {
      const c = own(), r = get(pro.customerReviews, a.id, 'Review');
      if (r.contractorId !== c.id || r.status !== 'published') fail('Review not found.', 404);
      const reply = text(a.text, 'Response', 5, 1000);
      // Replies are published without moderation, so contact details are refused up front.
      if (CONTACT.test(reply)) fail('Remove phone numbers and email addresses from your response.');
      r.reply = { text: reply, at }; touch(r); return { id: r.id };
    }
    case 'review.dispute': {
      const c = own(), r = get(pro.customerReviews, a.id, 'Review');
      if (r.contractorId !== c.id || r.status !== 'published') fail('Review not found.', 404);
      if (pro.reviewModerations.some(m => m.reviewId === r.id && m.kind === 'dispute')) fail('This review has already been disputed.', 409);
      // The review stays public while the dispute is open, so disputes cannot be used to hide feedback.
      return { id: moderation(r.id, c.id, { kind: 'dispute', action: 'dispute', status: 'open', reason: oneOf(a.reason, 'reason', DISPUTE_REASONS.map(x => x.id)), details: text(a.details, 'Details', 20, 2000), evidence: files(a.evidence) }).id };
    }
    case 'enquiry.update': case 'enquiry.quote': {
      const e = get(pro.contractorEnquiries, a.id, 'Enquiry'), u = signedIn();
      if (!(isStaff(u.role) && can(u.role, 'professionals')) && own().id !== e.contractorId) fail('Enquiry not found.', 404);
      if (['accepted', 'declined', 'closed'].includes(e.status) && !(a.type === 'enquiry.update' && e.status === 'accepted' && a.status === 'closed')) fail('This enquiry is closed.');
      if (a.type === 'enquiry.quote') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(a.validUntil) || a.validUntil < today) fail('Choose a validity date from today onwards.');
        e.quote = { amount: amount(a.amount, 'Quotation amount', 1000), durationMonths: int(a.durationMonths, 'Duration', 1, 180), validUntil: a.validUntil, note: text(a.note, 'Note', 0, 2000), at }; e.status = 'quoted';
      } else { e.status = oneOf(a.status, 'status', ['contacted', 'declined', 'closed']); e.contractorNote = text(a.note, 'Note', 0, 1000); }
      touch(e); return { id: e.id };
    }

    /* ---------- customer ---------- */
    case 'enquiry.create': {
      const d = a.data, ids = [...new Set(a.contractorIds)];
      if (user && user.role !== 'customer' && user.role !== 'contractor') fail('Sign in as a customer to request a quotation.', 403);
      if (!ids.length || ids.length > 4) fail('Choose between 1 and 4 contractors.');
      if (!d.consentShare) fail('Agree to share your contact details with the contractors you selected.');
      place(d.city, d.state);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.startBy) || d.startBy < today) fail('Choose a start date from today onwards.');
      const data = {
        name: text(d.name, 'Name', 2, 120), phone: phone(d.phone), email: email(d.email), category: oneOf(d.category, 'type of work', WORK_CATEGORIES), city: d.city, state: d.state, locality: text(d.locality, 'Locality', 0, 80),
        areaSqft: int(d.areaSqft, 'Area', 0, 1e7), budget: amount(d.budget, 'Budget', 0, BUDGETS[BUDGETS.length - 1].max), startBy: d.startBy, message: text(d.message, 'Project details', 20, 2000), consentShare: true,
      };
      let first: ProResult | null = null, n = 0;
      for (const id of ids) {
        const c = get(pro.contractors, id, 'Contractor');
        if (c.status !== 'verified') fail(`${c.businessName} cannot receive enquiries yet.`);
        if (user && c.userId === user.id) fail('You cannot send an enquiry to your own business.');
        if (pro.contractorEnquiries.some(e => e.contractorId === id && ['new', 'contacted'].includes(e.status) && (user ? e.userId === user.id : e.phone === data.phone))) continue;
        const e = { ...base('enq'), number: `CE${String(3001 + pro.contractorEnquiries.length)}`, contractorId: id, userId: user?.id ?? null, ...data, status: 'new' as const, quote: null, contractorNote: '' };
        pro.contractorEnquiries.push(e); n++; first ??= { id: e.id, number: e.number };
      }
      if (!first) return fail('You already have an open enquiry with this contractor.', 409);
      return { ...first, count: n };
    }
    case 'enquiry.respond': {
      const u = signedIn(), e = get(pro.contractorEnquiries, a.id, 'Enquiry');
      if (e.userId !== u.id) fail('Enquiry not found.', 404);
      if (['accepted', 'declined', 'closed'].includes(e.status)) fail('This enquiry is closed.');
      if (a.decision !== 'closed' && e.status !== 'quoted') fail('There is no quotation to respond to yet.');
      if (a.decision === 'accepted' && e.quote!.validUntil < today) fail('This quotation has expired. Ask the contractor for a new one.');
      e.status = oneOf(a.decision, 'decision', ['accepted', 'declined', 'closed']); touch(e); return { id: e.id };
    }
    case 'review.redeem': {
      const u = signedIn(), code = squash(a.code).toUpperCase();
      if (u.role !== 'customer' && u.role !== 'contractor') deny();
      const p = code.length === 10 ? pro.constructionProjects.find(x => x.inviteCode === code && x.stage === 'verified') : undefined;
      if (!p) return fail('This code is not valid. Check it, or ask our team for a new one.', 404);
      if (get(pro.contractors, p.contractorId, 'Contractor').userId === u.id) fail('Contractors cannot review their own projects.', 403);
      p.customerUserId = u.id; p.inviteCode = ''; touch(p); return { id: p.id };
    }
    case 'review.submit': {
      const u = signedIn(), d = a.data;
      const p = pro.constructionProjects.find(x => x.id === a.projectId && x.customerUserId === u.id) ?? fail('Only the verified customer of a project can review it.', 403);
      if (p.stage !== 'verified') fail('Reviews open once the project is verified.');
      const c = get(pro.contractors, p.contractorId, 'Contractor');
      if (c.userId === u.id) fail('Contractors cannot review their own projects.', 403);
      if (!d.consentPublish) fail('Your consent is needed to publish this review.');
      const ratings = Object.fromEntries(CRITERIA.map(k => [k.id, int(d.ratings[k.id], k.label, 1, 5)])) as unknown as typeof d.ratings;
      const body = text(d.text, 'Review', 30, 3000);
      let r = pro.customerReviews.find(x => x.projectId === p.id);
      if (r && r.userId !== u.id) fail('This project already has a review.', 409);
      if (r?.status === 'removed') fail('This review was removed by our team. Contact support if you disagree.', 403);
      if (r?.status === 'published' || r?.status === 'pending') fail('You have already reviewed this project. Withdraw it first to write a new one.', 409);
      const next = { displayName: d.consentName ? shortName(u.name) : 'Verified customer', ratings, text: body, consentPublish: true, consentName: !!d.consentName, consentAt: at, status: 'pending' as const, publishedAt: null, reply: null };
      if (r) { Object.assign(r, next); touch(r); } else { r = { ...base('rev'), projectId: p.id, contractorId: c.id, userId: u.id, ...next }; pro.customerReviews.push(r); }
      const independent = u.phone !== c.phone && u.email.toLowerCase() !== c.email.toLowerCase();
      const flags = [
        !independent && 'Reviewer contact details match the contractor',
        pro.customerReviews.some(x => x !== r && squash(x.text) === squash(body)) && 'Same text as another review',
        CONTACT.test(body) && 'May contain a phone number or email',
        Date.parse(at) - Date.parse(u.createdAt) < 7 * 86400e3 && 'Reviewer account is less than a week old',
        u.phone !== p.customerPhone && u.email.toLowerCase() !== p.customerEmail.toLowerCase() && 'Reviewer account differs from the contact on the project',
      ].filter((x): x is string => !!x);
      const rid = r.id;
      pro.reviewVerifications = pro.reviewVerifications.filter(v => v.reviewId !== rid);
      pro.reviewVerifications.push({ ...base('rve'), reviewId: rid, projectId: p.id, userId: u.id, method: 'invite_code', checks: { projectVerified: true, customerLinked: true, independent, consentRecorded: true }, flags });
      return { id: rid };
    }
    case 'review.withdraw': {
      const u = signedIn(), r = get(pro.customerReviews, a.id, 'Review');
      if (r.userId !== u.id) fail('Review not found.', 404);
      if (r.status !== 'published' && r.status !== 'pending') fail('This review is not active.');
      r.status = 'withdrawn'; r.publishedAt = null; r.consentPublish = false; touch(r);
      for (const m of pro.reviewModerations) if (m.reviewId === r.id && m.status === 'open') { m.status = 'dismissed'; m.resolution = 'The customer withdrew the review.'; touch(m); }
      return { id: r.id };
    }

    /* ---------- staff ---------- */
    case 'contractor.decide': {
      staff('professionals'); const c = get(pro.contractors, a.id, 'Contractor');
      const from: Record<string, string[]> = { verified: ['pending', 'rejected', 'suspended'], rejected: ['pending'], suspended: ['verified'] };
      if (!from[a.decision]?.includes(c.status)) fail(`A ${c.status} contractor cannot be ${a.decision}.`);
      if (a.decision === 'verified') {
        const docs = pro.contractorDocuments.filter(d => d.contractorId === c.id);
        if (!docs.some(d => d.status === 'accepted' && ['gst', 'udyam', 'licence'].includes(d.kind))) fail('Accept a GST, Udyam or licence document first.');
        if (docs.some(d => d.status === 'submitted')) fail('Review every document first.');
        c.verifiedAt = at;
      }
      c.verificationNote = text(a.note, 'Note', a.decision === 'verified' ? 0 : 5, 1000); c.status = a.decision;
      if (a.decision !== 'verified') { c.verifiedAt = null; c.sponsoredUntil = null; }
      touch(c); return { id: c.id };
    }
    case 'document.decide': {
      staff('professionals'); const d = get(pro.contractorDocuments, a.id, 'Document');
      d.note = text(a.note, 'Reason', a.status === 'rejected' ? 5 : 0, 500); d.status = oneOf(a.status, 'decision', ['accepted', 'rejected']); d.reviewedAt = at; touch(d); return { id: d.id };
    }
    case 'verification.log': {
      staff('project_verification'); const p = get(pro.constructionProjects, a.projectId, 'Project');
      const kind = oneOf(a.kind, 'entry type', ['note', 'call', 'site_visit']), evidence = files(a.evidence), note = text(a.note, 'Notes', 3, 4000);
      if (kind !== 'note' && ['submitted', 'documentation_review', 'rejected'].includes(p.stage)) fail('Complete the documentation review first.');
      if (kind === 'site_visit' && p.stage === 'customer_contact_pending') fail('Confirm the project with the customer before a site check.');
      if (kind === 'site_visit' && !evidence.length) fail('Attach at least one photograph or file from the site check.');
      let call = null;
      if (kind === 'call') {
        const k = a.call ?? fail('Record the outcome of the call.');
        const yes = oneOf(k.outcome, 'call outcome', ['confirmed', 'no_answer', 'call_back', 'denied']) === 'confirmed';
        call = { outcome: k.outcome, spokeTo: text(k.spokeTo, 'Person spoken to', yes ? 2 : 0, 120), consentPublish: yes && !!k.consentPublish, consentLocality: yes && !!k.consentPublish && !!k.consentLocality };
      }
      const e = log(p, { kind, note, evidence, call });
      if (p.stage === 'verified' && call && ['confirmed', 'denied'].includes(call.outcome)) {
        if (call.consentPublish) { p.consentLocality = call.consentLocality; touch(p); }
        else move(p, 'documentation_review', 'Unpublished automatically: customer consent is no longer in place.', 'This project is unpublished while we check details with the customer.');
      }
      return { id: e.id };
    }
    case 'verification.advance': {
      staff('project_verification'); const p = get(pro.constructionProjects, a.projectId, 'Project');
      const entries = pro.projectVerifications.filter(v => v.projectId === p.id);
      const block = stageBlocker(p, a.to, { log: entries, photos: pro.projectMedia.filter(m => m.projectId === p.id).length, contractor: pro.contractors.find(c => c.id === p.contractorId) });
      if (block) fail(block);
      const forContractor = text(a.contractorNote, 'Reason for the contractor', a.to === 'rejected' ? 10 : 0, 1000);
      move(p, a.to, text(a.note, 'Notes', 0, 4000), forContractor);
      if (a.to === 'verified') {
        const call = lastCall(entries)!;
        p.verifiedAt = at; p.consentPublish = true; p.consentLocality = call.consentLocality;
        p.materials = p.materials.map((m, i) => ({ ...m, verified: !!a.verifiedMaterials?.includes(i) }));
        if (!p.customerUserId && !p.inviteCode) p.inviteCode = inviteCode();
      }
      return { id: p.id };
    }
    case 'verification.invite': {
      staff('project_verification'); const p = get(pro.constructionProjects, a.projectId, 'Project');
      if (p.stage !== 'verified') fail('Verify the project first.');
      if (pro.customerReviews.some(r => r.projectId === p.id)) fail('This project already has a review.');
      p.customerUserId = null; p.inviteCode = inviteCode(); touch(p); log(p, { kind: 'note', note: 'Issued a new review invite code.' }); return { id: p.id };
    }
    case 'review.moderate': {
      staff('review_moderation'); const r = get(pro.customerReviews, a.id, 'Review');
      const from: Record<string, string[]> = { publish: ['pending', 'rejected', 'removed'], reject: ['pending'], remove: ['published'], remove_reply: ['published'] };
      if (!from[a.decision]?.includes(r.status)) fail(`A ${r.status} review cannot be changed this way.`);
      const reason = a.decision === 'publish' ? '' : oneOf(a.reason, 'reason', REMOVAL_REASONS.map(x => x.id));
      const details = text(a.details, 'Explanation', a.decision === 'publish' ? 0 : 10, 1000);
      if (a.decision === 'publish') {
        const v = pro.reviewVerifications.find(x => x.reviewId === r.id);
        if (!v || !Object.values(v.checks).every(Boolean)) fail('This review has not passed relationship checks and cannot be published.');
        if (!r.consentPublish) fail('The customer has not consented to publication.');
        if (pro.constructionProjects.find(p => p.id === r.projectId)?.stage !== 'verified') fail('The project is no longer verified.');
        r.status = 'published'; r.publishedAt = at;
      } else if (a.decision === 'remove_reply') r.reply = null;
      else {
        r.status = a.decision === 'reject' ? 'rejected' : 'removed'; r.publishedAt = null;
        for (const m of pro.reviewModerations) if (m.reviewId === r.id && m.status === 'open') { m.status = 'upheld'; m.resolution = details; touch(m); }
      }
      touch(r); moderation(r.id, r.contractorId, { action: a.decision, reason, details }); return { id: r.id };
    }
    case 'dispute.resolve': {
      staff('review_moderation'); const m = get(pro.reviewModerations, a.id, 'Dispute');
      if (m.kind !== 'dispute' || m.status !== 'open') fail('This dispute is already resolved.');
      m.status = oneOf(a.outcome, 'outcome', ['upheld', 'dismissed']); m.resolution = text(a.resolution, 'Resolution', 10, 2000); touch(m);
      if (a.outcome === 'upheld') { const r = get(pro.customerReviews, m.reviewId, 'Review'); r.status = 'removed'; r.publishedAt = null; touch(r); moderation(r.id, r.contractorId, { action: 'remove', reason: m.reason, details: m.resolution }); }
      return { id: m.id };
    }
    case 'sponsor.set': {
      staff('sponsorship'); const c = get(pro.contractors, a.contractorId, 'Contractor');
      if (a.until === null) { c.sponsoredUntil = null; touch(c); return { id: c.id }; }
      if (c.status !== 'verified') fail('Only verified contractors can be sponsored.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.until) || a.until < today) fail('Choose an end date from today onwards.');
      c.sponsoredUntil = a.until; c.sponsorReference = text(a.reference, 'Payment or contract reference', 3, 120); touch(c); return { id: c.id };
    }
    default: return fail('Unknown action.');
  }
}

/** Blanks everything a caller is not entitled to see. */
export function scopePro(pro: ProSnapshot, u: User | null, now = Date.now()): ProSnapshot {
  const today = new Date(now).toISOString().slice(0, 10);
  const st = (p: Permission) => !!u && isStaff(u.role) && can(u.role, p);
  const manage = st('professionals'), verify = st('project_verification'), moderate = st('review_moderation'), sponsor = st('sponsorship'), team = manage || verify || moderate || sponsor;
  const mine = u?.role === 'contractor' ? pro.contractors.find(c => c.userId === u.id)?.id : undefined;
  const me = u?.id ?? '';
  const status = new Map(pro.contractors.map(c => [c.id, c.status]));

  const myEnquiries = pro.contractorEnquiries.filter(e => manage || (!!me && e.userId === me) || (!!mine && e.contractorId === mine));
  const isPublic = (p: ConstructionProject) => p.stage === 'verified' && p.consentPublish && status.get(p.contractorId) === 'verified';
  const linked = (p: ConstructionProject) => !!me && p.customerUserId === me;
  const projects = pro.constructionProjects.filter(p => verify || moderate || p.contractorId === mine || linked(p) || isPublic(p)).map((p): ConstructionProject => {
    if (verify) return p;
    if (p.contractorId === mine) return { ...p, inviteCode: '', customerUserId: null };
    return { ...p, siteAddress: '', customerName: '', customerPhone: '', customerEmail: '', inviteCode: '', customerUserId: linked(p) ? me : null, locality: p.consentLocality || linked(p) ? p.locality : '', materials: p.materials.filter(m => m.verified) };
  });
  const pids = new Set(projects.map(p => p.id)), openPids = new Set(pro.constructionProjects.filter(isPublic).map(p => p.id));
  const needed = new Set([...myEnquiries.map(e => e.contractorId), ...projects.map(p => p.contractorId)]);
  const contractors = pro.contractors.filter(c => team || c.id === mine || c.status === 'verified' || c.status === 'pending' || needed.has(c.id)).map((c): Contractor => {
    const sponsoredUntil = c.sponsoredUntil && c.sponsoredUntil >= today ? c.sponsoredUntil : null;
    if (team) return { ...c, sponsorReference: sponsor ? c.sponsorReference : '' };
    if (c.id === mine) return { ...c, sponsoredUntil, sponsorReference: '' };
    return { ...c, sponsoredUntil, userId: null, address: '', gstin: '', email: '', phone: c.showPhone && c.status === 'verified' ? c.phone : '', verificationNote: '', sponsorReference: '' };
  });
  const cids = new Set(contractors.map(c => c.id));
  const reviews = pro.customerReviews.filter(r => moderate || (!!me && r.userId === me) || (r.status === 'published' && openPids.has(r.projectId)) || (r.status === 'published' && r.contractorId === mine))
    .map(r => (moderate || r.userId === me ? r : { ...r, userId: '', consentAt: '' }));
  const myReviews = new Set(pro.customerReviews.filter(r => !!me && r.userId === me).map(r => r.id));
  return {
    contractors, projectMedia: pro.projectMedia.filter(m => pids.has(m.projectId)), constructionProjects: projects, customerReviews: reviews, contractorEnquiries: myEnquiries,
    contractorDocuments: pro.contractorDocuments.filter(d => manage || (!!mine && d.contractorId === mine)),
    contractorSpecialisations: pro.contractorSpecialisations.filter(s => cids.has(s.contractorId)), serviceAreas: pro.serviceAreas.filter(s => cids.has(s.contractorId)),
    projectVerifications: verify ? pro.projectVerifications : pro.projectVerifications.filter(v => v.kind === 'stage' && !!mine && projects.some(p => p.id === v.projectId && p.contractorId === mine))
      .map(v => ({ ...v, note: '', evidence: [], call: null, actorId: '', actorName: v.actorId === me ? v.actorName : 'MaterialsCart team' })),
    reviewVerifications: moderate ? pro.reviewVerifications : [],
    reviewModerations: moderate ? pro.reviewModerations : pro.reviewModerations.filter(m => (m.kind === 'dispute' && !!mine && m.contractorId === mine) || (m.kind === 'decision' && myReviews.has(m.reviewId)))
      .map(m => ({ ...m, actorId: '', actorName: '' })),
  };
}
