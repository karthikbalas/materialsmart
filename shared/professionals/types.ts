/** Domain types for the Find Professionals module. Kept apart from the shop types so either side can evolve alone. */
import type { Entity } from '../types';

export type WorkCategory = 'residential' | 'commercial' | 'renovation' | 'interior';

/**
 * Fields marked "private" are blanked by the API for anyone who is not entitled to them.
 * There are deliberately no rating or verified-count fields: both are derived from verified records.
 */
export interface Contractor extends Entity {
  /** Private. Null until the profile is linked to an account. */
  userId: string | null;
  slug: string; businessName: string; ownerName: string; about: string; cover: string;
  businessType: 'individual' | 'proprietorship' | 'partnership' | 'llp' | 'private_limited';
  establishedYear: number; teamSize: number; city: string; state: string; pincode: string;
  budgetMin: number; budgetMax: number;
  /** Private. */ address: string; gstin: string; email: string;
  /** Public only when showPhone is on. */ phone: string; showPhone: boolean;
  status: 'draft' | 'pending' | 'verified' | 'rejected' | 'suspended';
  /** Private. */ verificationNote: string;
  verifiedAt: string | null;
  /** Paid placement end date. Always labelled, never affects ratings or organic order. */
  sponsoredUntil: string | null;
  /** Private to staff. */ sponsorReference: string;
  demo: boolean;
}

export type DocumentKind = 'gst' | 'pan' | 'udyam' | 'licence' | 'insurance' | 'other';
export interface ContractorDocument extends Entity {
  contractorId: string; kind: DocumentKind; name: string; url: string;
  status: 'submitted' | 'accepted' | 'rejected'; note: string; reviewedAt: string | null;
}

export interface ContractorSpecialisation extends Entity { contractorId: string; category: WorkCategory; services: string[] }
/** Locality is empty when the whole city is served. */
export interface ServiceArea extends Entity { contractorId: string; state: string; city: string; locality: string }

export type VerificationStage = 'submitted' | 'documentation_review' | 'customer_contact_pending' | 'site_verification_pending' | 'verified' | 'rejected';

export interface MaterialUsed { name: string; brand: string; verified: boolean }

export interface ConstructionProject extends Entity {
  contractorId: string; title: string; description: string; category: WorkCategory; projectType: string;
  city: string; state: string;
  /** Public only with the customer's consent; otherwise only the city is shown. */ locality: string;
  builtUpSqft: number; floors: number; approxCost: number; durationMonths: number; completedOn: string;
  materials: MaterialUsed[]; stage: VerificationStage; verifiedAt: string | null;
  /** Private: contractor who entered them and verification staff only. */
  siteAddress: string; customerName: string; customerPhone: string; customerEmail: string;
  /** Private: account confirmed through a one-time invite code. */ customerUserId: string | null;
  /** Private to staff. */ inviteCode: string;
  /** Recorded by staff during the customer call. */
  consentPublish: boolean; consentLocality: boolean;
}

export interface ProjectMedia extends Entity { projectId: string; url: string; caption: string; order: number }

export interface FileRef { name: string; url: string }
export type CallOutcome = 'confirmed' | 'no_answer' | 'call_back' | 'denied';
export interface CustomerCall { outcome: CallOutcome; spokeTo: string; consentPublish: boolean; consentLocality: boolean }

/** One append-only log entry. Contractors only ever see stage changes and contractorNote. */
export interface ProjectVerification extends Entity {
  projectId: string; kind: 'stage' | 'note' | 'call' | 'site_visit'; from: VerificationStage | null; stage: VerificationStage;
  note: string; contractorNote: string; evidence: FileRef[]; call: CustomerCall | null; actorId: string; actorName: string;
}

export interface ReviewRatings { quality: number; timeline: number; budget: number; communication: number; afterService: number }
export interface CustomerReview extends Entity {
  projectId: string; contractorId: string;
  /** Private. */ userId: string;
  /** "Verified customer" unless the reviewer agreed to show their name. */ displayName: string;
  ratings: ReviewRatings; text: string; consentPublish: boolean; consentName: boolean; consentAt: string;
  status: 'pending' | 'published' | 'rejected' | 'removed' | 'withdrawn'; publishedAt: string | null;
  reply: { text: string; at: string } | null;
}

/** How the customer relationship was proven, plus automatic fraud signals for the moderator. */
export interface ReviewVerification extends Entity {
  reviewId: string; projectId: string; userId: string; method: 'invite_code';
  checks: { projectVerified: boolean; customerLinked: boolean; independent: boolean; consentRecorded: boolean };
  flags: string[];
}

export type RemovalReason = 'privacy' | 'abusive' | 'not_customer' | 'conflict_of_interest' | 'off_topic' | 'legal';
export type DisputeReason = 'factual_error' | 'not_customer' | 'privacy' | 'abusive' | 'other';
export interface ReviewModeration extends Entity {
  reviewId: string; contractorId: string; kind: 'decision' | 'dispute';
  action: 'publish' | 'reject' | 'remove' | 'remove_reply' | 'dispute';
  reason: string; details: string; evidence: FileRef[];
  status: 'closed' | 'open' | 'upheld' | 'dismissed'; resolution: string; actorId: string; actorName: string;
}

