"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useUser } from "@/components/UserProvider";
import { Field, Spinner, TagInput } from "@/components/ui";
import { PROJECT_STAGES } from "@/lib/constants";
import { getSupabase } from "@/lib/supabase/client";
import type { Project } from "@/lib/types";

type Draft = Omit<Project, "id" | "user_id" | "created_at" | "updated_at">;

const EMPTY: Draft = {
  name: "", description: "", problem: "", solution: "", target_users: "", industry: [], stage: "", technologies: [],
  stack: "", team_size: null, location: "", country: "", users: null, revenue: "", funding: "",
  project_url: "", github_url: "", demo_url: "",
};

const URL_RE = /^https?:\/\/[^\s]+$/i;

export function ProjectForm({ project }: { project?: Project }) {
  const router = useRouter();
  const { userId } = useUser();
  const [d, setD] = useState<Draft>(project ? { ...EMPTY, ...project } : EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const k of ["project_url", "github_url", "demo_url"] as const) {
      if (d[k] && !URL_RE.test(d[k]!)) return setError(`${k.replace("_", " ")} must start with http:// or https://`);
    }
    setBusy(true);
    setError(null);
    const payload = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === "" ? null : v]));
    const sb = getSupabase();
    const res = project
      ? await sb.from("projects").update(payload).eq("id", project.id).select().single()
      : await sb.from("projects").insert({ ...payload, user_id: userId }).select().single();
    setBusy(false);
    if (res.error) return setError(res.error.message);
    router.push(`/projects/${res.data.id}`);
    router.refresh();
  };

  const remove = async () => {
    if (!project || !confirm(`Delete “${project.name}”? This cannot be undone.`)) return;
    await getSupabase().from("projects").delete().eq("id", project.id);
    router.push("/projects");
    router.refresh();
  };

  const text = (k: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label}><input className="field" value={(d[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as never)} {...props} /></Field>
  );
  const area = (k: keyof Draft, label: string, placeholder?: string) => (
    <Field label={label} className="sm:col-span-2">
      <textarea className="field-area" rows={3} placeholder={placeholder} value={(d[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as never)} />
    </Field>
  );

  return (
    <form onSubmit={save} className="space-y-10">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="eyebrow mb-4 text-ink">The project</legend>
        {text("name", "Name", { required: true, placeholder: "e.g. Cybernovr SOC" })}
        <Field label="Stage">
          <select className="field" value={d.stage ?? ""} onChange={(e) => set("stage", e.target.value)}>
            <option value="">Select…</option>
            {PROJECT_STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        {area("description", "Description", "One or two sentences")}
        {area("problem", "Problem", "What problem does it solve, and for whom?")}
        {area("solution", "Solution", "How does it solve it?")}
        {text("target_users", "Target users")}
        <Field label="Industry"><TagInput value={d.industry} onChange={(v) => set("industry", v)} placeholder="Fintech, Cybersecurity" /></Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="eyebrow mb-4 text-ink">Build & team</legend>
        <Field label="Technologies"><TagInput value={d.technologies} onChange={(v) => set("technologies", v)} placeholder="Python, ML, React" /></Field>
        {text("stack", "Stack (free text)")}
        <Field label="Team size"><input className="field" type="number" min={1} value={d.team_size ?? ""} onChange={(e) => set("team_size", e.target.value ? Number(e.target.value) : null)} /></Field>
        {text("country", "Country")}
        {text("location", "City / location")}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="eyebrow mb-4 text-ink">Traction</legend>
        <Field label="Users"><input className="field" type="number" min={0} value={d.users ?? ""} onChange={(e) => set("users", e.target.value ? Number(e.target.value) : null)} /></Field>
        {text("revenue", "Revenue", { placeholder: "e.g. Pre-revenue" })}
        {text("funding", "Funding raised / needed")}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="eyebrow mb-4 text-ink">Links</legend>
        {text("project_url", "Website", { type: "url" })}
        {text("github_url", "GitHub", { type: "url" })}
        {text("demo_url", "Demo", { type: "url" })}
      </fieldset>

      {error && <p className="text-sm text-alert" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2 border-t border-ink pt-6">
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : project ? "Save changes" : "Create project"}</button>
        <button type="button" className="btn-ghost" onClick={() => router.back()}>Cancel</button>
        {project && <button type="button" className="btn-ghost ml-auto text-alert" onClick={remove}>Delete project</button>}
      </div>
    </form>
  );
}
