import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ExternalLink, Globe2, MapPin } from "lucide-react";
import { getOpportunity } from "@/lib/api";
import { humanizeEnum, formatDate, formatMoney } from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DeadlineBadge } from "@/components/opportunity/deadline-badge";
import { FeeBadge, FundingBadge } from "@/components/opportunity/funding-badge";
import { VerificationBadge } from "@/components/opportunity/verification-badge";
import { OpportunityScore } from "@/components/opportunity/opportunity-score";
import { CoverageBreakdown } from "@/components/opportunity/coverage-breakdown";
import { EligibilityList } from "@/components/opportunity/eligibility-list";
import { Timeline } from "@/components/opportunity/timeline";
import { RequirementList } from "@/components/opportunity/requirement-list";
import { WinnerCard } from "@/components/opportunity/winner-card";
import { EvidencePanel } from "@/components/opportunity/evidence-panel";
import { SaveButton } from "@/components/opportunity/save-button";
import { ReportButton } from "@/components/opportunity/report-button";

async function loadOpportunity(slug: string) {
  try {
    return await getOpportunity(slug);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const opportunity = await loadOpportunity(params.slug);
  if (!opportunity) return { title: "Opportunity not found" };
  return {
    title: opportunity.title,
    description: opportunity.description.slice(0, 155),
    openGraph: { title: opportunity.title, description: opportunity.description.slice(0, 155) },
  };
}

function QuickFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border-subtle bg-background-elevated p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-sm font-semibold text-text-primary">{value}</p>
    </div>
  );
}

