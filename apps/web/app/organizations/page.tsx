import type { Metadata } from "next";
import { OrganizationCard } from "@/components/opportunity/organization-card";
import { getOrganizations } from "@/lib/api";

export const metadata: Metadata = {
  title: "Organizations",
  description: "Browse organizations running fellowships, hackathons, grants and more.",
};

export default async function OrganizationsPage() {
  let organizations: Awaited<ReturnType<typeof getOrganizations>> = [];
  let loadError = false;
  try {
    organizations = await getOrganizations();
  } catch {
    loadError = true;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight text-text-primary">Organizations</h1>
      <p className="mt-1 text-sm text-text-muted">
        Appearing in this directory does not imply endorsement — verify claims on each opportunity's
        official source.
      </p>

      {loadError && (
        <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-6 text-sm text-danger">
          Couldn't reach the opportunities API.
        </p>
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {organizations.map((org) => (
          <OrganizationCard key={org.id} organization={org} />
        ))}
      </div>
    </div>
  );
}
