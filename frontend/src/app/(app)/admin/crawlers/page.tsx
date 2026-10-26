"use client";

import { useEffect, useState } from "react";

import { PageHeader, Section, Spinner, Stat } from "@/components/ui";
import { cn, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

interface Run {
  id: string; crawler: string; started_at: string; finished_at: string | null; status: string; discovery_query: string | null;
  pages_discovered: number; pages_queued: number; opportunities_found: number; error: string | null;
  source: { name: string } | null;
}
interface Page { id: string; source_url: string; page_title: string | null; status: string; error: string | null; crawler: string; relevance_score: number; discovered_at: string }
interface Stats { pages_pending: number; pages_processed_24h: number; pages_rejected_24h: number; pages_failed_24h: number; ai_calls_24h: number; ai_errors_24h: number; ai_tokens_24h: number }

export default function CrawlersPage() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [pageFilter, setPageFilter] = useState("failed");

  useEffect(() => {
    const sb = getSupabase();
    sb.from("crawl_runs").select("*, source:sources(name)").order("started_at", { ascending: false }).limit(60)
      .then(({ data }) => setRuns((data as Run[]) ?? []));
    sb.rpc("admin_stats").then(({ data }) => setStats(data as Stats));
  }, []);

  useEffect(() => {
    getSupabase().from("raw_pages").select("id,source_url,page_title,status,error,crawler,relevance_score,discovered_at")
      .eq("status", pageFilter).order("discovered_at", { ascending: false }).limit(40)
      .then(({ data }) => setPages((data as Page[]) ?? []));
  }, [pageFilter]);

  return (
    <>
      <PageHeader eyebrow="Admin" title="Crawler & AI monitor" />
      <div className="space-y-12">
        <Section title="Crawl runs">
          {!runs ? <Spinner /> : (
            <div className="overflow-x-auto border-t border-ink">
              <table className="w-full min-w-[820px] text-sm">
                <thead><tr className="text-left">
                  {["Source", "Crawler", "Started", "Status", "Pages", "Queued for AI", "Opportunities", "Errors"].map((h) => <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>)}
                </tr></thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id} className="border-b border-hair align-top">
                      <td className="py-2.5 pr-4">{r.source?.name ?? <span className="text-muted">Search: “{r.discovery_query}”</span>}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{r.crawler}</td>
                      <td className="py-2.5 pr-4 text-xs">{timeAgo(r.started_at)}</td>
                      <td className={cn("py-2.5 pr-4 text-xs", r.status === "failed" && "text-alert", r.status === "success" && "text-signal")}>{r.status}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{r.pages_discovered}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{r.pages_queued}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{r.opportunities_found}</td>
                      <td className="max-w-xs py-2.5 pr-4 text-xs text-muted"><p className="line-clamp-2" title={r.error ?? ""}>{r.error ?? "—"}</p></td>
                    </tr>
                  ))}
                  {runs.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-sm text-muted">No crawls have run yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="AI monitor" className="scroll-mt-8">
          <div id="ai" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Stat label="Processing queue" value={stats?.pages_pending} />
            <Stat label="Processed (24h)" value={stats?.pages_processed_24h} />
            <Stat label="Rejected (24h)" value={stats?.pages_rejected_24h} />
            <Stat label="Failed (24h)" value={stats?.pages_failed_24h} />
            <Stat label="AI calls (24h)" value={stats?.ai_calls_24h} />
            <Stat label="AI failures (24h)" value={stats?.ai_errors_24h} />
            <Stat label="Tokens (24h)" value={stats?.ai_tokens_24h} />
          </div>
        </Section>

        <Section title="Pages" action={
          <select className="h-8 border border-hair bg-paper px-2 text-xs" value={pageFilter} onChange={(e) => setPageFilter(e.target.value)}>
            {["pending", "processing", "processed", "rejected", "duplicate", "failed"].map((s) => <option key={s}>{s}</option>)}
          </select>}>
          <ul className="divide-y divide-hair border-y border-ink text-sm">
            {pages.map((p) => (
              <li key={p.id} className="grid gap-1 py-2.5 sm:grid-cols-[1fr_90px_60px_80px] sm:gap-4">
                <span className="min-w-0">
                  <a href={p.source_url} target="_blank" rel="noopener noreferrer" className="block truncate hover:underline">{p.page_title || p.source_url}</a>
                  {p.error && <span className="block text-xs text-muted">{p.error}</span>}
                </span>
                <span className="font-mono text-xs">{p.crawler}</span>
                <span className="font-mono text-xs" title="Deterministic relevance score">{p.relevance_score}</span>
                <span className="text-xs text-faint">{timeAgo(p.discovered_at)}</span>
              </li>
            ))}
            {pages.length === 0 && <li className="py-6 text-center text-muted">No {pageFilter} pages.</li>}
          </ul>
        </Section>
      </div>
    </>
  );
}
