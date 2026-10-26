"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { EmptyState, ErrorNotice, PageHeader, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/format";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TaskStatus = "queued" | "planning" | "running" | "waiting_approval" | "paused" | "completed" | "failed" | "cancelled";

interface AgentTask {
  id: string;
  title: string;
  instructions: string;
  status: TaskStatus;
  agents_involved: string[];
  progress_summary?: string;
  requires_approval?: boolean;
  approval_prompt?: string;
  queued_at?: string;
  started_at?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Status display helpers
// ---------------------------------------------------------------------------

const STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  planning: "Planning",
  running: "Running",
  waiting_approval: "Awaiting approval",
  paused: "Paused",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

const STATUS_DOTS: Record<string, string> = {
  queued: "status-dot status-dot-idle",
  planning: "status-dot status-dot-running",
  running: "status-dot status-dot-running",
  waiting_approval: "status-dot status-dot-waiting",
  paused: "status-dot status-dot-idle",
  completed: "status-dot status-dot-done",
  failed: "status-dot status-dot-failed",
  cancelled: "status-dot status-dot-idle",
};

const STATUS_CHIP: Record<string, string> = {
  running: "border-signal/30 bg-signal/5 text-signal",
  planning: "border-signal/30 bg-signal/5 text-signal",
  queued: "border-hair bg-wash text-muted",
  waiting_approval: "border-caution/30 bg-caution-wash text-caution",
  paused: "border-hair text-faint",
  completed: "border-hair bg-wash text-muted",
  failed: "border-alert/30 bg-alert-wash text-alert",
  cancelled: "border-hair text-faint",
};

// ---------------------------------------------------------------------------
// Task card
// ---------------------------------------------------------------------------

function TaskCard({ task, onApprove, onCancel }: {
  task: AgentTask;
  onApprove: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const status = task.status;
  return (
    <div className="task-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium truncate">{task.title}</p>
          {task.progress_summary && (
            <p className="mt-0.5 text-xs text-muted">{task.progress_summary}</p>
          )}
        </div>
        <div className={cn(
          "shrink-0 flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
          STATUS_CHIP[status] ?? "border-hair text-faint",
        )}>
          <span className={STATUS_DOTS[status]} />
          {STATUS_LABELS[status] ?? status}
        </div>
      </div>

      {task.status === "waiting_approval" && task.approval_prompt && (
        <div className="rounded-sm border border-caution/30 bg-caution-wash px-3 py-2 text-xs text-caution">
          <p className="font-medium mb-1">Needs your approval:</p>
          <p>{task.approval_prompt}</p>
          <div className="flex gap-2 mt-2">
            <button
              className="btn-sm btn-primary text-[11px]"
              onClick={() => onApprove(task.id)}
            >
              Approve
            </button>
            <button
              className="btn-sm btn-ghost text-[11px]"
              onClick={() => onCancel(task.id)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-hair pt-2">
        <div className="flex flex-wrap gap-1">
          {(task.agents_involved ?? []).slice(0, 3).map((a) => (
            <span key={a} className="chip text-[10px]">{a}</span>
          ))}
          {(task.agents_involved ?? []).length > 3 && (
            <span className="chip text-[10px]">+{task.agents_involved.length - 3}</span>
          )}
        </div>
        <span className="shrink-0 font-mono text-[10px] text-faint">
          {new Date(task.created_at).toLocaleDateString()}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Create task form
// ---------------------------------------------------------------------------

function CreateTaskPanel({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (value.length < 10) return;
    setSubmitting(true);
    setError(null);
    try {
      await api("/agents/tasks", {
        method: "POST",
        body: JSON.stringify({ instructions: value }),
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create task.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-5 animate-fade-up border-ink">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-medium">New agent task</h2>
        <button type="button" onClick={onClose} className="text-faint hover:text-ink">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="label">Describe what you want the agents to do</label>
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="field-area min-h-[100px]"
            placeholder="Find fully funded conferences for Nigerian undergraduate students in AI, with no application fee, closing after November 2026…"
          />
          <p className="mt-1 text-[11px] text-faint">
            Plain language. The Chief Orchestrator will plan the workflow.
          </p>
        </div>

        {error && <p className="text-xs text-alert">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-hair">
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">Cancel</button>
          <button type="submit" disabled={value.length < 10 || submitting} className="btn-primary btn-sm">
            {submitting ? <Spinner /> : "Start task"}
          </button>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Filter tabs
// ---------------------------------------------------------------------------

type FilterTab = "all" | "active" | "waiting" | "done";

function FilterTabs({ active, onChange }: { active: FilterTab; onChange: (t: FilterTab) => void }) {
  const tabs: { id: FilterTab; label: string }[] = [
    { id: "all", label: "All tasks" },
    { id: "active", label: "Active" },
    { id: "waiting", label: "Awaiting approval" },
    { id: "done", label: "Completed" },
  ];
  return (
    <div className="flex gap-1 border-b border-hair pb-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cn("px-3 py-1.5 text-xs font-medium transition-colors rounded-sm",
            active === t.id ? "bg-ink text-paper" : "text-muted hover:text-ink hover:bg-wash")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Agent roster sidebar
// ---------------------------------------------------------------------------

const AGENTS = [
  { name: "Chief Orchestrator", icon: "M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 1-2-2V9m0 0h18" },
  { name: "Search Planner", icon: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" },
  { name: "Discovery Agent", icon: "M21 21l-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z" },
  { name: "Crawling Agent", icon: "M13.828 10.172a4 4 0 0 0-5.656 0l-4 4a4 4 0 1 0 5.656 5.656l1.102-1.101" },
  { name: "Extraction Agent", icon: "M4 6h16M4 12h16M4 18h7" },
  { name: "Eligibility Agent", icon: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { name: "Application Writer", icon: "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" },
  { name: "Monitoring Agent", icon: "M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11" },
];

function AgentRoster() {
  return (
    <aside className="card p-4">
      <h2 className="eyebrow text-ink mb-3">Agent roster</h2>
      <ul className="space-y-2">
        {AGENTS.map((a) => (
          <li key={a.name} className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-wash">
              <svg viewBox="0 0 24 24" className="h-3 w-3 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d={a.icon} />
              </svg>
            </div>
            <p className="min-w-0 flex-1 text-xs font-medium truncate">{a.name}</p>
            <span className="status-dot status-dot-idle" />
          </li>
        ))}
      </ul>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function AgentWorkspacePage() {
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ tasks: AgentTask[] }>("/agents/tasks?limit=50");
      setTasks(res.tasks);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const approveTask = async (id: string) => {
    try {
      await api(`/agents/tasks/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ approved: true }),
      });
      void loadTasks();
    } catch {
      // handled silently — task will retain waiting_approval state
    }
  };

  const cancelTask = async (id: string) => {
    try {
      await api(`/agents/tasks/${id}/cancel`, { method: "POST", body: "{}" });
      void loadTasks();
    } catch { /* noop */ }
  };

  const filtered = filter === "all" ? tasks
    : filter === "active" ? tasks.filter((t) => ["queued", "planning", "running"].includes(t.status))
    : filter === "waiting" ? tasks.filter((t) => t.status === "waiting_approval")
    : tasks.filter((t) => ["completed", "failed", "cancelled"].includes(t.status));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent Workspace"
        title="AI Agents"
        description="Delegate research, discovery, and application tasks to AI agents. Each task is observable and requires your approval before sensitive actions."
        actions={
          <button onClick={() => setCreating(true)} className="btn-primary">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
            New task
          </button>
        }
      />

      {creating && <CreateTaskPanel onClose={() => setCreating(false)} onCreated={loadTasks} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <div className="space-y-4">
          <FilterTabs active={filter} onChange={setFilter} />

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading tasks…</div>
          ) : error ? (
            <ErrorNotice message={error} onRetry={loadTasks} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={filter === "all" ? "No tasks yet" : `No ${filter} tasks`}
              body="Create a task using natural language. The Chief Orchestrator will plan the workflow."
              action={
                <button onClick={() => setCreating(true)} className="btn-primary btn-sm">
                  Create your first task
                </button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filtered.map((t) => (
                <TaskCard key={t.id} task={t} onApprove={approveTask} onCancel={cancelTask} />
              ))}
            </div>
          )}
        </div>

        <AgentRoster />
      </div>
    </div>
  );
}
