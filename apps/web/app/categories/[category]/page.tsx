import type { Metadata } from "next";
import type { OpportunityType } from "@rayne/types";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";
import { humanizeEnum } from "@/lib/format";
import { searchOpportunities } from "@/lib/api";

export async function generateMetadata({ params }: { params: { category: string } }): Promise<Metadata> {
  const type = params.category.toUpperCase().replace(/-/g, "_");
  return { title: humanizeEnum(type) };
}

export default async function CategoryPage({ params }: { params: { category: string } }) {
  const type = params.category.toUpperCase().replace(/-/g, "_") as OpportunityType;

  let results: Awaited<ReturnType<typeof searchOpportunities>> | null = null;
  try {
    results = await searchOpportunities({ type: [type], pageSize: 24 });
  } catch {
    results = null;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight text-text-primary">{humanizeEnum(type)}</h1>
      <p className="mt-1 text-sm text-text-muted">
        {results ? `${results.total} opportunit${results.total === 1 ? "y" : "ies"}` : ""}
      </p>
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {results?.items.map((o) => (
          <OpportunityCard key={o.id} opportunity={o} />
        ))}
      </div>
      {results && results.items.length === 0 && (
        <p className="mt-6 text-sm text-text-muted">No opportunities in this category yet.</p>
      )}
    </div>
  );
}
