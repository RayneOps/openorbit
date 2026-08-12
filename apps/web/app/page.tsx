import Link from "next/link";
import { SearchBar } from "@/components/search-bar";
import { SectionHeading } from "@/components/ui/section-heading";
import { OpportunityCard } from "@/components/opportunity/opportunity-card";
import { getHomeSections } from "@/lib/api";
import { brand } from "@rayne/config";

const QUICK_FILTERS = [
  { emoji: "🔥", label: "Closing Soon", href: "/opportunities?closingSoon=true" },
  { emoji: "💰", label: "Fully Funded", href: "/opportunities?fundingStatus=FULLY_FUNDED" },
  { emoji: "🌍", label: "International", href: "/opportunities?format=PHYSICAL,HYBRID" },
  { emoji: "💻", label: "Online", href: "/opportunities?format=ONLINE" },
  { emoji: "🏆", label: "Competitions", href: "/opportunities?type=COMPETITION,HACKATHON,PITCH_COMPETITION" },
  { emoji: "🚀", label: "Fellowships", href: "/opportunities?type=FELLOWSHIP" },
  { emoji: "🎓", label: "For Students", href: "/opportunities?type=SCHOLARSHIP,INTERNSHIP" },
  { emoji: "✈", label: "Travel Covered", href: "/opportunities?travelCovered=true" },
];

function EmptySection({ label }: { label: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-border-subtle p-6 text-sm text-text-muted">
      No {label.toLowerCase()} opportunities yet — check back soon, or{" "}
      <Link href="/opportunities" className="text-primary hover:text-primary-hover">
        browse everything
      </Link>
      .
    </p>
  );
}

export default async function HomePage() {
  let sections: Awaited<ReturnType<typeof getHomeSections>> | null = null;
  let loadError = false;
  try {
    sections = await getHomeSections();
  } catch {
    loadError = true;
  }

  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-hero">
        <div className="mx-auto max-w-5xl px-4 py-20 text-center sm:px-6 sm:py-28 lg:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-accent">
            Opportunity intelligence, not just a directory
          </span>
          <h1 className="mt-6 text-4xl font-bold tracking-tight text-text-primary sm:text-5xl lg:text-6xl">
            Find opportunities that
            <span className="bg-gradient-primary bg-clip-text text-transparent"> move you forward.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-text-secondary">
            Fellowships, hackathons, training, funding, and global experiences — {brand.name} turns
            scattered listings into decision-ready profiles, so you know exactly what you're getting
            into before you apply.
          </p>

          <div className="mx-auto mt-8 max-w-2xl">
            <SearchBar size="lg" />
          </div>

          <div className="mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-2">
            {QUICK_FILTERS.map((f) => (
              <Link
                key={f.label}
                href={f.href}
                className="rounded-full border border-border bg-surface/70 px-3 py-1.5 text-sm text-text-secondary backdrop-blur-sm transition-colors hover:border-primary/40 hover:text-text-primary"
              >
                <span className="mr-1.5">{f.emoji}</span>
                {f.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-16 sm:px-6 lg:px-8">
        {loadError && (
          <p className="rounded-2xl border border-danger/30 bg-danger/5 p-6 text-sm text-danger">
            Couldn't reach the opportunities API. Make sure it's running at{" "}
            <code className="rounded bg-background-elevated px-1.5 py-0.5">apps/api</code> (see README).
          </p>
        )}

        {sections && (
          <>
            <section>
              <SectionHeading
                title="Featured opportunities"
                subtitle="Verified, high-scoring opportunities worth your attention"
              />
              {sections.featured.length ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.featured.map((o) => (
                    <OpportunityCard key={o.id} opportunity={o} />
                  ))}
                </div>
              ) : (
                <EmptySection label="featured" />
              )}
            </section>

            <section>
              <SectionHeading title="🔥 Closing soon" subtitle="Deadlines within the next 14 days" />
              {sections.closingSoon.length ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.closingSoon.map((o) => (
                    <OpportunityCard key={o.id} opportunity={o} />
                  ))}
                </div>
              ) : (
                <EmptySection label="closing soon" />
              )}
            </section>

            <section>
              <SectionHeading title="💰 Fully funded" subtitle="Confirmed by the organizer — never inferred" />
              {sections.fullyFunded.length ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.fullyFunded.map((o) => (
                    <OpportunityCard key={o.id} opportunity={o} />
                  ))}
                </div>
              ) : (
                <EmptySection label="fully funded" />
              )}
            </section>

            <section>
              <SectionHeading title="Recently added" />
              {sections.recentlyAdded.length ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.recentlyAdded.map((o) => (
                    <OpportunityCard key={o.id} opportunity={o} />
                  ))}
                </div>
              ) : (
                <EmptySection label="recent" />
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
