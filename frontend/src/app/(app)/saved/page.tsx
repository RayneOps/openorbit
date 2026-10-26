"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { OpportunityCard } from "@/components/OpportunityCard";
import { CardSkeleton, EmptyState, PageHeader } from "@/components/ui";
import { LIST_COLUMNS } from "@/lib/constants";
import { useMatches, useSaved } from "@/lib/hooks";
import { getSupabase } from "@/lib/supabase/client";
import type { OpportunityListItem } from "@/lib/types";

export default function SavedPage() {
  const [items, setItems] = useState<OpportunityListItem[] | null>(null);
  const { saved, toggle } = useSaved();

  useEffect(() => {
    getSupabase().from("saved_opportunities").select(`created_at, opportunity:opportunities(${LIST_COLUMNS})`)
      .order("created_at", { ascending: false })
      .then(({ data }) => setItems((data ?? []).map((r) => r.opportunity as unknown as OpportunityListItem).filter(Boolean)));
  }, []);

  const visible = (items ?? []).filter((o) => saved.has(o.id));
  const { matches } = useMatches((items ?? []).map((o) => o.id));
  const open = visible.filter((o) => o.status === "published");
  const closed = visible.filter((o) => o.status !== "published");

  return (
    <>
      <PageHeader eyebrow="Saved" title="Saved opportunities" description="You'll be reminded as deadlines approach (if notifications are enabled in your profile)." />
      {!items ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><CardSkeleton count={3} /></div>
        : visible.length === 0 ? <EmptyState title="Nothing saved yet" body="Save opportunities from Discover to keep them here." action={<Link href="/discover" className="btn-primary btn-sm">Discover</Link>} />
        : (
          <div className="space-y-10">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {open.map((o, i) => <OpportunityCard key={o.id} opportunity={o} match={matches[o.id]} index={i} saved onToggleSave={toggle} />)}
            </div>
            {closed.length > 0 && (
              <div>
                <p className="eyebrow mb-3">Closed</p>
                <div className="grid gap-4 opacity-70 md:grid-cols-2 xl:grid-cols-3">
                  {closed.map((o, i) => <OpportunityCard key={o.id} opportunity={o} index={i} saved onToggleSave={toggle} />)}
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );
}
