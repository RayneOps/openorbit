"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { EmptyState, ErrorNotice, PageHeader, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/format";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type MonitorFrequency = "daily" | "weekly" | "custom";
type MonitorStatus = "active" | "paused" | "error" | "deleted";

interface Monitor {
  id: string;
  name: string;
  description?: string;
  frequency: MonitorFrequency;
  status: MonitorStatus;
  last_run_at?: string;
  next_run_at?: string;
  total_matches: number;
  new_since_last: number;
  last_results_count?: number;
  search_spec: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Create monitor panel
// ---------------------------------------------------------------------------

function CreateMonitorPanel({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [freq, setFreq] = useState<MonitorFrequency>("daily");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || query.length < 10) return;
    setSubmitting(true);
    setError(null);
    try {
      // Parse the query into a spec first, then create the monitor
      const parsed = await api<{ spec: Record<string, unknown>; description: string }>("/search/parse", {
        method: "POST",
        body: JSON.stringify({ query }),
      });
      await api("/monitors", {
        method: "POST",
        body: JSON.stringify({
          name,
          instructions: query,
          search_spec: parsed.spec,
          frequency: freq,
        }),
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create monitor.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-5 border-ink animate-fade-up">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-medium">New monitor</h2>
        <button type="button" onClick={onClose} className="text-faint hover:text-ink">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="label">Monitor name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field"
            placeholder="Fully funded AI programs"
          />
        </div>

        <div>
          <label className="label">Search instructions</label>
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="field-area min-h-[80px]"
            placeholder="Find fully funded fellowships and conferences for Nigerian students in AI, with no application fee, open to undergraduates…"
          />
        </div>

        <div>
          <label className="label">Check frequency</label>
          <div className="flex gap-2">
            {(["daily", "weekly"] as MonitorFrequency[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFreq(f)}
                className={cn("btn-sm btn", freq === f ? "btn-primary" : "btn-secondary")}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-xs text-alert">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-hair">
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">Cancel</button>
          <button type="submit" disabled={!name || query.length < 10 || submitting} className="btn-primary btn-sm">
            {submitting ? <Spinner /> : "Create monitor"}
          </button>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Monitor card
// ---------------------------------------------------------------------------

function MonitorCard({
  monitor,
  onToggle,
  onDelete,
}: {
  monitor: Monitor;
  onToggle: (id: string, pause: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const isActive = monitor.status === "active";
  const isError = monitor.status === "error";

  const dotClass = isActive ? "status-dot-running" : isError ? "status-dot-failed" : "status-dot-idle";

  const specSummary = (() => {
    const s = monitor.search_spec as Record<string, unknown>;
    const parts: string[] = [];
    const kw = s.keywords as string[] | undefined;
    const cats = s.categories as string[] | undefined;
    if (kw?.length) parts.push(kw.slice(0, 2).join(", "));
    if (cats?.length) parts.push(cats[0]);
    if (s.free_only) parts.push("no fee");
    if (s.fully_funded) parts.push("fully funded");
    const nat = s.nationality as string[] | undefined;
    if (nat?.length) parts.push(`open to ${nat[0]}`);
    return parts.join(" · ") || "All opportunities";
  })();

  return (
    <div className="card p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("status-dot", dotClass)} />
            <p className="font-medium truncate">{monitor.name}</p>
          </div>
          <p className="mt-0.5 text-xs text-muted">{specSummary}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggle(monitor.id, isActive)}
            className={cn("btn-sm btn", isActive ? "btn-secondary" : "btn-primary")}
          >
            {isActive ? "Pause" : "Resume"}
          </button>
          <button
            type="button"
            onClick={() => onDelete(monitor.id)}
            className="btn-sm btn-ghost text-faint hover:text-alert"
            title="Delete monitor"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        </div>
      </div>

      {monitor.new_since_last > 0 && (
        <div className="flex items-center gap-2 rounded-sm border border-signal/30 bg-signal/5 px-3 py-2">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-signal" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" />
          </svg>
          <p className="text-xs text-signal font-medium">
            {monitor.new_since_last} new {monitor.new_since_last === 1 ? "match" : "matches"} since last run
          </p>
          <Link href="/discover" className="ml-auto text-xs text-signal underline underline-offset-2">
            View →
          </Link>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-hair pt-2">
        <div className="flex items-center gap-3 text-[11px] text-faint">
          <span className="capitalize">{monitor.frequency}</span>
          {monitor.last_run_at && (
            <span>Last: {new Date(monitor.last_run_at).toLocaleDateString()}</span>
          )}
          {monitor.next_run_at && (
            <span>Next: {new Date(monitor.next_run_at).toLocaleDateString()}</span>
          )}
        </div>
        <span className="chip text-[10px]">{monitor.total_matches} total</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function MonitorsPage() {
  const [creating, setCreating] = useState(false);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMonitors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ monitors: Monitor[] }>("/monitors");
      setMonitors(res.monitors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load monitors.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadMonitors(); }, [loadMonitors]);

  const toggleMonitor = async (id: string, pause: boolean) => {
    try {
      await api(`/monitors/${id}/${pause ? "pause" : "resume"}`, { method: "POST", body: "{}" });
      void loadMonitors();
    } catch { /* noop */ }
  };

  const deleteMonitor = async (id: string) => {
    try {
      await api(`/monitors/${id}`, { method: "DELETE" });
      void loadMonitors();
    } catch { /* noop */ }
  };

  const active = monitors.filter((m) => m.status === "active");
  const paused = monitors.filter((m) => ["paused", "error"].includes(m.status));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Opportunity Monitors"
        title="Monitors"
        description="Persistent searches that run on a schedule and notify you when new opportunities match your criteria."
        actions={
          <button onClick={() => setCreating(true)} className="btn-primary">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New monitor
          </button>
        }
      />

      {creating && <CreateMonitorPanel onClose={() => setCreating(false)} onCreated={loadMonitors} />}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading monitors…</div>
      ) : error ? (
        <ErrorNotice message={error} onRetry={loadMonitors} />
      ) : monitors.length === 0 ? (
        <EmptyState
          title="No monitors yet"
          body="Set up a persistent search to be notified when new opportunities are discovered. Monitors run on a schedule and detect new matches, deadline changes, and opened applications."
          action={
            <button onClick={() => setCreating(true)} className="btn-primary btn-sm">
              Create first monitor
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          {active.length > 0 && (
            <section>
              <h2 className="eyebrow text-ink mb-3">Active ({active.length})</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {active.map((m) => (
                  <MonitorCard key={m.id} monitor={m} onToggle={toggleMonitor} onDelete={deleteMonitor} />
                ))}
              </div>
            </section>
          )}

          {paused.length > 0 && (
            <section>
              <h2 className="eyebrow text-ink mb-3">Paused ({paused.length})</h2>
              <div className="grid gap-3 md:grid-cols-2 opacity-60">
                {paused.map((m) => (
                  <MonitorCard key={m.id} monitor={m} onToggle={toggleMonitor} onDelete={deleteMonitor} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* How monitors work */}
      {monitors.length === 0 && (
        <section className="border-t border-hair pt-6">
          <h2 className="eyebrow mb-4">How monitors work</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: "M21 21l-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z",
                title: "Scheduled search",
                body: "The Monitoring Agent runs your search specification on a schedule against known sources.",
              },
              {
                icon: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
                title: "Smart deduplication",
                body: "Already-seen opportunities are filtered out. Only genuinely new matches generate notifications.",
              },
              {
                icon: "M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341",
                title: "Change detection",
                body: "Monitors detect deadline extensions, newly opened applications, and eligibility updates.",
              },
            ].map((item) => (
              <div key={item.title} className="card p-4">
                <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-sm bg-wash">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d={item.icon} />
                  </svg>
                </div>
                <p className="text-sm font-medium">{item.title}</p>
                <p className="mt-1 text-xs text-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
