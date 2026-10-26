import type { CompetitivenessLevel, MatchResult } from "@/lib/types";
import { cn } from "@/lib/format";

export function MatchBadge({ match, size = "sm" }: { match?: MatchResult | null; size?: "sm" | "lg" }) {
  if (!match) {
    return <span className={cn("font-mono text-faint", size === "lg" ? "text-3xl" : "text-sm")} title="Match not computed">—</span>;
  }
  const blocked = match.eligibility === "not_eligible";
  return (
    <span
      className={cn("font-mono tabular-nums", size === "lg" ? "text-4xl" : "text-sm font-medium",
        blocked ? "text-alert" : match.match_score >= 70 ? "text-signal" : "text-ink")}
      title="Alignment with your profile — not a probability of winning"
    >
      {match.match_score}%
    </span>
  );
}

const ELIGIBILITY_TEXT: Record<MatchResult["eligibility"], string> = {
  eligible: "Eligible",
  likely_eligible: "Likely eligible",
  unknown: "Eligibility unknown",
  not_eligible: "Not eligible",
};

export function EligibilityBadge({ value }: { value: MatchResult["eligibility"] }) {
  return (
    <span className={cn("chip",
      value === "eligible" && "border-signal text-signal bg-signal-wash",
      value === "likely_eligible" && "border-signal/40 text-signal",
      value === "not_eligible" && "border-alert text-alert bg-alert-wash")}>
      {ELIGIBILITY_TEXT[value]}
    </span>
  );
}

export function CompetitivenessBadge({ level }: { level: CompetitivenessLevel | null | undefined }) {
  const l = level ?? "Unknown";
  const bars = { Low: 1, Moderate: 2, High: 3, "Very High": 4, Unknown: 0 }[l];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs" title="Based on published evidence only">
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("w-[3px]", i <= bars ? "bg-ink" : "bg-hair")} style={{ height: 4 + i * 2 }} />
        ))}
      </span>
      <span className={l === "Unknown" ? "text-faint" : "text-ink"}>{l}</span>
    </span>
  );
}

export function DemoBadge() {
  return <span className="chip border-dashed" title="Development seed data — not a real opportunity">Demo</span>;
}
