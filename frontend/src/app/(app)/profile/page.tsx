"use client";

import { useEffect, useState } from "react";

import { useUser } from "@/components/UserProvider";
import { Field, PageHeader, Spinner, TagInput, Toast } from "@/components/ui";
import { ACADEMIC_LEVELS } from "@/lib/constants";
import { getSupabase } from "@/lib/supabase/client";
import type { ExperienceItem, Profile } from "@/lib/types";

type ListKey = "certifications" | "work_experience" | "volunteer_experience" | "awards" | "leadership_experience";
const LISTS: { key: ListKey; label: string }[] = [
  { key: "work_experience", label: "Work experience" },
  { key: "volunteer_experience", label: "Volunteer experience" },
  { key: "leadership_experience", label: "Leadership experience" },
  { key: "awards", label: "Awards" },
  { key: "certifications", label: "Certifications" },
];

interface NotificationPrefs {
  email_enabled: boolean; telegram_enabled: boolean; whatsapp_enabled: boolean;
  telegram_chat_id: string | null; whatsapp_number: string | null; events: string[]; min_match_score: number;
}
const EVENTS = [
  ["new_match", "New matching opportunity"], ["deadline_approaching", "Deadline approaching"],
  ["deadline_changed", "Deadline changed"], ["opportunity_reopened", "Opportunity reopened"],
  ["application_reminder", "Application reminder"], ["saved_update", "Saved opportunity update"],
] as const;

const URL_RE = /^https?:\/\/\S+$/i;

function ExperienceList({ items, onChange }: { items: ExperienceItem[]; onChange: (v: ExperienceItem[]) => void }) {
  const update = (i: number, patch: Partial<ExperienceItem>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="grid gap-2 border border-hair p-3 sm:grid-cols-[1fr_1fr_140px_auto] animate-fade-in">
          <input className="field" placeholder="Title / role" value={it.title} onChange={(e) => update(i, { title: e.target.value })} />
          <input className="field" placeholder="Organization" value={it.organization ?? ""} onChange={(e) => update(i, { organization: e.target.value })} />
          <input className="field" placeholder="Year / period" value={it.period ?? ""} onChange={(e) => update(i, { period: e.target.value })} />
          <button type="button" className="btn-ghost" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove">×</button>
          <input className="field sm:col-span-4" placeholder="Short description (optional)" value={it.description ?? ""} onChange={(e) => update(i, { description: e.target.value })} />
        </div>
      ))}
      <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...items, { title: "" }])}>Add</button>
    </div>
  );
}

