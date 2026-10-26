"use client";

import Link from "next/link";

import { CompetitivenessBadge, DemoBadge, MatchBadge } from "@/components/badges";
import { cn, deadlineLabel, feeLabel, scopeLabel } from "@/lib/format";
import type { MatchResult, OpportunityListItem } from "@/lib/types";

export interface OpportunityCardProps {
  opportunity: OpportunityListItem;
  match?: MatchResult | null;
  saved?: boolean;
  onToggleSave?: (id: string) => void;
  showReasons?: boolean;
  index?: number;
}

export function OpportunityCard({ opportunity: o, match, saved, onToggleSave, showReasons, index = 0 }: OpportunityCardProps) {
  const deadline = deadlineLabel(o.deadline);
  const eligibilitySummary = o.eligibility?.[0];
  return (
    <article
      className="card-interactive group relative flex flex-col animate-fade-up"
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
    >
      <div className="flex items-start justify-between gap-3 p-5 pb-3">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="eyebrow text-ink">{o.type}</span>
            <span className="text-faint">·</span>
            <span className="eyebrow">{scopeLabel(o)}</span>
            {o.is_demo && <DemoBadge />}
          </div>
          <h3 className="text-[17px] font-semibold leading-snug">
            <Link href={`/opportunities/${o.slug}`} className="after:absolute after:inset-0 focus:outline-none">
              {o.title}
            </Link>
          </h3>
          {o.organizer && <p className="mt-1 truncate text-sm text-muted">{o.organizer}</p>}
        </div>
        <div className="shrink-0 text-right">
          <MatchBadge match={match} />
          <p className="text-[10px] uppercase tracking-wider text-faint">match</p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-hair px-5 py-3 text-sm">
        <div>
          <dt className="eyebrow mb-0.5">Deadline</dt>
          <dd className={cn(deadline.tone === "urgent" && "text-alert font-medium", deadline.tone === "closed" && "text-faint",
            deadline.tone === "unknown" && "text-faint")}>{deadline.text}</dd>
        </div>
        <div>
          <dt className="eyebrow mb-0.5">Prize / Funding</dt>
          <dd className={cn("truncate", !(o.prize || o.funding) && "text-faint")}>{o.prize || o.funding || "Not stated"}</dd>
        </div>
        <div>
          <dt className="eyebrow mb-0.5">Fee</dt>
          <dd className={cn(o.application_fee === null && "text-faint")}>{feeLabel(o.application_fee, o.currency)}</dd>
        </div>
        <div>
          <dt className="eyebrow mb-0.5">Competitiveness</dt>
          <dd><CompetitivenessBadge level={o.competitiveness_level} /></dd>
        </div>
      </dl>

      {(eligibilitySummary || (showReasons && match?.reasons.length)) && (
        <div className="border-t border-hair px-5 py-3 text-sm">
          {showReasons && match?.reasons.length ? (
            <ul className="space-y-1">
              {match.reasons.slice(0, 3).map((r) => (
                <li key={r} className="flex gap-2"><span className="text-signal">✓</span><span>{r}</span></li>
              ))}
              {match.warnings.slice(0, 1).map((w) => (
                <li key={w} className="flex gap-2 text-alert"><span>!</span><span>{w}</span></li>
              ))}
            </ul>
          ) : (
            <p className="line-clamp-2 text-muted"><span className="text-ink">Eligibility: </span>{eligibilitySummary}</p>
          )}
        </div>
      )}

      <div className="relative z-10 mt-auto flex items-center gap-2 border-t border-hair px-5 py-3">
        <Link href={`/opportunities/${o.slug}`} className="btn-primary btn-sm">View opportunity</Link>
        {onToggleSave && (
          <button
            type="button"
            onClick={() => onToggleSave(o.id)}
            aria-pressed={saved}
            className={cn("btn-sm", saved ? "btn-secondary" : "btn-ghost")}
          >
            {saved ? "Saved" : "Save"}
          </button>
        )}
      </div>
    </article>
  );
}
