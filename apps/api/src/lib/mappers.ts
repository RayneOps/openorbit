import type {
  CoverageItem,
  EligibilityFacet,
  EvidenceRef,
  Money,
  OpportunityCardDTO,
  OpportunityDetailDTO,
  RequiredMaterial,
  TimelineEvent,
  WinnerSummary,
} from "@rayne/types";

/**
 * The Prisma include shape shared by list and detail queries. Keeping this
 * centralized avoids drift between the query and the mapper below.
 */
export const opportunityCardInclude = {
  organization: { select: { name: true, slug: true } },
  tags: { include: { tag: true } },
  coverageItems: true,
} as const;

export const opportunityDetailInclude = {
  ...opportunityCardInclude,
  eligibilityFacets: { orderBy: { sortOrder: "asc" } },
  benefits: { orderBy: { sortOrder: "asc" } },
  requiredMaterials: { orderBy: { sortOrder: "asc" } },
  timelineEvents: { orderBy: { sortOrder: "asc" } },
  applicationSteps: { orderBy: { sortOrder: "asc" } },
  bestSuitedFor: { orderBy: { sortOrder: "asc" } },
  warnings: { orderBy: { sortOrder: "asc" } },
  scoreFactors: { orderBy: { sortOrder: "asc" } },
  evidence: true,
  winners: { orderBy: { year: "desc" } },
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyOpportunity = any;

function isExpired(opp: AnyOpportunity): boolean {
  if (opp.isExpiredOverride) return false;
  const deadline = opp.extendedDeadline ?? opp.applicationDeadline;
  if (!deadline) return false;
  return new Date(deadline).getTime() < Date.now();
}

function money(amount: number | null, currency: string | null): Money | null {
  if (amount == null || !currency) return null;
  return { amount, currency };
}

function coverageStatus(opp: AnyOpportunity, key: string): "COVERED" | "NOT_COVERED" | "UNKNOWN" {
  const item = (opp.coverageItems ?? []).find((c: AnyOpportunity) => c.key === key);
  return item?.status ?? "UNKNOWN";
}

export function toOpportunityCardDTO(opp: AnyOpportunity): OpportunityCardDTO {
  return {
    id: opp.id,
    slug: opp.slug,
    title: opp.title,
    organization: { name: opp.organization.name, slug: opp.organization.slug },
    type: opp.type,
    tags: (opp.tags ?? []).map((t: AnyOpportunity) => t.tag.name),
    country: opp.country,
    city: opp.city,
    isGlobal: opp.isGlobal,
    format: opp.format,
    applicationDeadline: opp.applicationDeadline
      ? new Date(opp.applicationDeadline).toISOString()
      : null,
    feeStatus: opp.feeStatus,
    fundingStatus: opp.fundingStatus,
    travelCovered: coverageStatus(opp, "travel"),
    prizeSummary: opp.prizeSummary,
    eligibilitySummary: opp.eligibilitySummary,
    opportunityScore: opp.opportunityScore ?? null,
    verificationStatus: opp.verificationStatus,
    isDemo: opp.isDemo,
    isExpired: isExpired(opp),
  };
}

export function toOpportunityDetailDTO(opp: AnyOpportunity): OpportunityDetailDTO {
  const card = toOpportunityCardDTO(opp);

  const eligibility: EligibilityFacet[] = (opp.eligibilityFacets ?? []).map((f: AnyOpportunity) => ({
    label: f.label,
    value: f.value,
  }));

  const coverage: CoverageItem[] = (opp.coverageItems ?? []).map((c: AnyOpportunity) => ({
    key: c.key,
    label: c.label,
    status: c.status,
    note: c.note,
  }));

  const requiredMaterials: RequiredMaterial[] = (opp.requiredMaterials ?? []).map(
    (m: AnyOpportunity) => ({ label: m.label, required: m.required }),
  );

  const timeline: TimelineEvent[] = (opp.timelineEvents ?? []).map((e: AnyOpportunity) => ({
    label: e.label,
    date: e.date ? new Date(e.date).toISOString() : null,
    isEstimate: e.isEstimate,
  }));

  const evidence: EvidenceRef[] = (opp.evidence ?? []).map((e: AnyOpportunity) => ({
    fieldName: e.fieldName,
    sourceUrl: e.sourceUrl,
    sourceLabel: e.sourceLabel,
    excerpt: e.excerpt,
    confidence: e.confidence,
    verifiedAt: new Date(e.verifiedAt).toISOString(),
  }));

  const winners: WinnerSummary[] = (opp.winners ?? []).map((w: AnyOpportunity) => ({
    year: w.year,
    winnerName: w.winnerName,
    team: w.team,
    country: w.country,
    project: w.project,
    projectDescription: w.projectDescription,
    prize: w.prize,
    sourceUrl: w.sourceUrl,
  }));

  return {
    ...card,
    description: opp.description,
    organizationDescription: opp.organization.description ?? null,
    officialWebsite: opp.officialWebsite,
    applicationUrl: opp.applicationUrl,
    sourceUrl: opp.sourceUrl,
    region: opp.region,
    subcategory: opp.subcategory,
    dateDiscovered: new Date(opp.dateDiscovered).toISOString(),
    dateLastVerified: opp.dateLastVerified ? new Date(opp.dateLastVerified).toISOString() : null,

    applicationOpenDate: opp.applicationOpenDate ? new Date(opp.applicationOpenDate).toISOString() : null,
    extendedDeadline: opp.extendedDeadline ? new Date(opp.extendedDeadline).toISOString() : null,
    selectionAnnouncementDate: opp.selectionAnnouncementDate
      ? new Date(opp.selectionAnnouncementDate).toISOString()
      : null,
    programStartDate: opp.programStartDate ? new Date(opp.programStartDate).toISOString() : null,
    programEndDate: opp.programEndDate ? new Date(opp.programEndDate).toISOString() : null,

    eligibility,
    eligibilityNotes: opp.eligibilityNotes,

    applicationFee: money(opp.applicationFeeAmount, opp.applicationFeeCurrency),
    participationFee: money(opp.participationFeeAmount, opp.participationFeeCurrency),
    feeNotes: opp.feeNotes,

    fundingNotes: opp.fundingNotes,
    stipend: money(opp.stipendAmount, opp.stipendCurrency),
    grant: money(opp.grantAmount, opp.grantCurrency),
    prize: money(opp.prizeAmount, opp.prizeCurrency),

    coverage,
    benefits: (opp.benefits ?? []).map((b: AnyOpportunity) => b.label),
    requiredMaterials,
    timeline,
    applicationSteps: (opp.applicationSteps ?? []).map((s: AnyOpportunity) => s.label),

    bestSuitedFor: (opp.bestSuitedFor ?? []).map((b: AnyOpportunity) => b.label),
    beforeYouApplyWarnings: (opp.warnings ?? []).map((w: AnyOpportunity) => w.label),

    completenessScore: opp.completenessScore ?? 0,
    scoreBreakdown: (opp.scoreFactors ?? []).map((f: AnyOpportunity) => ({
      label: f.label,
      impact: f.impact,
      note: f.impact === "positive" ? `+${f.label}` : `-${f.label}`,
    })),

    evidence,
    winners,
  };
}
