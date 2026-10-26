import { activeFilterCount, applyFilters, EMPTY_FILTERS, fromSearchFilters } from "@/lib/opportunities";
import type { SearchFilters } from "@/lib/types";

/** Records every call made on a chainable Supabase-like query builder. */
function recorder() {
  const calls: [string, unknown[]][] = [];
  const proxy: Record<string, unknown> = new Proxy({}, {
    get: (_t, prop: string) => (...args: unknown[]) => { calls.push([prop, args]); return proxy; },
  });
  return { proxy, calls };
}

const NOW = new Date("2027-01-10T00:00:00Z");

describe("applyFilters", () => {
  it("defaults to open, published, non-merged opportunities sorted by deadline", () => {
    const { proxy, calls } = recorder();
    applyFilters(proxy, EMPTY_FILTERS, NOW);
    expect(calls).toContainEqual(["is", ["merged_into", null]]);
    expect(calls).toContainEqual(["eq", ["status", "published"]]);
    expect(calls).toContainEqual(["or", [`deadline.is.null,deadline.gte.${NOW.toISOString()}`]]);
    expect(calls.at(-1)).toEqual(["order", ["deadline", { ascending: true, nullsFirst: false }]]);
  });

  it("applies type, fee, prize, scope and deadline filters server-side", () => {
    const { proxy, calls } = recorder();
    applyFilters(proxy, { ...EMPTY_FILTERS, types: ["Hackathons"], freeOnly: true, hasPrize: true, scope: "International", deadlineWithin: "7" }, NOW);
    expect(calls).toContainEqual(["in", ["type", ["Hackathons"]]]);
    expect(calls).toContainEqual(["eq", ["application_fee", 0]]);
    expect(calls).toContainEqual(["not", ["prize", "is", null]]);
    expect(calls).toContainEqual(["eq", ["scope", "International"]]);
    expect(calls).toContainEqual(["lte", ["deadline", new Date(NOW.getTime() + 7 * 86_400_000).toISOString()]]);
  });

  it("quotes country names in eligibility filters", () => {
    const { proxy, calls } = recorder();
    applyFilters(proxy, { ...EMPTY_FILTERS, country: "South Africa" }, NOW);
    const orCall = calls.filter(([m]) => m === "or").map(([, a]) => a[0] as string).find((s) => s.includes("South Africa"));
    expect(orCall).toContain('eligible_countries.cs.{"South Africa"}');
    expect(orCall).toContain("scope.eq.International");
  });

  it("uses full-text search for keywords", () => {
    const { proxy, calls } = recorder();
    applyFilters(proxy, { ...EMPTY_FILTERS, q: "cybersecurity AI" }, NOW);
    expect(calls).toContainEqual(["textSearch", ["search", "cybersecurity or AI", { type: "websearch", config: "english" }]]);
  });
});

describe("fromSearchFilters", () => {
  it("maps backend-parsed natural language filters to UI filters", () => {
    const sf: SearchFilters = {
      keywords: ["cybersecurity"], types: ["Hackathons"], scope: "International", countries: ["Nigeria"], continents: [],
      format: null, free_only: true, has_prize: false, has_funding: false, deadline_within_days: 21, open_only: true,
      industries: [], technologies: [], audience: "students",
    };
    const f = fromSearchFilters(sf);
    expect(f).toMatchObject({ q: "cybersecurity", types: ["Hackathons"], scope: "International", country: "Nigeria",
      freeOnly: true, deadlineWithin: "21", academicLevel: "Undergraduate", includeClosed: false });
    expect(activeFilterCount(f)).toBe(6);
  });
});
