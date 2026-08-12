import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BadgeCheck } from "lucide-react";
import { getOrganization, searchOpportunities } from "@/lib/api";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";

async function load(slug: string) {
  try {
    return await getOrganization(slug);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const data = await load(params.slug);
  if (!data) return { title: "Organization not found" };
  return { title: data.organization.name };
}

export default async function OrganizationDetailPage({ params }: { params: { slug: string } }) {
  const data = await load(params.slug);
  if (!data) notFound();
  const { organization } = data;

  let opportunities: Awaited<ReturnType<typeof searchOpportunities>> | null = null;
  try {
    opportunities = await searchOpportunities({ organizationSlug: organization.slug, pageSize: 50 });
  } catch {
    opportunities = null;
  }

  const orgOpportunities = opportunities?.items ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">{organization.name}</h1>
        {organization.verified && <BadgeCheck size={20} className="text-success" />}
      </div>
      {organization.type && <p className="mt-1 text-sm text-text-muted">{organization.type}</p>}
      {organization.description && (
        <p className="mt-4 max-w-2xl text-text-secondary">{organization.description}</p>
      )}
      {organization.website && (
        <a
          href={organization.website}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-2 inline-block text-sm text-primary hover:text-primary-hover"
        >
          Official website ↗
        </a>
      )}

      <div className="mt-4 flex gap-6 text-sm text-text-secondary">
        <span>{organization.opportunityCount} opportunities listed</span>
        <span>{organization.verifiedOpportunityCount} verified</span>
      </div>

      <h2 className="mb-4 mt-10 text-lg font-semibold text-text-primary">Opportunities</h2>
      {orgOpportunities.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {orgOpportunities.map((o) => (
            <OpportunityCard key={o.id} opportunity={o} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-text-muted">No opportunities listed for this organization yet.</p>
      )}
    </div>
  );
}
