import Link from "next/link";
import { Globe2, MapPin, Plane } from "lucide-react";
import type { OpportunityCardDTO } from "@rayne/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DeadlineBadge } from "./deadline-badge";
import { FeeBadge, FundingBadge } from "./funding-badge";
import { VerificationBadge } from "./verification-badge";
import { OpportunityScore } from "./opportunity-score";
import { humanizeEnum } from "@/lib/format";

export function OpportunityCard({ opportunity }: { opportunity: OpportunityCardDTO }) {
  const location = opportunity.isGlobal
    ? "Global"
    : [opportunity.city, opportunity.country].filter(Boolean).join(", ") || "Location not specified";

  return (
    <Card className="group relative flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 hover:bg-surface-hover">
      {opportunity.isDemo && (
        <span className="absolute right-4 top-4 rounded-full border border-border-subtle bg-background-elevated px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
          Demo
        </span>
      )}

      <div className="flex items-start justify-between gap-3 pr-14">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            {humanizeEnum(opportunity.type)}
          </p>
          <Link href={`/opportunities/${opportunity.slug}`} className="mt-1 block">
            <h3 className="text-lg font-semibold leading-snug text-text-primary group-hover:text-accent">
              {opportunity.title}
            </h3>
          </Link>
          <p className="mt-0.5 text-sm text-text-muted">{opportunity.organization.name}</p>
        </div>
        <OpportunityScore score={opportunity.opportunityScore} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-secondary">
        <span className="flex items-center gap-1.5">
          {opportunity.isGlobal ? <Globe2 size={14} /> : <MapPin size={14} />}
          {location}
        </span>
        {opportunity.travelCovered === "COVERED" && (
          <span className="flex items-center gap-1.5 text-success">
            <Plane size={14} /> Travel covered
          </span>
        )}
      </div>

      {opportunity.eligibilitySummary && (
        <p className="text-sm text-text-secondary">{opportunity.eligibilitySummary}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <DeadlineBadge deadline={opportunity.applicationDeadline} />
        <FeeBadge status={opportunity.feeStatus} />
        <FundingBadge status={opportunity.fundingStatus} />
        {opportunity.prizeSummary && <Badge variant="primary">{opportunity.prizeSummary}</Badge>}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-border-subtle pt-3">
        <VerificationBadge status={opportunity.verificationStatus} />
        <Link
          href={`/opportunities/${opportunity.slug}`}
          className="text-sm font-medium text-primary hover:text-primary-hover"
        >
          View opportunity →
        </Link>
      </div>
    </Card>
  );
}
