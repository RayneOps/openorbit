import type { SearchFilters } from "@/lib/types";

export interface DiscoverFilters {
  q: string;
  types: string[];
  scope: string;
  country: string;
  continent: string;
  format: string;
  deadlineWithin: string; // days, "" = any
  freeOnly: boolean;
  hasPrize: boolean;
  hasFunding: boolean;
  industry: string;
  technology: string;
  academicLevel: string;
  competitiveness: string;
  includeClosed: boolean;
  sort: "deadline" | "newest";
}

export const EMPTY_FILTERS: DiscoverFilters = {
  q: "", types: [], scope: "", country: "", continent: "", format: "", deadlineWithin: "",
  freeOnly: false, hasPrize: false, hasFunding: false, industry: "", technology: "", academicLevel: "",
  competitiveness: "", includeClosed: false, sort: "deadline",
};

export function activeFilterCount(f: DiscoverFilters): number {
  return (
    f.types.length + [f.scope, f.country, f.continent, f.format, f.deadlineWithin, f.industry, f.technology,
      f.academicLevel, f.competitiveness].filter(Boolean).length +
    [f.freeOnly, f.hasPrize, f.hasFunding, f.includeClosed].filter(Boolean).length
  );
}

/** Convert structured filters from the backend's natural-language parser into Discover filters. */
export function fromSearchFilters(sf: SearchFilters): DiscoverFilters {
  return {
    ...EMPTY_FILTERS,
    q: [...sf.keywords, ...sf.industries, ...sf.technologies].join(" "),
    types: sf.types,
    scope: sf.scope ?? "",
    country: sf.countries[0] ?? "",
    continent: sf.continents[0] ?? "",
    format: sf.format ?? "",
    deadlineWithin: sf.deadline_within_days ? String(sf.deadline_within_days) : "",
    freeOnly: sf.free_only,
    hasPrize: sf.has_prize,
    hasFunding: sf.has_funding,
    academicLevel: sf.audience === "students" ? "Undergraduate" : "",
    includeClosed: !sf.open_only,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = any;

const quote = (v: string) => `"${v.replace(/"/g, "")}"`;

/** Apply Discover filters to a Supabase query on `opportunities`. Filtering runs in Postgres. */
export function applyFilters(query: Query, f: DiscoverFilters, now: Date = new Date()): Query {
  let q = query.is("merged_into", null);
  q = f.includeClosed ? q.in("status", ["published", "expired"]) : q.eq("status", "published");
  if (!f.includeClosed) q = q.or(`deadline.is.null,deadline.gte.${now.toISOString()}`);
  if (f.deadlineWithin) {
    const until = new Date(now.getTime() + Number(f.deadlineWithin) * 86_400_000);
    q = q.gte("deadline", now.toISOString()).lte("deadline", until.toISOString());
  }
  if (f.types.length) q = q.in("type", f.types);
  if (f.scope) q = q.eq("scope", f.scope);
  if (f.format) q = q.eq("format", f.format);
  if (f.freeOnly) q = q.eq("application_fee", 0);
  if (f.hasPrize) q = q.not("prize", "is", null);
  if (f.hasFunding) q = q.not("funding", "is", null);
  if (f.competitiveness) q = q.eq("competitiveness_level", f.competitiveness);
  if (f.academicLevel) q = q.or(`academic_levels.eq.{},academic_levels.cs.{${quote(f.academicLevel)}}`);
  if (f.country) {
    q = q.or(
      [`eligible_countries.cs.{${quote(f.country)}}`, `country.eq.${quote(f.country)}`, "scope.eq.International",
        "and(scope.eq.Continental,eligible_countries.eq.{})"].join(","),
    );
  }
  if (f.continent) {
    q = f.continent === "Global"
      ? q.eq("scope", "International")
      : q.or(`continent.eq.${quote(f.continent)},eligible_continents.cs.{${quote(f.continent)}},scope.eq.International`);
  }
  const terms = [f.q, f.industry, f.technology].map((s) => s.trim()).filter(Boolean);
  if (terms.length) {
    const words = terms.join(" ").split(/\s+/).filter((w) => w.length > 1);
    q = q.textSearch("search", words.join(" or "), { type: "websearch", config: "english" });
  }
  return f.sort === "newest"
    ? q.order("first_discovered_at", { ascending: false })
    : q.order("deadline", { ascending: true, nullsFirst: false });
}
