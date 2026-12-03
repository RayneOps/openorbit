"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { OpportunityCard } from "@/components/OpportunityCard";
import { useUser } from "@/components/UserProvider";
import { CardSkeleton, ConfigNotice, EmptyState, ErrorNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { LIST_COLUMNS } from "@/lib/constants";
import { deadlineLabel, greeting } from "@/lib/format";
import { useMatches, useSaved } from "@/lib/hooks";
import { getSupabase } from "@/lib/supabase/client";
import type { MatchResult, OpportunityListItem } from "@/lib/types";

interface Recommendation { opportunity: OpportunityListItem; match: MatchResult }

// ---------------------------------------------------------------------------
// Stat tile
// ---------------------------------------------------------------------------

function StatTile({
  label, value, sub, href, intent = "neutral",
}: {
  label: string; value: number | undefined; sub?: string; href?: string;
  intent?: "neutral" | "signal" | "alert" | "caution" | "info";
}) {
  const colorMap = {
    neutral: "text-ink",
    signal: "text-signal",
    alert: "text-alert",
    caution: "text-caution",
    info: "text-info",
  };
  const content = (
    <div className="card p-4 flex flex-col gap-1 group">
      <p className="eyebrow">{label}</p>
      <p className={`font-mono text-3xl font-semibold leading-none tracking-tight ${colorMap[intent]}`}>
        {value === undefined ? <span className="skeleton inline-block h-8 w-12 align-middle" /> : value.toLocaleString()}
      </p>
      {sub && <p className="text-[11px] text-faint">{sub}</p>}
    </div>
  );
  if (href) return <Link href={href} className="card-interactive block">{content}</Link>;
  return content;
}

// ---------------------------------------------------------------------------
// Activity item
// ---------------------------------------------------------------------------

function ActivityItem({ icon, label, detail, time, status }: {
  icon: string; label: string; detail?: string; time?: string;
  status?: "running" | "waiting" | "done" | "failed" | "idle";
}) {
  const statusDot: Record<string, string> = {
    running: "status-dot-running",
    waiting: "status-dot-waiting",
    done: "status-dot-done",
    failed: "status-dot-failed",
    idle: "status-dot-idle",
  };
  return (
    <div className="flex items-start gap-3 py-2.5">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-wash text-muted">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d={icon} />
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {status && <span className={statusDot[status] ?? "status-dot-idle"} />}
          <p className="text-sm font-medium truncate">{label}</p>
        </div>
        {detail && <p className="text-xs text-muted truncate">{detail}</p>}
      </div>
      {time && <p className="shrink-0 font-mono text-[10px] text-faint">{time}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quick action button
// ---------------------------------------------------------------------------

function QuickAction({ label, href, icon }: { label: string; href: string; icon: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 rounded-sm border border-hair bg-paper px-3 py-2.5 text-sm font-medium transition-colors hover:border-ink hover:bg-wash">
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d={icon} />
      </svg>
      {label}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function CommandCenterPage() {
  const { profile } = useUser();
  const { saved, toggle } = useSaved();

  const [counts, setCounts] = useState<{
    newWeek: number; closing: number; saved: number; active: number;
  } | null>(null);
  const [closing, setClosing] = useState<OpportunityListItem[] | null>(null);
  const [recs, setRecs] = useState<Recommendation[] | null>(null);
  const [recError, setRecError] = useState<ApiError | null>(null);
  const [profileIncomplete, setProfileIncomplete] = useState(false);
  const [recentTasks, setRecentTasks] = useState<Array<{
    id: string; title: string; status: string; progress_summary?: string; updated_at: string;
  }>>([]);

  useEffect(() => {
    const sb = getSupabase();
    const now = new Date();
    const in14 = new Date(now.getTime() + 14 * 86_400_000).toISOString();
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();

    Promise.all([
      sb.from("opportunities").select("id", { count: "exact", head: true }).eq("status", "published").gte("first_discovered_at", weekAgo),
      sb.from("opportunities").select("id", { count: "exact", head: true }).eq("status", "published").gte("deadline", now.toISOString()).lte("deadline", in14),
      sb.from("saved_opportunities").select("opportunity_id", { count: "exact", head: true }),
      sb.from("applications").select("id", { count: "exact", head: true }).in("status", ["Planning", "Preparing", "Applied", "Shortlisted"]),
    ]).then(([a, b, c, d]) => setCounts({ newWeek: a.count ?? 0, closing: b.count ?? 0, saved: c.count ?? 0, active: d.count ?? 0 }));

    sb.from("opportunities")
      .select(LIST_COLUMNS)
      .eq("status", "published")
      .is("merged_into", null)
      .gte("deadline", now.toISOString())
      .lte("deadline", in14)
      .order("deadline")
      .limit(5)
      .then(({ data }) => setClosing((data as unknown as OpportunityListItem[]) ?? []));

    api<{ results: Recommendation[]; profile_incomplete: boolean }>("/match/recommendations?limit=4")
      .then((r) => { setRecs(r.results); setProfileIncomplete(r.profile_incomplete); })
      .catch((e) => setRecError(e as ApiError));

    api<{ tasks: Array<{ id: string; title: string; status: string; progress_summary?: string; updated_at: string }> }>("/agents/tasks?limit=5")
      .then((r) => setRecentTasks(r.tasks))
      .catch(() => { /* graceful — agent tasks are optional on the command center */ });
  }, []);

  const recIds = (recs ?? []).map((r) => r.opportunity.id);
  const { matches } = useMatches(recIds);
  const firstName = profile?.full_name?.split(" ")[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="animate-fade-up">
        <p className="eyebrow mb-1.5">Command Center</p>
        <h1 className="display text-4xl leading-tight sm:text-5xl">
          {greeting()}{firstName ? `, ${firstName}` : ""}.
        </h1>
        <p className="mt-2 text-sm text-muted">Your opportunity intelligence at a glance.</p>
      </header>

      {/* Profile incomplete banner */}
      {profileIncomplete && (
        <div className="flex flex-col gap-3 border border-caution/40 bg-caution-wash px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between animate-fade-in">
          <p className="text-caution font-medium">Profile incomplete — eligibility matching is limited.</p>
          <Link href="/workspaces" className="btn-secondary btn-sm shrink-0">Complete profile</Link>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 animate-fade-up" style={{ animationDelay: "60ms" }}>
        <StatTile label="New this week" value={counts?.newWeek} href="/discover?sort=newest" />
        <StatTile label="Closing in 14 days" value={counts?.closing} href="/deadlines" intent={counts?.closing ? "alert" : "neutral"} />
        <StatTile label="Saved" value={counts?.saved} href="/saved" />
        <StatTile label="Active applications" value={counts?.active} href="/applications" intent={counts?.active ? "signal" : "neutral"} />
      </div>

      {/* Main grid */}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* Left: Recommendations */}
        <section className="animate-fade-up" style={{ animationDelay: "80ms" }}>
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 className="eyebrow text-ink">Recommended for you</h2>
            <Link href="/discover" className="text-xs text-muted hover:text-ink">Discover all →</Link>
          </div>

          {recError ? (
            recError.notConfigured || recError.unreachable ? (
              <ConfigNotice
                service="Matching engine"
                detail="Recommendations require the OpenOrbit backend to be running and configured."
              />
            ) : <ErrorNotice message={recError.message} />
          ) : !recs ? (
            <div className="grid gap-3 md:grid-cols-2"><CardSkeleton count={2} /></div>
          ) : recs.length === 0 ? (
            <EmptyState
              title="No recommendations yet"
              body="Complete your profile and add projects so the matching engine has context."
              action={<Link href="/workspaces" className="btn-primary btn-sm">Set up profile</Link>}
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {recs.map((r, i) => (
                <OpportunityCard
                  key={r.opportunity.id}
                  opportunity={r.opportunity}
                  match={r.match}
                  showReasons
                  index={i}
                  saved={saved.has(r.opportunity.id)}
                  onToggleSave={toggle}
                />
              ))}
            </div>
          )}
        </section>

        {/* Right column */}
        <div className="flex flex-col gap-6">
          {/* Quick actions */}
          <section className="animate-fade-up" style={{ animationDelay: "100ms" }}>
            <h2 className="eyebrow text-ink mb-3">Quick actions</h2>
            <div className="flex flex-col gap-2">
              <QuickAction label="Run agent task" href="/agents/new" icon="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              <QuickAction label="Discover opportunities" href="/discover" icon="M11 4a7 7 0 1 0 0 14A7 7 0 0 0 11 4zm9 16-4-4" />
              <QuickAction label="Set up a monitor" href="/monitors/new" icon="M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" />
              <QuickAction label="Prepare application" href="/applications" icon="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 0 2-2h2a2 2 0 0 0 2 2m-6 9 2 2 4-4" />
            </div>
          </section>

          {/* Agent activity */}
          <section className="animate-fade-up" style={{ animationDelay: "120ms" }}>
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="eyebrow text-ink">Recent agent tasks</h2>
              <Link href="/agents" className="text-xs text-muted hover:text-ink">View all →</Link>
            </div>
            <div className="card divide-y divide-hair">
              <div className="px-4">
                {recentTasks.length === 0 ? (
                  <div className="py-3">
                    <p className="text-xs text-muted">No agent tasks yet.</p>
                  </div>
                ) : (
                  recentTasks.map((t) => {
                    const statusMap: Record<string, "running" | "waiting" | "done" | "failed" | "idle"> = {
                      running: "running", planning: "running", queued: "idle",
                      waiting_approval: "waiting", completed: "done",
                      failed: "failed", cancelled: "idle", paused: "idle",
                    };
                    return (
                      <ActivityItem
                        key={t.id}
                        icon="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
                        label={t.title}
                        detail={t.progress_summary}
                        time={new Date(t.updated_at).toLocaleDateString()}
                        status={statusMap[t.status] ?? "idle"}
                      />
                    );
                  })
                )}
              </div>
              <div className="px-4 py-2">
                <Link href="/agents" className="text-xs text-muted hover:text-ink">
                  {recentTasks.length === 0 ? "No active tasks — create one →" : "See all tasks →"}
                </Link>
              </div>
            </div>
          </section>

          {/* Closing soon */}
          <section className="animate-fade-up" style={{ animationDelay: "140ms" }}>
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="eyebrow text-ink">Closing soon</h2>
              <Link href="/deadlines" className="text-xs text-muted hover:text-ink">All deadlines →</Link>
            </div>
            {!closing ? (
              <div className="space-y-1"><CardSkeleton count={2} /></div>
            ) : closing.length === 0 ? (
              <p className="text-sm text-muted">Nothing closes in the next 14 days.</p>
            ) : (
              <ul className="card divide-y divide-hair">
                {closing.map((o) => {
                  const d = deadlineLabel(o.deadline);
                  return (
                    <li key={o.id}>
                      <Link
                        href={`/opportunities/${o.slug}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-wash"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{o.title}</span>
                          <span className="text-xs text-muted">{o.type}</span>
                        </span>
                        <span className={`shrink-0 font-mono text-xs ${d.tone === "urgent" ? "text-alert" : "text-muted"}`}>
                          {d.text}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