export default function ProfilePage() {
  const { profile, setProfile, userId, email } = useUser();
  const [p, setP] = useState<Profile | null>(profile);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    getSupabase().from("notification_preferences").select("*").eq("user_id", userId).maybeSingle()
      .then(({ data }) => setPrefs(data as NotificationPrefs | null));
  }, [userId]);

  if (!p) return <Spinner />;
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP({ ...p, [k]: v });
  const text = (k: keyof Profile, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label}><input className="field" value={(p[k] as string | null) ?? ""} onChange={(e) => set(k, (e.target.value || null) as never)} {...props} /></Field>
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const k of ["github_url", "linkedin_url", "portfolio_url", "twitter_url"] as const) {
      if (p[k] && !URL_RE.test(p[k]!)) return setError(`${k.replace("_url", "")} link must start with https://`);
    }
    if (p.cgpa !== null && p.cgpa_scale && p.cgpa > p.cgpa_scale) return setError("CGPA cannot exceed its scale.");
    setBusy(true);
    setError(null);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, role, email: _email, ...editable } = p;
    const clean = (list: ExperienceItem[]) => list.filter((i) => i.title.trim());
    const payload = { ...editable, ...Object.fromEntries(LISTS.map(({ key }) => [key, clean(p[key])])) };
    const { data, error } = await getSupabase().from("profiles").update(payload).eq("id", userId).select().single();
    if (!error && prefs) await getSupabase().from("notification_preferences").update(prefs).eq("user_id", userId);
    setBusy(false);
    if (error) return setError(error.message);
    setProfile(data as Profile);
    setP(data as Profile);
    setToast("Profile saved");
  };

  return (
    <form onSubmit={save}>
      <PageHeader eyebrow="Profile" title={p.full_name || "Your profile"}
        description="Used by the matching engine to check eligibility and relevance. Only you (and admins) can see it."
        actions={<button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : "Save profile"}</button>} />

      <div className="space-y-12">
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="eyebrow mb-4 text-ink">Personal</legend>
          {text("full_name", "Full name")}
          <Field label="Date of birth" hint="Used only for age-limit checks.">
            <input className="field" type="date" value={p.date_of_birth ?? ""} onChange={(e) => set("date_of_birth", e.target.value || null)} />
          </Field>
          {text("nationality", "Nationality", { placeholder: "e.g. Nigeria" })}
          {text("country", "Country of residence")}
          {text("region", "State / region")}
          {text("city", "City")}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="eyebrow mb-4 text-ink">Education</legend>
          {text("institution", "Institution")}
          {text("field_of_study", "Course / field")}
          <Field label="Academic level">
            <select className="field" value={p.academic_level ?? ""} onChange={(e) => set("academic_level", e.target.value || null)}>
              <option value="">Select…</option>
              {ACADEMIC_LEVELS.map((l) => <option key={l}>{l}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="CGPA"><input className="field" type="number" step="0.01" min={0} value={p.cgpa ?? ""} onChange={(e) => set("cgpa", e.target.value ? Number(e.target.value) : null)} /></Field>
            <Field label="Scale">
              <select className="field" value={p.cgpa_scale ?? 5} onChange={(e) => set("cgpa_scale", Number(e.target.value))}>
                {[4, 5, 7, 10, 100].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Graduation year"><input className="field" type="number" min={1950} max={2100} value={p.graduation_year ?? ""} onChange={(e) => set("graduation_year", e.target.value ? Number(e.target.value) : null)} /></Field>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="eyebrow mb-4 text-ink">Skills</legend>
          <Field label="Skills"><TagInput value={p.skills} onChange={(v) => set("skills", v)} placeholder="Machine learning, Product design…" /></Field>
          <Field label="Programming languages"><TagInput value={p.programming_languages} onChange={(v) => set("programming_languages", v)} placeholder="Python, TypeScript…" /></Field>
        </fieldset>

        {LISTS.map(({ key, label }) => (
          <fieldset key={key}>
            <legend className="eyebrow mb-4 text-ink">{label}</legend>
            <ExperienceList items={p[key] ?? []} onChange={(v) => set(key, v)} />
          </fieldset>
        ))}

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="eyebrow mb-4 text-ink">Online presence</legend>
          {text("github_url", "GitHub", { type: "url", placeholder: "https://github.com/…" })}
          {text("linkedin_url", "LinkedIn", { type: "url" })}
          {text("portfolio_url", "Portfolio", { type: "url" })}
          {text("twitter_url", "X / Twitter", { type: "url" })}
        </fieldset>

        <fieldset>
          <legend className="eyebrow mb-4 text-ink">Interests</legend>
          <Field label="What are you interested in?" hint="Write naturally — e.g. “AI for security, African fintech, fully funded master's programmes in Europe”.">
            <textarea className="field-area" rows={4} value={p.interests ?? ""} onChange={(e) => set("interests", e.target.value || null)} />
          </Field>
        </fieldset>

        {prefs && (
          <fieldset id="notifications" className="grid scroll-mt-20 gap-6 sm:grid-cols-2">
            <legend className="eyebrow mb-4 text-ink">Notifications</legend>
            <div className="space-y-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={prefs.email_enabled} onChange={(e) => setPrefs({ ...prefs, email_enabled: e.target.checked })} /> Email ({email})</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={prefs.telegram_enabled} onChange={(e) => setPrefs({ ...prefs, telegram_enabled: e.target.checked })} /> Telegram</label>
              {prefs.telegram_enabled && <input className="field" placeholder="Telegram chat ID" value={prefs.telegram_chat_id ?? ""} onChange={(e) => setPrefs({ ...prefs, telegram_chat_id: e.target.value || null })} />}
              {prefs.telegram_enabled && <p className="text-xs text-muted">Telegram delivery is paused until secure account linking is available. Your other channels are unaffected.</p>}
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={prefs.whatsapp_enabled} onChange={(e) => setPrefs({ ...prefs, whatsapp_enabled: e.target.checked })} /> WhatsApp</label>
              {prefs.whatsapp_enabled && <input className="field" placeholder="WhatsApp number, e.g. 2348012345678" value={prefs.whatsapp_number ?? ""} onChange={(e) => setPrefs({ ...prefs, whatsapp_number: e.target.value || null })} />}
              <p className="text-xs text-faint">Channels deliver only once the server has that provider configured.</p>
            </div>
            <div className="space-y-2 text-sm">
              {EVENTS.map(([id, label]) => (
                <label key={id} className="flex items-center gap-2">
                  <input type="checkbox" className="accent-black" checked={prefs.events.includes(id)}
                    onChange={(e) => setPrefs({ ...prefs, events: e.target.checked ? [...prefs.events, id] : prefs.events.filter((x) => x !== id) })} />
                  {label}
                </label>
              ))}
              <Field label={`Minimum match score for alerts: ${prefs.min_match_score}%`}>
                <input type="range" min={40} max={95} step={5} className="w-full accent-black" value={prefs.min_match_score}
                  onChange={(e) => setPrefs({ ...prefs, min_match_score: Number(e.target.value) })} />
              </Field>
            </div>
          </fieldset>
        )}

        {error && <p className="text-sm text-alert" role="alert">{error}</p>}
        <div className="border-t border-ink pt-6">
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : "Save profile"}</button>
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </form>
  );
}
