import Link from "next/link";
import type { Metadata } from "next";
import type { OpportunitySearchFilters, OpportunityType, LocationFormat, FeeStatus, FundingStatus } from "@rayne/types";
import { FilterPanel } from "@/components/filter-panel";
import { SearchBar } from "@/components/search-bar";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";
import { getCategories, searchOpportunities } from "@/lib/api";

export const metadata: Metadata = {
  title: "Browse opportunities",
  description: "Search and filter fellowships, hackathons, grants, scholarships and more.",
};

function toList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const raw = Array.isArray(value) ? value.join(",") : value;
  return raw.split(",").filter(Boolean);
}

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filters: OpportunitySearchFilters = {
    q: typeof searchParams.q === "string" ? searchParams.q : undefined,
    type: toList(searchParams.type) as OpportunityType[] | undefined,
    country: toList(searchParams.country),
    format: toList(searchParams.format) as LocationFormat[] | undefined,
    feeStatus: toList(searchParams.feeStatus) as FeeStatus[] | undefined,
    fundingStatus: toList(searchParams.fundingStatus) as FundingStatus[] | undefined,
    travelCovered: searchParams.travelCovered === "true",
    closingSoon: searchParams.closingSoon === "true",
    sort: (searchParams.sort as OpportunitySearchFilters["sort"]) ?? "relevance",
    page: searchParams.page ? Number(searchParams.page) : 1,
  };

  let results: Awaited<ReturnType<typeof searchOpportunities>> | null = null;
  let categories: Awaited<ReturnType<typeof getCategories>> = [];
  let loadError = false;

  try {
    [results, categories] = await Promise.all([searchOpportunities(filters), getCategories()]);
  } catch {
    loadError = true;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Browse opportunities</h1>
        <p className="mt-1 text-sm text-text-muted">
          {results ? `${results.total} opportunit${results.total === 1 ? "y" : "ies"} found` : ""}
        </p>
        <div className="mt-4 max-w-xl">
          <SearchBar initialValue={filters.q ?? ""} />
        </div>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row">
        <FilterPanel categories={categories} />

        <div className="flex-1">
          {loadError && (
            <p className="rounded-2xl border border-danger/30 bg-danger/5 p-6 text-sm text-danger">
              Couldn't reach the opportunities API. Make sure it's running (see README).
            </p>
          )}

          {results && results.items.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border-subtle p-10 text-center">
              <p className="text-text-primary">No opportunities found.</p>
              <p className="mt-2 text-sm text-text-muted">Try:</p>
              <ul className="mx-auto mt-2 max-w-sm space-y-1 text-sm text-text-secondary">
                <li>✓ Removing the country or format filter</li>
                <li>✓ Expanding the deadline range</li>
                <li>✓ Including online opportunities</li>
                <li>✓ Removing funding restrictions</li>
              </ul>
              <Link href="/opportunities" className="mt-4 inline-block text-sm text-primary hover:text-primary-hover">
                Clear all filters
              </Link>
            </div>
          )}

          {results && results.items.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {results.items.map((o) => (
                  <OpportunityCard key={o.id} opportunity={o} />
                ))}
              </div>

              {results.totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  {Array.from({ length: results.totalPages }, (_, i) => i + 1).map((p) => {
                    const params = new URLSearchParams();
                    for (const [k, v] of Object.entries(searchParams)) {
                      if (typeof v === "string" && k !== "page") params.set(k, v);
                    }
                    params.set("page", String(p));
                    return (
                      <Link
                        key={p}
                        href={`/opportunities?${params.toString()}`}
                        className={
                          p === results!.page
                            ? "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white"
                            : "rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary hover:bg-surface"
                        }
                      >
                        {p}
                      </Link>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
