import { Check, X, HelpCircle } from "lucide-react";
import type { CoverageItem } from "@rayne/types";
import { cn } from "@/lib/utils";

const ICON = { COVERED: Check, NOT_COVERED: X, UNKNOWN: HelpCircle } as const;
const COLOR = {
  COVERED: "text-success",
  NOT_COVERED: "text-text-muted",
  UNKNOWN: "text-warning",
} as const;
const LABEL = {
  COVERED: "Covered",
  NOT_COVERED: "Not covered",
  UNKNOWN: "Not specified",
} as const;

/** Reusable "What's covered" breakdown — used on every opportunity detail page. */
export function CoverageBreakdown({ items }: { items: CoverageItem[] }) {
  if (!items.length) {
    return <p className="text-sm text-text-muted">No coverage information available yet.</p>;
  }

  return (
    <ul className="divide-y divide-border-subtle">
      {items.map((item) => {
        const Icon = ICON[item.status];
        return (
          <li key={item.key} className="flex items-start justify-between gap-4 py-2.5">
            <span className="text-sm text-text-secondary">{item.label}</span>
            <span className={cn("flex items-center gap-1.5 text-sm font-medium", COLOR[item.status])}>
              <Icon size={15} />
              {LABEL[item.status]}
              {item.note && <span className="text-xs font-normal text-text-muted">({item.note})</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
