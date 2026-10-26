"use client";

import { useEffect, useState } from "react";

import { ConfigNotice, PageHeader, Section, Spinner, Toast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";

interface Health {
  status: string;
  services: {
    database: { configured: boolean; healthy: boolean };
    ai: { configured: boolean; provider: string };
    scheduler: { enabled: boolean; running: boolean };
    crawlers: Record<string, boolean>;
    notifications: Record<string, boolean>;
  };
}
interface Job { job_name: string; interval_minutes: number; last_run_at: string | null; last_status: string | null; last_duration_ms: number | null; last_error: string | null; next_run_at: string | null }
interface SystemInfo {
  crawlers: Record<string, { available: boolean; reason: string | null }>;
  scheduler: { job: string; next_run: string | null }[];
  jobs: Job[];
  recent_errors: { id: number; component: string; level: string; message: string; created_at: string }[];
  recent_ai_calls: { task: string; success: boolean; input_tokens: number | null; output_tokens: number | null; latency_ms: number; created_at: string }[];
}

const JOB_NAMES = ["crawl_high_priority", "crawl_normal", "crawl_low", "search_discovery", "process_pending_pages", "verify_opportunities",
  "check_deadlines", "detect_changed_pages", "refresh_previous_winners", "cleanup_expired_opportunities", "dispatch_notifications"];

function Dot({ ok, label, detail }: { ok: boolean; label: string; detail?: string | null }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", ok ? "bg-signal" : "bg-alert")} />
      <span>{label}{detail && <span className="block text-xs text-muted">{detail}</span>}</span>
    </div>
  );
}

export default function SystemPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = () => {
    api<Health>("/health").then(setHealth).catch((e) => setError(e));
    api<SystemInfo>("/admin/system").then(setInfo).catch((e) => setError(e));
  };
  useEffect(load, []);

  const run = async (name: string) => {
    try { await api(`/admin/jobs/${name}/run`, { method: "POST" }); setToast(`${name} started`); setTimeout(load, 4000); }
    catch (e) { setToast((e as ApiError).message); }
  };

  const jobs = new Map((info?.jobs ?? []).map((j) => [j.job_name, j]));
  const aiCalls = info?.recent_ai_calls ?? [];
  const aiSuccess = aiCalls.length ? Math.round((aiCalls.filter((c) => c.success).length / aiCalls.length) * 100) : null;

  return (
    <>
      <PageHeader eyebrow="Admin" title="System health" actions={<button className="btn-secondary" onClick={load}>Refresh</button>} />
      {error && (error.unreachable || error.notConfigured) && <div className="mb-8"><ConfigNotice service="Backend API" detail="The FastAPI backend is not reachable. Check NEXT_PUBLIC_API_URL and that the backend is running." /></div>}
      {!health && !error ? <Spinner /> : health && (
        <div className="space-y-12">
          <div className="grid gap-6 border-y border-ink py-6 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-2"><p className="eyebrow text-ink">API</p><Dot ok label="Backend reachable" /></div>
            <div className="space-y-2"><p className="eyebrow text-ink">Database</p><Dot ok={health.services.database.healthy} label={health.services.database.configured ? "Supabase" : "Not configured"} /></div>
            <div className="space-y-2"><p className="eyebrow text-ink">AI</p><Dot ok={health.services.ai.configured} label={health.services.ai.configured ? "Gemini configured" : "GEMINI_API_KEY missing"} detail={aiSuccess !== null ? `${aiSuccess}% success (last ${aiCalls.length} calls)` : null} /></div>
            <div className="space-y-2"><p className="eyebrow text-ink">Scheduler</p><Dot ok={health.services.scheduler.running} label={health.services.scheduler.running ? "Running" : health.services.scheduler.enabled ? "Enabled, not running" : "Disabled"} /></div>
            <div className="space-y-2"><p className="eyebrow text-ink">Notifications</p>
              {Object.entries(health.services.notifications).map(([k, v]) => <Dot key={k} ok={v} label={`${k}${v ? "" : " — not configured"}`} />)}
            </div>
          </div>

          <Section title="Crawlers">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Object.entries(info?.crawlers ?? {}).map(([k, v]) => <Dot key={k} ok={v.available} label={k} detail={v.reason} />)}
            </div>
          </Section>

          <Section title="Scheduled jobs">
            <div className="overflow-x-auto border-t border-ink">
              <table className="w-full min-w-[760px] text-sm">
                <thead><tr className="text-left">{["Job", "Every", "Last run", "Status", "Duration", "Next run", ""].map((h) => <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {JOB_NAMES.map((name) => {
                    const j = jobs.get(name);
                    const next = info?.scheduler.find((s) => s.job === name)?.next_run ?? j?.next_run_at;
                    return (
                      <tr key={name} className="border-b border-hair align-top">
                        <td className="py-2.5 pr-4 font-mono text-xs">{name}</td>
                        <td className="py-2.5 pr-4 text-xs">{j ? `${j.interval_minutes >= 60 ? `${j.interval_minutes / 60}h` : `${j.interval_minutes}m`}` : "—"}</td>
                        <td className="py-2.5 pr-4 text-xs">{j?.last_run_at ? timeAgo(j.last_run_at) : "never"}</td>
                        <td className={cn("py-2.5 pr-4 text-xs", j?.last_status === "failed" && "text-alert", j?.last_status === "success" && "text-signal")}>
                          {j?.last_status ?? "—"}{j?.last_error && <p className="max-w-xs truncate text-faint" title={j.last_error}>{j.last_error}</p>}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-xs">{j?.last_duration_ms != null ? `${(j.last_duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                        <td className="py-2.5 pr-4 text-xs">{next ? new Date(next).toLocaleString("en-GB") : "—"}</td>
                        <td className="py-2.5 text-right"><button className="btn-ghost btn-sm" onClick={() => run(name)}>Run now</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Recent AI calls">
            <ul className="divide-y divide-hair border-y border-ink text-xs">
              {aiCalls.slice(0, 20).map((c, i) => (
                <li key={i} className="grid grid-cols-[1fr_60px_120px_70px_70px] gap-3 py-2">
                  <span className="font-mono">{c.task}</span>
                  <span className={c.success ? "text-signal" : "text-alert"}>{c.success ? "ok" : "failed"}</span>
                  <span className="font-mono text-muted">{c.input_tokens ?? "—"} → {c.output_tokens ?? "—"} tok</span>
                  <span className="font-mono text-muted">{(c.latency_ms / 1000).toFixed(1)}s</span>
                  <span className="text-faint">{timeAgo(c.created_at)}</span>
                </li>
              ))}
              {aiCalls.length === 0 && <li className="py-4 text-center text-muted">No AI calls yet.</li>}
            </ul>
          </Section>

          <Section title="Recent errors">
            <ul className="divide-y divide-hair border-y border-ink text-xs">
              {(info?.recent_errors ?? []).map((e) => (
                <li key={e.id} className="grid gap-1 py-2 sm:grid-cols-[110px_1fr_70px] sm:gap-3">
                  <span className={e.level === "error" ? "text-alert" : "text-muted"}>{e.component}</span>
                  <span className="break-words">{e.message}</span>
                  <span className="text-faint">{timeAgo(e.created_at)}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
