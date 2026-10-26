"use client";

import { ACADEMIC_LEVELS, COMPETITIVENESS_LEVELS, CONTINENTS, FORMATS, OPPORTUNITY_TYPES, SCOPES } from "@/lib/constants";
import { cn } from "@/lib/format";
import { EMPTY_FILTERS, type DiscoverFilters } from "@/lib/opportunities";

function Select({ label, value, options, onChange, anyLabel = "Any" }: {
  label: string; value: string; options: readonly string[] | { value: string; label: string }[];
  onChange: (v: string) => void; anyLabel?: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{anyLabel}</option>
        {options.map((o) => typeof o === "string"
          ? <option key={o} value={o}>{o}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-black" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function FiltersPanel({ value, onChange, lockedTypes }: {
  value: DiscoverFilters; onChange: (f: DiscoverFilters) => void; lockedTypes?: string[];
}) {
  const set = <K extends keyof DiscoverFilters>(k: K, v: DiscoverFilters[K]) => onChange({ ...value, [k]: v });
  const typeOptions = lockedTypes ?? OPPORTUNITY_TYPES;
  const toggleType = (t: string) =>
    set("types", value.types.includes(t) ? value.types.filter((x) => x !== t) : [...value.types, t]);

  return (
    <div className="space-y-6">
      <div>
        <span className="label">Type</span>
        <div className="flex flex-wrap gap-1.5">
          {typeOptions.map((t) => (
            <button key={t} type="button" onClick={() => toggleType(t)} aria-pressed={value.types.includes(t)}
              className={cn("h-7 border px-2 text-xs transition-colors",
                value.types.includes(t) ? "border-ink bg-ink text-paper" : "border-hair text-muted hover:border-ink hover:text-ink")}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Select label="Scope" value={value.scope} options={SCOPES} onChange={(v) => set("scope", v)} />
        <Select label="Continent" value={value.continent} options={CONTINENTS} onChange={(v) => set("continent", v)} />
        <label className="col-span-2 block">
          <span className="label">Open to applicants from</span>
          <input className="field" placeholder="e.g. Nigeria" value={value.country} onChange={(e) => set("country", e.target.value)} />
        </label>
        <Select label="Deadline" value={value.deadlineWithin} onChange={(v) => set("deadlineWithin", v)} anyLabel="Any time"
          options={[{ value: "7", label: "Next 7 days" }, { value: "14", label: "Next 14 days" }, { value: "30", label: "Next 30 days" }, { value: "90", label: "Next 90 days" }]} />
        <Select label="Format" value={value.format} options={FORMATS} onChange={(v) => set("format", v)} />
        <Select label="Eligibility" value={value.academicLevel} options={ACADEMIC_LEVELS} onChange={(v) => set("academicLevel", v)} anyLabel="Any level" />
        <Select label="Competitiveness" value={value.competitiveness} options={COMPETITIVENESS_LEVELS} onChange={(v) => set("competitiveness", v)} />
        <label className="block">
          <span className="label">Industry</span>
          <input className="field" placeholder="e.g. Fintech" value={value.industry} onChange={(e) => set("industry", e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Technology</span>
          <input className="field" placeholder="e.g. AI" value={value.technology} onChange={(e) => set("technology", e.target.value)} />
        </label>
      </div>
      <div className="space-y-2">
        <Toggle label="Free to apply" checked={value.freeOnly} onChange={(v) => set("freeOnly", v)} />
        <Toggle label="Has a prize" checked={value.hasPrize} onChange={(v) => set("hasPrize", v)} />
        <Toggle label="Offers funding" checked={value.hasFunding} onChange={(v) => set("hasFunding", v)} />
        <Toggle label="Include closed opportunities" checked={value.includeClosed} onChange={(v) => set("includeClosed", v)} />
      </div>
      <button type="button" className="btn-ghost btn-sm -ml-3" onClick={() => onChange({ ...EMPTY_FILTERS, q: value.q, sort: value.sort })}>
        Clear filters
      </button>
    </div>
  );
}
