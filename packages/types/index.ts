/**
 * Shared domain types for the Rayne Opportunities platform.
 *
 * This package is the contract between apps/api (producer) and apps/web
 * (consumer). Neither app imports the other's internals — they only agree
 * on these shapes, so frontend and backend can be developed, deployed and
 * scaled independently.
 *
 * These enums intentionally mirror the enums in packages/db/prisma/schema.prisma.
 * Prisma enums are the source of truth for storage; keep this file in sync
 * when the schema changes (see ARCHITECTURE.md → "Type contract").
 */

// ---------------------------------------------------------------------------
// Controlled taxonomy
// ---------------------------------------------------------------------------

export const OPPORTUNITY_TYPES = [
  "FELLOWSHIP",
  "SCHOLARSHIP",
  "HACKATHON",
  "INNOVATION_CHALLENGE",
  "PITCH_COMPETITION",
  "TRAINING",
  "CONFERENCE",
  "VOLUNTEER",
  "RESEARCH",
  "INTERNSHIP",
  "GRANT",
  "FUNDING",
  "ACCELERATOR",
  "INCUBATOR",
  "EXCHANGE_PROGRAM",
  "COMPETITION",
  "YOUTH_PROGRAM",
  "LEADERSHIP_PROGRAM",
  "ENTREPRENEURSHIP_PROGRAM",
  "TECHNOLOGY_PROGRAM",
  "OTHER",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const LOCATION_FORMATS = ["ONLINE", "PHYSICAL", "HYBRID"] as const;
export type LocationFormat = (typeof LOCATION_FORMATS)[number];

/** Never infer this. Absence of a fee mention is UNKNOWN, not FREE. */
export const FEE_STATUSES = ["FREE", "PAID", "CONDITIONAL", "UNKNOWN"] as const;
export type FeeStatus = (typeof FEE_STATUSES)[number];

/** Never infer this. Absence of funding info is UNKNOWN, not SELF_FUNDED. */
export const FUNDING_STATUSES = [
  "FULLY_FUNDED",
  "PARTIALLY_FUNDED",
  "SELF_FUNDED",
  "UNKNOWN",
] as const;
export type FundingStatus = (typeof FUNDING_STATUSES)[number];

/** Used for every line in the "What's covered" breakdown (travel, meals, ...). */
export const COVERAGE_STATUSES = ["COVERED", "NOT_COVERED", "UNKNOWN"] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

export const VERIFICATION_STATUSES = [
  "VERIFIED",
  "PARTIALLY_VERIFIED",
  "NEEDS_REVIEW",
  "EXPIRED",
  "REJECTED",
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const CONFIDENCE_LEVELS = ["HIGH", "MEDIUM", "LOW", "UNKNOWN"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export const SOURCE_TYPES = [
  "OFFICIAL_ORGANIZATION",
  "UNIVERSITY",
  "GOVERNMENT",
  "NGO",
  "NEWSLETTER",
  "PUBLIC_DIRECTORY",
  "API",
  "RSS",
  "MANUAL",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SAVE_STATUSES = [
  "SAVED",
  "RESEARCHING",
  "PREPARING",
  "APPLIED",
  "INTERVIEW",
  "SELECTED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
] as const;
export type SaveStatus = (typeof SAVE_STATUSES)[number];

export const USER_ROLES = ["USER", "EDITOR", "ADMIN", "SUPER_ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

// ---------------------------------------------------------------------------
// Value objects
// ---------------------------------------------------------------------------

export interface Money {
  amount: number;
  currency: string; // ISO 4217, e.g. "USD"
}

export interface CoverageItem {
  key: string; // "travel" | "accommodation" | "meals" | "visa" | ...
  label: string;
  status: CoverageStatus;
  note?: string | null;
}

export interface EligibilityFacet {
  label: string;
  value: string;
}

export interface RequiredMaterial {
  label: string; // "CV", "Motivation letter", ...
  required: boolean;
}

export interface TimelineEvent {
  label: string; // "Applications open", "Deadline", "Selection", ...
  date: string | null; // ISO date, null when unspecified
  isEstimate?: boolean;
}

export interface EvidenceRef {
  fieldName: string;
  sourceUrl: string;
  sourceLabel: string;
  excerpt?: string | null;
  confidence: ConfidenceLevel;
  verifiedAt: string; // ISO date
}

export interface WinnerSummary {
  year: number;
  winnerName: string;
  team?: string | null;
  country?: string | null;
  project?: string | null;
  projectDescription?: string | null;
  prize?: string | null;
  sourceUrl?: string | null;
}

// ---------------------------------------------------------------------------
// API DTOs
// ---------------------------------------------------------------------------

export interface OrganizationSummary {
  id: string;
  slug: string;
  name: string;
  type: string | null;
  logoUrl?: string | null;
  website?: string | null;
  opportunityCount: number;
  verifiedOpportunityCount: number;
}

export interface CategorySummary {
  id: string;
  slug: string;
  name: string;
  opportunityCount: number;
}

/** Compact shape used on listing/search cards. */
export interface OpportunityCardDTO {
  id: string;
  slug: string;
  title: string;
  organization: { name: string; slug: string };
  type: OpportunityType;
  tags: string[];
  country: string | null;
  city: string | null;
  isGlobal: boolean;
  format: LocationFormat;
  applicationDeadline: string | null; // ISO date
  feeStatus: FeeStatus;
  fundingStatus: FundingStatus;
  travelCovered: CoverageStatus;
  prizeSummary: string | null;
  eligibilitySummary: string | null;
  opportunityScore: number | null;
  verificationStatus: VerificationStatus;
  isDemo: boolean;
  isExpired: boolean;
}

/** Full shape used on the opportunity detail page. */
export interface OpportunityDetailDTO extends OpportunityCardDTO {
  description: string;
  organizationDescription: string | null;
  officialWebsite: string | null;
  applicationUrl: string | null;
  sourceUrl: string | null;
  region: string | null;
  subcategory: string | null;
  dateDiscovered: string;
  dateLastVerified: string | null;

  applicationOpenDate: string | null;
  extendedDeadline: string | null;
  selectionAnnouncementDate: string | null;
  programStartDate: string | null;
  programEndDate: string | null;

  eligibility: EligibilityFacet[];
  eligibilityNotes: string | null;

  applicationFee: Money | null;
  participationFee: Money | null;
  feeNotes: string | null;

  fundingNotes: string | null;
  stipend: Money | null;
  grant: Money | null;
  prize: Money | null;

  coverage: CoverageItem[];
  benefits: string[];
  requiredMaterials: RequiredMaterial[];
  timeline: TimelineEvent[];
  applicationSteps: string[];

  bestSuitedFor: string[];
  beforeYouApplyWarnings: string[];

  completenessScore: number;
  scoreBreakdown: { label: string; impact: "positive" | "negative"; note: string }[];

  evidence: EvidenceRef[];
  winners: WinnerSummary[];
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface OpportunitySearchFilters {
  q?: string;
  organizationSlug?: string;
  type?: OpportunityType[];
  country?: string[];
  format?: LocationFormat[];
  feeStatus?: FeeStatus[];
  fundingStatus?: FundingStatus[];
  travelCovered?: boolean;
  accommodationCovered?: boolean;
  closingSoon?: boolean; // deadline within 14 days
  sort?: "relevance" | "deadline" | "newest" | "score";
  page?: number;
  pageSize?: number;
}
