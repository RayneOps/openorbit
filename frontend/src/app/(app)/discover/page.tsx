"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { OpportunityBrowser } from "@/components/OpportunityBrowser";
import { SearchBuilder } from "@/components/SearchBuilder";
import { PageHeader } from "@/components/ui";
import { cn } from "@/lib/format";

type Tab = "intelligent" | "browse";

function DiscoverTabs({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <div className="flex gap-1 border-b border-hair">
      {(["intelligent", "browse"] as Tab[]).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => setTab(t)}
          className={cn(
            "px-4 py-2 text-sm font-medium transition-colors",
            tab === t
              ? "border-b-2 border-ink text-ink"
              : "text-muted hover:text-ink",
          )}
        >
          {t === "intelligent" ? "Intelligent Search" : "Browse & Filter"}
        </button>
      ))}
    </div>
  );
}

function Browser() {
  const params = useSearchParams();
  const type = params.get("type");
  return (
    <OpportunityBrowser
      initial={{
        sort: params.get("sort") === "newest" ? "newest" : "deadline",
        types: type ? [type] : [],
      }}
    />
  );
}

export default function DiscoverPage() {
  const [tab, setTab] = useState<Tab>("intelligent");

  return (
    <>
      <PageHeader
        eyebrow="Discover"
        title="Find opportunities"
        description="Describe what you want in plain language, or browse and filter the full catalog."
      />
      <DiscoverTabs tab={tab} setTab={setTab} />
      <div className="mt-6">
        {tab === "intelligent" ? (
          <SearchBuilder />
        ) : (
          <Suspense>
            <Browser />
          </Suspense>
        )}
      </div>
    </>
  );
}
