"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useUser } from "@/components/UserProvider";
import { api, ApiError } from "@/lib/api";
import { CardSkeleton, PageHeader } from "@/components/ui";
import { cn } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { Profile, Project } from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type WorkspaceKind = "personal" | "startup" | "project" | "research" | "organization" | "nonprofit";

const KIND_LABELS: Record<WorkspaceKind, string> = {
  personal: "Personal",
  startup: "Startup",
  project: "Project",
  research: "Research Team",
  organization: "Organization",
  nonprofit: "Nonprofit",
};

const KIND_ICONS: Record<WorkspaceKind, string> = {
  personal: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 14a7 7 0 0 0-7 7h14a7 7 0 0 0-7-7z",
  startup: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
  project: "M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4",
  research: "M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2",
  organization: "M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5m-4 0h4",
  nonprofit: "M4.318 6.318a4.5 4.5 0 0 0 0 6.364L12 20.364l7.682-7.682a4.5 4.5 0 0 0-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 0 0-6.364 0z",
};

// ---------------------------------------------------------------------------
// Profile completion indicator
// ---------------------------------------------------------------------------

function ProfileCompletion({ profile }: { profile: Profile | null }) {
  if (!profile) return null;

  const fields = [
    { key: "full_name", label: "Full name" },
    { key: "date_of_birth", label: "Date of birth" },
    { key: "nationality", label: "Nationality" },
    { key: "country", label: "Country" },
    { key: "academic_level", label: "Academic level" },
    { key: "institution", label: "Institution" },
    { key: "field_of_study", label: "Field of study" },
    { key: "cgpa", label: "CGPA" },
  ] as const;

  const done = fields.filter((f) => !!profile[f.key]).length;
  const pct = Math.round((done / fields.length) * 100);
  const missing = fields.filter((f) => !profile[f.key]).map((f) => f.label);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted">Profile completeness</span>
        <span className={cn("font-mono font-semibold", pct === 100 ? "text-signal" : pct > 60 ? "text-caution" : "text-alert")}>
          {pct}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-wash">
        <div
          className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-signal" : pct > 60 ? "bg-caution" : "bg-alert")}
          style={{ width: `${pct}%` }}
        />
      </div>
      {missing.length > 0 && (
        <p className="text-[11px] text-faint">Missing: {missing.slice(0, 4).join(", ")}{missing.length > 4 ? ` +${missing.length - 4} more` : ""}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Personal workspace card
// ---------------------------------------------------------------------------

function PersonalWorkspaceCard({ profile }: { profile: Profile | null }) {
  return (
    <div className="card p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-ink text-paper">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d={KIND_ICONS.personal} />
            </svg>
          </div>
          <div>
            <p className="font-medium">{profile?.full_name || "Personal Workspace"}</p>
            <p className="text-xs text-muted">Personal · {profile?.email || "—"}</p>
          </div>
        </div>
        <span className="chip chip-signal">Active</span>
      </div>

      <ProfileCompletion profile={profile} />

      <div className="grid grid-cols-3 gap-3 border-t border-hair pt-3">
        {[
          { label: "Nationality", value: profile?.nationality || "—" },
          { label: "Academic level", value: profile?.academic_level || "—" },
          { label: "Skills", value: profile?.skills?.length ? `${profile.skills.length} listed` : "—" },
        ].map(({ label, value }) => (
          <div key={label}>
            <p className="eyebrow">{label}</p>
            <p className="mt-0.5 text-sm font-medium">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <Link href="/profile" className="btn-secondary btn-sm flex-1 justify-center">Edit profile</Link>
        <Link href="/command-center" className="btn-ghost btn-sm">Dashboard</Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Project workspace card
// ---------------------------------------------------------------------------

function ProjectWorkspaceCard({ project }: { project: Project }) {
  return (
    <div className="card-interactive p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-wash">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d={KIND_ICONS.project} />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-medium truncate">{project.name}</p>
            <p className="text-xs text-muted">{project.stage || "Project"}</p>
          </div>
        </div>
      </div>

      {project.description && (
        <p className="text-xs text-muted line-clamp-2">{project.description}</p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(project.industry ?? []).slice(0, 3).map((i) => <span key={i} className="chip">{i}</span>)}
        {(project.technologies ?? []).slice(0, 2).map((t) => <span key={t} className="chip">{t}</span>)}
      </div>

      <div className="flex gap-2 border-t border-hair pt-2">
        <Link href={`/projects/${project.id}`} className="btn-secondary btn-sm">View project</Link>
        <Link href={`/discover?project=${project.id}`} className="btn-ghost btn-sm">Find opportunities</Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Create workspace panel
// ---------------------------------------------------------------------------

function CreateWorkspacePanel({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<WorkspaceKind>("startup");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const create = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await api("/workspaces", { method: "POST", body: JSON.stringify({ kind, name: name.trim() }) });
      setMessage({ ok: true, text: `Workspace “${name.trim()}” created.` });
      setName("");
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : "Could not create the workspace." });
    } finally {
      setSaving(false);
    }
  };

  const KINDS: WorkspaceKind[] = ["startup", "project", "research", "organization", "nonprofit"];

  return (
    <div className="card p-5 border-ink animate-fade-up">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-medium">New workspace</h2>
        <button onClick={onClose} className="text-faint hover:text-ink">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="label">Workspace type</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {KINDS.map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={cn(
                  "flex items-center gap-2 rounded-sm border p-3 text-sm transition-colors",
                  kind === k ? "border-ink bg-wash font-medium" : "border-hair hover:border-neutral-400"
                )}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d={KIND_ICONS[k]} />
                </svg>
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder={`My ${KIND_LABELS[kind]}`} />
        </div>

        <p className="rounded-sm bg-wash px-3 py-2 text-xs text-muted">
          A {KIND_LABELS[kind].toLowerCase()} workspace groups the searches, monitors and agent tasks you assign to it. Separate profiles and team members per workspace are not available yet.
        </p>

        <div className="flex justify-end gap-2 pt-2 border-t border-hair">
          <button onClick={onClose} className="btn-ghost btn-sm">Cancel</button>
          {message && <p role="status" className={cn("mr-auto self-center text-xs", message.ok ? "text-muted" : "text-alert")}>{message.text}</p>}
          <button onClick={create} disabled={!name.trim() || saving} className="btn-primary btn-sm">
            {saving ? "Creating…" : "Create workspace"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function WorkspacesPage() {
  const { profile } = useUser();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    getSupabase().from("projects").select("*").order("updated_at", { ascending: false })
      .then(({ data }) => setProjects((data as Project[]) ?? []));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspaces & Profiles"
        title="Workspaces"
        description="Each workspace has its own profile, goals, opportunities, applications, and agent memory. Switch workspaces to work in different contexts."
        actions={
          <button onClick={() => setCreating(true)} className="btn-secondary">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New workspace
          </button>
        }
      />

      {creating && <CreateWorkspacePanel onClose={() => setCreating(false)} />}

      {/* Personal workspace */}
      <section>
        <h2 className="eyebrow text-ink mb-3">Personal workspace</h2>
        <PersonalWorkspaceCard profile={profile} />
      </section>

      {/* Project workspaces */}
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="eyebrow text-ink">Project workspaces</h2>
          <Link href="/projects/new" className="text-xs text-muted hover:text-ink">Add project →</Link>
        </div>
        {!projects ? (
          <div className="grid gap-3 md:grid-cols-2"><CardSkeleton count={2} /></div>
        ) : projects.length === 0 ? (
          <div className="card p-6 text-center">
            <p className="display text-2xl">No projects yet</p>
            <p className="mt-1 text-sm text-muted">Add a project to find opportunities for it and track applications.</p>
            <Link href="/projects/new" className="btn-primary btn-sm mt-4 inline-flex">Add project</Link>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {projects.map((p) => <ProjectWorkspaceCard key={p.id} project={p} />)}
          </div>
        )}
      </section>

      {/* Future workspace types */}
      <section className="border-t border-hair pt-6">
        <h2 className="eyebrow mb-3">More workspace types</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(["startup", "research", "organization"] as WorkspaceKind[]).map((k) => (
            <button
              key={k}
              onClick={() => { setCreating(true); }}
              className="card p-4 text-left transition-colors hover:border-ink"
            >
              <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-sm bg-wash">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d={KIND_ICONS[k]} />
                </svg>
              </div>
              <p className="text-sm font-medium">{KIND_LABELS[k]}</p>
              <p className="mt-0.5 text-xs text-faint">Create a {KIND_LABELS[k].toLowerCase()} workspace</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
