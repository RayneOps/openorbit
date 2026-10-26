"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FiltersPanel } from "@/components/FiltersPanel";
import { OpportunityCard } from "@/components/OpportunityCard";
import { CardSkeleton, EmptyState, ErrorNotice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { LIST_COLUMNS, PAGE_SIZE } from "@/lib/constants";
import { cn } from "@/lib/format";
import { useMatches, useSaved } from "@/lib/hooks";
import { activeFilterCount, applyFilters, EMPTY_FILTERS, fromSearchFilters, type DiscoverFilters } from "@/lib/opportunities";
import { getSupabase } from "@/lib/supabase/client";
import type { OpportunityListItem, SearchFilters } from "@/lib/types";

const EXAMPLES = [
  "International cybersecurity competitions for students",
  "African startup competitions with cash prizes",
  "Free innovation challenges open to Nigerians",
  "Fellowships closing this month",
];

/** Search + filter + paginated results. Used by Discover and Competitions. */
export function OpportunityBrowser({ initial, lockedTypes }: { initial?: Partial<DiscoverFilters>; lockedTypes?: string[] }) {
  const [filters, setFilters] = useState<DiscoverFilters>({ ...EMPTY_FILTERS, ...initial });
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<OpportunityListItem[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [interpretation, setInterpretation] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { saved, toggle } = useSaved();
  const requestId = useRef(0);

  const effective = useCallback((f: DiscoverFilters) => (
    lockedTypes && !f.types.length ? { ...f, types: lockedTypes } : f
  ), [lockedTypes]);

  const load = useCallback(async (f: DiscoverFilters, pageIndex: number) => {
    const id = ++requestId.current;
    setError(null);
    const from = pageIndex * PAGE_SIZE;
    const q = applyFilters(getSupabase().from("opportunities").select(LIST_COLUMNS, { count: "exact" }), effective(f));
    const { data, error, count } = await q.range(from, from + PAGE_SIZE - 1);
    if (id !== requestId.current) return;
    if (error) { setError(error.message); setItems((prev) => prev ?? []); return; }
    setTotal(count ?? null);
    setItems((prev) => (pageIndex === 0 ? (data as OpportunityListItem[]) : [...(prev ?? []), ...(data as OpportunityListItem[])]));
  }, [effective]);

  useEffect(() => {
    setPage(0);
    const t = setTimeout(() => load(filters, 0), 200);
    return () => clearTimeout(t);
  }, [filters, load]);

  const runSearch = async (text: string) => {
    const q = text.trim();
    if (!q) { setFilters({ ...filters, q: "" }); setInterpretation(null); return; }
    setParsing(true);
    try {
      const r = await api<{ filters: SearchFilters; method: string }>("/search/parse", { method: "POST", body: JSON.stringify({ q }) });
      const next = fromSearchFilters(r.filters);
      if (lockedTypes) next.types = next.types.filter((t) => lockedTypes.includes(t));
      setFilters({ ...next, sort: filters.sort });
      const parts = [next.types.join(", "), next.scope, next.continent, next.country && `open to ${next.country}`,
        next.freeOnly && "free", next.hasPrize && "with prize", next.deadlineWithin && `closing within ${next.deadlineWithin} days`,
        next.q && `“${next.q}”`].filter(Boolean);
      setInterpretation(parts.length ? `Searching: ${parts.join(" · ")}` : null);
    } catch {
      // Backend unavailable: fall back to plain full-text search.
      setFilters({ ...filters, q });
      setInterpretation("Plain keyword search (smart search unavailable)");
    } finally {
      setParsing(false);
    }
  };

  const ids = (items ?? []).map((o) => o.id);
  const { matches } = useMatches(ids);
  const count = activeFilterCount(filters);

  return (
    <div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); runSearch(query); }}>
        <input
          className="field h-12 flex-1 text-base"
          placeholder="Search in plain language — e.g. “free AI hackathons open to Nigerians”"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search opportunities"
        />
        <button className="btn-primary h-12 px-5" disabled={parsing}>{parsing ? <Spinner /> : "Search"}</button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {interpretation ? (
          <span className="text-muted">{interpretation}</span>
        ) : (
          EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="chip hover:border-ink hover:text-ink" onClick={() => { setQuery(ex); runSearch(ex); }}>{ex}</button>
          ))
        )}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside>
          <button type="button" className="btn-secondary w-full lg:hidden" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>
            {filtersOpen ? "Hide filters" : `Filters${count ? ` (${count})` : ""}`}
          </button>
          <div className={cn("mt-4 lg:mt-0 lg:block", filtersOpen ? "block animate-fade-up" : "hidden")}>
            <FiltersPanel value={filters} onChange={setFilters} lockedTypes={lockedTypes} />
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-4 border-b border-hair pb-3">
            <p className="text-sm text-muted">{total === null ? "Loading…" : `${total.toLocaleString()} ${total === 1 ? "result" : "results"}`}</p>
            <select className="h-8 border border-hair bg-paper px-2 text-xs" value={filters.sort}
              onChange={(e) => setFilters({ ...filters, sort: e.target.value as DiscoverFilters["sort"] })} aria-label="Sort">
              <option value="deadline">Deadline soonest</option>
              <option value="newest">Newest first</option>
            </select>
          </div>
          {error && <ErrorNotice message={error} onRetry={() => load(filters, 0)} />}
          {!items ? (
            <div className="grid gap-4 xl:grid-cols-2"><CardSkeleton count={4} /></div>
          ) : items.length === 0 ? (
            <EmptyState title="No opportunities match" body="Try removing a filter or broadening your search."
              action={<button className="btn-secondary btn-sm" onClick={() => { setFilters({ ...EMPTY_FILTERS }); setInterpretation(null); setQuery(""); }}>Reset search</button>} />
          ) : (
            <>
              <div className="grid gap-4 xl:grid-cols-2">
                {items.map((o, i) => (
                  <OpportunityCard key={o.id} opportunity={o} match={matches[o.id]} index={i % PAGE_SIZE}
                    saved={saved.has(o.id)} onToggleSave={toggle} />
                ))}
              </div>
              {total !== null && items.length < total && (
                <div className="mt-8 flex justify-center">
                  <button className="btn-secondary" disabled={loadingMore}
                    onClick={async () => { setLoadingMore(true); await load(filters, page + 1); setPage(page + 1); setLoadingMore(false); }}>
                    {loadingMore ? <Spinner /> : "Load more"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
