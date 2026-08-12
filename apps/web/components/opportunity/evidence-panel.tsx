import { ExternalLink } from "lucide-react";
import type { EvidenceRef } from "@rayne/types";
import { formatDate, humanizeEnum } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

const CONFIDENCE_VARIANT = {
  HIGH: "success",
  MEDIUM: "info",
  LOW: "warning",
  UNKNOWN: "outline",
} as const;

/** Answers "where did this information come from?" — required by the trust model. */
export function EvidencePanel({ evidence }: { evidence: EvidenceRef[] }) {
  if (!evidence.length) {
    return (
      <p className="text-sm text-text-muted">
        No field-level source evidence recorded for this opportunity yet.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {evidence.map((e, i) => (
        <li key={`${e.fieldName}-${i}`} className="rounded-xl border border-border-subtle p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">{humanizeEnum(e.fieldName)}</span>
            <Badge variant={CONFIDENCE_VARIANT[e.confidence]}>{e.confidence} confidence</Badge>
          </div>
          {e.excerpt && <p className="mt-2 text-sm italic text-text-muted">{e.excerpt}</p>}
          <div className="mt-2 flex items-center justify-between text-xs text-text-muted">
            <a
              href={e.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex items-center gap-1 text-primary hover:text-primary-hover"
            >
              {e.sourceLabel} <ExternalLink size={11} />
            </a>
            <span>Verified {formatDate(e.verifiedAt)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
