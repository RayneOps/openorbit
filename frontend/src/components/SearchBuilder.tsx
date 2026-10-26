"use client";

/**
 * SearchBuilder — Phase 2 intelligent search panel.
 *
 * Renders a NL search input that calls POST /api/search.
 * Shows the parsed spec summary, results count, mode toggle (db/live),
 * and save search / create monitor actions.
 *
 * Separate from OpportunityBrowser (which remains for filter-based browsing).
 */

import { useState } from "react";

import { OpportunityCard } from "@/components/OpportunityCard";
import { CardSkeleton, EmptyState, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useSaved } from "@/lib/hooks";
import type { OpportunityListItem } from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SearchResult {
  mode: string;
  results?: OpportunityListItem[];
  count?: number;
  description?: string;
  parse_method?: string;
  spec?: Record<string, unknown>;
  task_id?: string;
  status?: string;
  saved_id?: string | null;
}

interface ParseResult {
  spec: Record<string, unknown>;
  description: string;
  parse_method: string;
  validation_errors: string[];
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SpecBadge({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-hair bg-surface px-2 py-0.5 text-xs text-muted">
      <span className="font-medium text-ink">{label}</span> {value}
    </span>
  );
}

function SpecPreview({ description, method }: { description: string; method: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">Interpreted as:</span>
      <span className="text-xs font-medium text-ink">{description}</span>
      {method === "ai" && (
        <span className="chip chip-signal text-[10px]">AI</span>
      )}
      {method === "rules" && (
        <span className="chip text-[10px]">rules</span>
      )}
    </div>
  );
}

function LiveTaskStatus({ taskId }: { taskId: string }) {
  return (
    <div className="rounded-lg border border-signal/30 bg-signal/5 p-4">
      <div className="flex items-center gap-2">
        <span className="status-dot status-dot-running" />
        <span className="text-sm font-medium text-ink">Live discovery running</span>
      </div>
      <p className="mt-1 text-xs text-muted">
        The Discovery Agent is searching the web for new opportunities.
        Task ID: <code className="font-mono">{taskId.slice(0, 8)}</code>
      </p>
      <a href="/agents" className="mt-2 inline-block text-xs text-signal underline">
        Track progress in Agent Workspace →
      </a>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function SearchBuilder() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"db" | "live">("db");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [savingSearch, setSavingSearch] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [creatingMonitor, setCreatingMonitor] = useState(false);
  const [monitorSuccess, setMonitorSuccess] = useState(false);
  const { saved, toggle } = useSaved();

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setSaveSuccess(null);
    setMonitorSuccess(false);

    try {
      const res = await api<SearchResult>("/search", {
        method: "POST",
        body: JSON.stringify({ query: q, spec: null }),
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Search failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const saveSearch = async () => {
    if (!query.trim() || !result?.spec) return;
    setSavingSearch(true);
    try {
      const res = await api<{ saved_searches: { id: string }[] } | { saved_id: string }>("/search", {
        method: "POST",
        body: JSON.stringify({
          query: query.trim(),
          spec: result.spec,
          save_as: query.trim().slice(0, 80),
        }),
      });
      const id = "saved_id" in res ? res.saved_id : null;
      setSaveSuccess(id ? "Search saved." : "Saved.");
    } catch {
      setSaveSuccess("Could not save — please try again.");
    } finally {
      setSavingSearch(false);
    }
  };

  const createMonitor = async () => {
    if (!saveSuccess || !result?.spec) return;
    setCreatingMonitor(true);
    try {
      // Save first if not already saved
      const saveRes = await api<{ saved_id: string }>("/search", {
        method: "POST",
        body: JSON.stringify({
          query: query.trim(),
          spec: result.spec,
          save_as: query.trim().slice(0, 80),
        }),
      });
      const savedId = saveRes.saved_id;
      if (savedId) {
        await api(`/search/saved/${savedId}/monitor`, {
          method: "POST",
          body: JSON.stringify({ frequency: "daily" }),
        });
        setMonitorSuccess(true);
      }
    } catch {
      // ignore — the user can set up the monitor from /monitors
    } finally {
      setCreatingMonitor(false);
    }
  };

  const examples = [
    "Free AI hackathons open to Nigerian students",
    "Fully funded fellowships for African undergrads",
    "Startup competitions with $10k+ prize, no fee",
    "Research grants closing this month",
  ];

  return (
    <div className="space-y-6">
      {/* Search input */}
      <form onSubmit={runSearch} className="flex gap-2">
        <input
          className="field h-12 flex-1 text-base"
          placeholder={'Describe what you\'re looking for — e.g. "free AI hackathons for Nigerian students"'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Intelligent search"
        />
        <button
          type="submit"
          className="btn-primary h-12 px-6"
          disabled={loading || !query.trim()}
        >
          {loading ? <Spinner /> : "Search"}
        </button>
      </form>

      {/* Mode toggle + examples */}
      {!result && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                className="chip hover:border-ink hover:text-ink text-xs"
                onClick={() => { setQuery(ex); }}
              >
                {ex}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted">Mode:</span>
            <button
              type="button"
              className={`chip ${mode === "db" ? "bg-ink text-paper border-ink" : ""}`}
              onClick={() => setMode("db")}
            >
              Database
            </button>
            <button
              type="button"
              className={`chip ${mode === "live" ? "bg-ink text-paper border-ink" : ""}`}
              onClick={() => setMode("live")}
            >
              Live discovery
            </button>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="grid gap-4 xl:grid-cols-2">
          <CardSkeleton count={4} />
        </div>
      )}

      {/* Error */}
      {error && <ErrorNotice message={error} onRetry={() => runSearch()} />}

      {/* Live task launched */}
      {result?.mode === "live" && result.task_id && (
        <LiveTaskStatus taskId={result.task_id} />
      )}

      {/* DB results */}
      {result?.mode === "db" && (
        <div className="space-y-4">
          {/* Spec preview + actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hair pb-3">
            <div className="space-y-1">
              {result.description && (
                <SpecPreview
                  description={result.description}
                  method={result.parse_method ?? "rules"}
                />
              )}
              <p className="text-sm text-muted">
                {result.count ?? 0} result{result.count !== 1 ? "s" : ""} found
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!saveSuccess ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={savingSearch}
                  onClick={saveSearch}
                >
                  {savingSearch ? <Spinner /> : "Save search"}
                </button>
              ) : (
                <span className="text-xs text-signal">{saveSuccess}</span>
              )}
              {saveSuccess && !monitorSuccess && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={creatingMonitor}
                  onClick={createMonitor}
                >
                  {creatingMonitor ? <Spinner /> : "Create monitor"}
                </button>
              )}
              {monitorSuccess && (
                <span className="text-xs text-signal">Monitor created — runs daily.</span>
              )}
            </div>
          </div>

          {/* Results */}
          {!result.results || result.results.length === 0 ? (
            <EmptyState
              title="No matches"
              body="Try broadening your search or switching to Live discovery mode."
              action={
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => { setMode("live"); setResult(null); runSearch(); }}
                >
                  Try live discovery
                </button>
              }
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {result.results.map((opp, i) => (
                <OpportunityCard
                  key={opp.id}
                  opportunity={opp}
                  match={undefined}
                  index={i}
                  saved={saved.has(opp.id)}
                  onToggleSave={toggle}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