export default async function OpportunityDetailPage({ params }: { params: { slug: string } }) {
  const opportunity = await loadOpportunity(params.slug);
  if (!opportunity) notFound();

  const location = opportunity.isGlobal
    ? "Global"
    : [opportunity.city, opportunity.country].filter(Boolean).join(", ") || "Not specified";

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <nav className="mb-6 text-sm text-text-muted">
        <Link href="/opportunities" className="hover:text-text-primary">Opportunities</Link>
        <span className="mx-2">/</span>
        <span className="text-text-secondary">{opportunity.title}</span>
      </nav>

      {opportunity.isDemo && (
        <div className="mb-6 rounded-xl border border-border-subtle bg-background-elevated px-4 py-2 text-xs font-medium uppercase tracking-wide text-text-muted">
          Demo record — for illustration only, not a real opportunity
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-6 border-b border-border-subtle pb-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium uppercase tracking-wide text-primary">
            {humanizeEnum(opportunity.type)}
            {opportunity.subcategory && ` · ${opportunity.subcategory}`}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
            {opportunity.title}
          </h1>
          <p className="mt-2 text-text-secondary">
            <Link href={`/organizations/${opportunity.organization.slug}`} className="hover:text-primary">
              {opportunity.organization.name}
            </Link>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-text-secondary">
            <span className="flex items-center gap-1.5">
              {opportunity.isGlobal ? <Globe2 size={14} /> : <MapPin size={14} />}
              {location}
            </span>
            <span>{humanizeEnum(opportunity.format)}</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <VerificationBadge status={opportunity.verificationStatus} />
            <DeadlineBadge deadline={opportunity.applicationDeadline} />
          </div>
        </div>

        <div className="flex flex-shrink-0 flex-col items-start gap-3 sm:items-end">
          <OpportunityScore score={opportunity.opportunityScore} size="lg" />
          <div className="flex gap-2">
            <SaveButton />
            {opportunity.applicationUrl && (
              <a
                href={opportunity.applicationUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-gradient-primary px-4 text-sm font-medium text-white shadow-glow transition-colors hover:brightness-110"
              >
                Apply on official website <ExternalLink size={14} />
              </a>
            )}
          </div>
        </div>
      </div>

      <p className="mt-6 text-text-secondary">{opportunity.description}</p>

      {/* Quick facts */}
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <QuickFact label="Application fee" value={formatMoney(opportunity.applicationFee) === "Not specified" ? humanizeEnum(opportunity.feeStatus) : formatMoney(opportunity.applicationFee)} />
        <QuickFact label="Funding" value={humanizeEnum(opportunity.fundingStatus)} />
        {opportunity.prize && <QuickFact label="Prize" value={formatMoney(opportunity.prize)} />}
        {opportunity.stipend && <QuickFact label="Stipend" value={formatMoney(opportunity.stipend)} />}
        {opportunity.grant && <QuickFact label="Grant" value={formatMoney(opportunity.grant)} />}
        <QuickFact label="Deadline" value={formatDate(opportunity.applicationDeadline)} />
      </div>

      <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <Card>
            <CardHeader><h2 className="text-lg font-semibold text-text-primary">Eligibility</h2></CardHeader>
            <CardContent>
              <EligibilityList facets={opportunity.eligibility} notes={opportunity.eligibilityNotes} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><h2 className="text-lg font-semibold text-text-primary">What's covered</h2></CardHeader>
            <CardContent>
              <CoverageBreakdown items={opportunity.coverage} />
              {opportunity.fundingNotes && (
                <p className="mt-3 text-sm text-text-muted">{opportunity.fundingNotes}</p>
              )}
            </CardContent>
          </Card>

          {opportunity.benefits.length > 0 && (
            <Card>
              <CardHeader><h2 className="text-lg font-semibold text-text-primary">Benefits</h2></CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {opportunity.benefits.map((b) => (
                    <Badge key={b} variant="primary">{b}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><h2 className="text-lg font-semibold text-text-primary">Timeline</h2></CardHeader>
            <CardContent>
              <Timeline events={opportunity.timeline} />
            </CardContent>
          </Card>

          {opportunity.applicationSteps.length > 0 && (
            <Card>
              <CardHeader><h2 className="text-lg font-semibold text-text-primary">Application process</h2></CardHeader>
              <CardContent>
                <ol className="space-y-2">
                  {opportunity.applicationSteps.map((step, i) => (
                    <li key={step} className="flex gap-3 text-sm text-text-secondary">
                      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary-muted text-xs font-semibold text-accent">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><h2 className="text-lg font-semibold text-text-primary">Required materials</h2></CardHeader>
            <CardContent>
              <RequirementList materials={opportunity.requiredMaterials} />
            </CardContent>
          </Card>

          {opportunity.winners.length > 0 && (
            <div>
              <h2 className="mb-3 text-lg font-semibold text-text-primary">Previous winners</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {opportunity.winners.map((w, i) => (
                  <WinnerCard key={`${w.year}-${i}`} winner={w} />
                ))}
              </div>
            </div>
          )}

          <Card>
            <CardHeader><h2 className="text-lg font-semibold text-text-primary">Source & evidence</h2></CardHeader>
            <CardContent>
              <EvidencePanel evidence={opportunity.evidence} />
              <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-4 text-xs text-text-muted">
                <span>Last verified {formatDate(opportunity.dateLastVerified)}</span>
                {opportunity.sourceUrl && (
                  <a href={opportunity.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1 text-primary hover:text-primary-hover">
                    View original source <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {opportunity.bestSuitedFor.length > 0 && (
            <Card>
              <CardHeader><h3 className="font-semibold text-text-primary">Best suited for</h3></CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm text-text-secondary">
                  {opportunity.bestSuitedFor.map((b) => (
                    <li key={b} className="flex items-center gap-2">
                      <span className="text-success">✓</span> {b}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {opportunity.beforeYouApplyWarnings.length > 0 && (
            <Card>
              <CardHeader><h3 className="font-semibold text-text-primary">Before you apply</h3></CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm text-text-secondary">
                  {opportunity.beforeYouApplyWarnings.map((w) => (
                    <li key={w} className="flex items-start gap-2">
                      <span className="text-warning">⚠</span> {w}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {opportunity.scoreBreakdown.length > 0 && (
            <Card>
              <CardHeader>
                <h3 className="font-semibold text-text-primary">
                  Why {opportunity.opportunityScore}/100?
                </h3>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm">
                  {opportunity.scoreBreakdown.map((f) => (
                    <li
                      key={f.label}
                      className={f.impact === "positive" ? "text-success" : "text-danger"}
                    >
                      {f.note}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><h3 className="font-semibold text-text-primary">Completeness</h3></CardHeader>
            <CardContent>
              <div className="h-2 w-full overflow-hidden rounded-full bg-background-elevated">
                <div
                  className="h-full rounded-full bg-gradient-primary"
                  style={{ width: `${opportunity.completenessScore}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-text-muted">{opportunity.completenessScore}% of key fields confirmed</p>
            </CardContent>
          </Card>

          <ReportButton opportunityId={opportunity.id} />
        </div>
      </div>
    </div>
  );
}
