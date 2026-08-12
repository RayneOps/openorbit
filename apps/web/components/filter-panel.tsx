"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { CategorySummary } from "@rayne/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FORMATS = [
  { value: "ONLINE", label: "Online" },
  { value: "PHYSICAL", label: "Physical" },
  { value: "HYBRID", label: "Hybrid" },
];

const FEE_STATUSES = [
  { value: "FREE", label: "Free to apply" },
  { value: "PAID", label: "Paid" },
];

const FUNDING_STATUSES = [
  { value: "FULLY_FUNDED", label: "Fully funded" },
  { value: "PARTIALLY_FUNDED", label: "Partially funded" },
];

const SORTS = [
  { value: "relevance", label: "Most relevant" },
  { value: "deadline", label: "Deadline: soonest" },
  { value: "newest", label: "Recently added" },
  { value: "score", label: "Highest score" },
];

function useMultiParam(name: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const current = searchParams.get(name)?.split(",").filter(Boolean) ?? [];

  function toggle(value: string) {
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    const params = new URLSearchParams(searchParams.toString());
    if (next.length) params.set(name, next.join(","));
    else params.delete(name);
    params.delete("page");
    router.push(`/opportunities?${params.toString()}`);
  }

  return { current, toggle };
}

function useBooleanParam(name: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const active = searchParams.get(name) === "true";

  function toggle() {
    const params = new URLSearchParams(searchParams.toString());
    if (active) params.delete(name);
    else params.set(name, "true");
    params.delete("page");
    router.push(`/opportunities?${params.toString()}`);
  }

  return { active, toggle };
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-primary bg-primary/15 text-accent"
          : "border-border bg-surface text-text-secondary hover:border-primary/40",
      )}
    >
      {children}
    </button>
  );
}

function FilterSections({ categories }: { categories: CategorySummary[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = useMultiParam("type");
  const format = useMultiParam("format");
  const feeStatus = useMultiParam("feeStatus");
  const fundingStatus = useMultiParam("fundingStatus");
  const travelCovered = useBooleanParam("travelCovered");
  const closingSoon = useBooleanParam("closingSoon");
  const sort = searchParams.get("sort") ?? "relevance";

  function setSort(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", value);
    router.push(`/opportunities?${params.toString()}`);
  }

  function clearAll() {
    router.push("/opportunities");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-text-primary">Filters</h3>
        <button onClick={clearAll} className="text-xs text-text-muted hover:text-danger">
          Clear all
        </button>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Sort by</p>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {categories.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Type</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip key={c.id} active={type.current.includes(c.id)} onClick={() => type.toggle(c.id)}>
                {c.name} ({c.opportunityCount})
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Format</p>
        <div className="flex flex-wrap gap-2">
          {FORMATS.map((f) => (
            <Chip key={f.value} active={format.current.includes(f.value)} onClick={() => format.toggle(f.value)}>
              {f.label}
            </Chip>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Application fee</p>
        <div className="flex flex-wrap gap-2">
          {FEE_STATUSES.map((f) => (
            <Chip
              key={f.value}
              active={feeStatus.current.includes(f.value)}
              onClick={() => feeStatus.toggle(f.value)}
            >
              {f.label}
            </Chip>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Funding</p>
        <div className="flex flex-wrap gap-2">
          {FUNDING_STATUSES.map((f) => (
            <Chip
              key={f.value}
              active={fundingStatus.current.includes(f.value)}
              onClick={() => fundingStatus.toggle(f.value)}
            >
              {f.label}
            </Chip>
          ))}
          <Chip active={travelCovered.active} onClick={travelCovered.toggle}>
            Travel covered
          </Chip>
          <Chip active={closingSoon.active} onClick={closingSoon.toggle}>
            Closing soon
          </Chip>
        </div>
      </div>
    </div>
  );
}

/** Inline sidebar on desktop, slide-over drawer on mobile — per project spec §83. */
export function FilterPanel({ categories }: { categories: CategorySummary[] }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <div className="lg:hidden">
        <Button variant="outline" size="sm" onClick={() => setMobileOpen(true)}>
          <SlidersHorizontal size={14} /> Filters
        </Button>
      </div>

      <aside className="hidden w-64 flex-shrink-0 lg:block">
        <FilterSections categories={categories} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="relative ml-auto flex h-full w-80 max-w-[85vw] flex-col overflow-y-auto bg-background-elevated p-5 shadow-glow">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-4 top-4 text-text-muted hover:text-text-primary"
              aria-label="Close filters"
            >
              <X size={18} />
            </button>
            <div className="mt-8">
              <FilterSections categories={categories} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
