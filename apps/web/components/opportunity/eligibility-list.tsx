import type { EligibilityFacet } from "@rayne/types";

export function EligibilityList({ facets, notes }: { facets: EligibilityFacet[]; notes?: string | null }) {
  if (!facets.length) {
    return <p className="text-sm text-text-muted">Eligibility details not yet specified.</p>;
  }

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {facets.map((facet) => (
          <div key={facet.label}>
            <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">{facet.label}</dt>
            <dd className="mt-0.5 text-sm text-text-primary">{facet.value}</dd>
          </div>
        ))}
      </dl>
      {notes && <p className="text-sm text-text-muted">{notes}</p>}
    </div>
  );
}