export interface EnquiryQuote { amount: number; durationMonths: number; validUntil: string; note: string; at: string }
export interface ContractorEnquiry extends Entity {
  number: string; contractorId: string; userId: string | null; name: string; phone: string; email: string;
  category: WorkCategory; city: string; state: string; locality: string; areaSqft: number; budget: number;
  startBy: string; message: string; consentShare: boolean;
  status: 'new' | 'contacted' | 'quoted' | 'accepted' | 'declined' | 'closed';
  quote: EnquiryQuote | null; contractorNote: string;
}

/* ---------- API contract ---------- */
export interface ProCollections {
  contractors: Contractor; contractorDocuments: ContractorDocument; contractorSpecialisations: ContractorSpecialisation; serviceAreas: ServiceArea;
  constructionProjects: ConstructionProject; projectMedia: ProjectMedia; projectVerifications: ProjectVerification;
  customerReviews: CustomerReview; reviewVerifications: ReviewVerification; reviewModerations: ReviewModeration; contractorEnquiries: ContractorEnquiry;
}
export type ProSnapshot = { [K in keyof ProCollections]: ProCollections[K][] };

export type ContractorInput = Pick<Contractor, 'businessName' | 'ownerName' | 'about' | 'cover' | 'businessType' | 'establishedYear' | 'teamSize' | 'city' | 'state' | 'pincode' | 'budgetMin' | 'budgetMax' | 'address' | 'gstin' | 'email' | 'phone' | 'showPhone'> & {
  specialisations: { category: WorkCategory; services: string[] }[];
  areas: { state: string; city: string; locality: string }[];
};
export type ProjectInput = Pick<ConstructionProject, 'title' | 'description' | 'category' | 'projectType' | 'city' | 'state' | 'locality' | 'builtUpSqft' | 'floors' | 'approxCost' | 'durationMonths' | 'completedOn' | 'siteAddress' | 'customerName' | 'customerPhone' | 'customerEmail'> & {
  materials: { name: string; brand: string }[]; media: { url: string; caption: string }[];
  /** The contractor confirms the customer agreed to be contacted. */ contactConsent: boolean;
};
export type EnquiryInput = Pick<ContractorEnquiry, 'name' | 'phone' | 'email' | 'category' | 'city' | 'state' | 'locality' | 'areaSqft' | 'budget' | 'startBy' | 'message' | 'consentShare'>;
export type ReviewInput = Pick<CustomerReview, 'ratings' | 'text' | 'consentPublish' | 'consentName'>;

/** Every write goes through a named command, so ratings, stages and consent can never be set directly. */
export type ProAction =
  // Contractor
  | { type: 'contractor.save'; data: ContractorInput }
  | { type: 'contractor.submit' }
  | { type: 'document.add'; kind: DocumentKind; name: string; url: string }
  | { type: 'document.remove'; id: string }
  | { type: 'project.save'; id?: string; data: ProjectInput }
  | { type: 'project.remove'; id: string }
  | { type: 'review.reply'; id: string; text: string }
  | { type: 'review.dispute'; id: string; reason: DisputeReason; details: string; evidence: FileRef[] }
  | { type: 'enquiry.update'; id: string; status: 'contacted' | 'declined' | 'closed'; note: string }
  | { type: 'enquiry.quote'; id: string; amount: number; durationMonths: number; validUntil: string; note: string }
  // Customer
  | { type: 'enquiry.create'; contractorIds: string[]; data: EnquiryInput }
  | { type: 'enquiry.respond'; id: string; decision: 'accepted' | 'declined' | 'closed' }
  | { type: 'review.redeem'; code: string }
  | { type: 'review.submit'; projectId: string; data: ReviewInput }
  | { type: 'review.withdraw'; id: string }
  // Staff
  | { type: 'contractor.decide'; id: string; decision: 'verified' | 'rejected' | 'suspended'; note: string }
  | { type: 'document.decide'; id: string; status: 'accepted' | 'rejected'; note: string }
  | { type: 'verification.log'; projectId: string; kind: 'note' | 'call' | 'site_visit'; note: string; evidence: FileRef[]; call?: CustomerCall }
  | { type: 'verification.advance'; projectId: string; to: VerificationStage; note: string; contractorNote: string; verifiedMaterials?: number[] }
  | { type: 'verification.invite'; projectId: string }
  | { type: 'review.moderate'; id: string; decision: 'publish' | 'reject' | 'remove' | 'remove_reply'; reason: string; details: string }
  | { type: 'dispute.resolve'; id: string; outcome: 'upheld' | 'dismissed'; resolution: string }
  | { type: 'sponsor.set'; contractorId: string; until: string | null; reference: string };
export interface ProResult { id: string; number?: string; count?: number }
