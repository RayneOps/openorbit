import Link from "next/link";
import { BadgeCheck, Building2 } from "lucide-react";
import type { OrganizationSummary } from "@rayne/types";
import { Card } from "@/components/ui/card";

export function OrganizationCard({ organization }: { organization: OrganizationSummary }) {
  return (
    <Link href={`/organizations/${organization.slug}`}>
      <Card className="flex items-center gap-3 p-4 transition-colors hover:border-primary/40 hover:bg-surface-hover">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary-muted text-accent">
          <Building2 size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-sm font-semibold text-text-primary">
            {organization.name}
            {organization.verifiedOpportunityCount > 0 && (
              <BadgeCheck size={14} className="flex-shrink-0 text-success" />
            )}
          </p>
          <p className="text-xs text-text-muted">
            {organization.opportunityCount} opportunit{organization.opportunityCount === 1 ? "y" : "ies"}
            {organization.type ? ` · ${organization.type}` : ""}
          </p>
        </div>
      </Card>
    </Link>
  );
}
