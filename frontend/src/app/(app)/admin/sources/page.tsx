"use client";

import { useEffect, useState } from "react";

import { ConfigNotice, Field, PageHeader, Spinner, Toast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

interface Source {
  id: string; name: string; base_url: string; source_type: string; crawler_type: string; requires_js: boolean;
  priority: string; enabled: boolean; trusted: boolean; crawl_frequency_hours: number | null; max_pages: number;
  link_patterns: string[]; last_crawled: string | null; next_crawl: string | null; robots_status: string;
  status: string; last_error: string | null; consecutive_failures: number;
}
type Draft = Omit<Source, "id" | "last_crawled" | "next_crawl" | "robots_status" | "status" | "last_error" | "consecutive_failures">;

const EMPTY: Draft = {
  name: "", base_url: "", source_type: "other", crawler_type: "auto", requires_js: false, priority: "normal",
  enabled: true, trusted: false, crawl_frequency_hours: null, max_pages: 25, link_patterns: [],
};
const SOURCE_TYPES = ["university", "government", "foundation", "ngo", "startup_organization", "technology_company",
  "hackathon_platform", "research_institution", "innovation_hub", "accelerator", "incubator", "conference_organizer",
  "scholarship_organization", "fellowship_organization", "student_organization", "international_development", "other"];
const CRAWLERS = ["auto", "scrapy", "crawlee", "playwright", "firecrawl", "beautifulsoup"];

export default function SourcesPage() {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = () => getSupabase().from("sources").select("*").order("priority").order("name")
    .then(({ data }) => setSources((data as Source[]) ?? []));
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy("save");
    setError(null);
    try {
      await api(editing.id ? `/admin/sources/${editing.id}` : "/admin/sources", {
        method: editing.id ? "PUT" : "POST", body: JSON.stringify(editing.draft),
      });
      setEditing(null);
      load();
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (s: Source, field: "enabled" | "trusted") => {
    await getSupabase().from("sources").update({ [field]: !s[field] }).eq("id", s.id);
    load();
  };

  const crawl = async (s: Source) => {
    setBusy(s.id);
    try {
      await api(`/admin/sources/${s.id}/crawl`, { method: "POST" });
      setToast(`Crawl started for ${s.name}`);
      setTimeout(load, 3000);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (s: Source) => {
    if (!confirm(`Delete source “${s.name}”? Discovered opportunities are kept.`)) return;
    await getSupabase().from("sources").delete().eq("id", s.id);
    load();
  };

  const d = editing?.draft;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => editing && setEditing({ ...editing, draft: { ...editing.draft, [k]: v } });

  return (
    <>
      <PageHeader eyebrow="Admin" title="Sources"
        description="The crawler registry. Respect each site's terms and robots.txt; never add sources that require logins, paywalls or CAPTCHA bypass."
        actions={<button className="btn-primary" onClick={() => setEditing({ id: null, draft: EMPTY })}>Add source</button>} />

      {error && (error.notConfigured || error.unreachable ? <ConfigNotice service="Backend API" /> : <p className="mb-4 text-sm text-alert">{error.message}</p>)}

      {editing && d && (
        <form onSubmit={save} className="mb-10 grid gap-4 border border-ink p-5 sm:grid-cols-3 animate-fade-up">
          <Field label="Name"><input className="field" required value={d.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Base URL" className="sm:col-span-2"><input className="field" type="url" required value={d.base_url} onChange={(e) => set("base_url", e.target.value)} /></Field>
          <Field label="Source type">
            <select className="field" value={d.source_type} onChange={(e) => set("source_type", e.target.value)}>{SOURCE_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="Crawler" hint="auto picks based on JS needs and site size">
            <select className="field" value={d.crawler_type} onChange={(e) => set("crawler_type", e.target.value)}>{CRAWLERS.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Priority">
            <select className="field" value={d.priority} onChange={(e) => set("priority", e.target.value)}>{["high", "normal", "low"].map((p) => <option key={p}>{p}</option>)}</select>
          </Field>
          <Field label="Max pages per crawl"><input className="field" type="number" min={1} max={200} value={d.max_pages} onChange={(e) => set("max_pages", Number(e.target.value))} /></Field>
          <Field label="Frequency (hours)" hint="Blank = priority default"><input className="field" type="number" min={1} value={d.crawl_frequency_hours ?? ""} onChange={(e) => set("crawl_frequency_hours", e.target.value ? Number(e.target.value) : null)} /></Field>
          <Field label="Link patterns (regex, one per line)">
            <textarea className="field-area font-mono text-xs" rows={2} value={d.link_patterns.join("\n")} onChange={(e) => set("link_patterns", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))} />
          </Field>
          <div className="flex flex-wrap gap-4 text-sm sm:col-span-3">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={d.requires_js} onChange={(e) => set("requires_js", e.target.checked)} /> Requires JavaScript</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={d.enabled} onChange={(e) => set("enabled", e.target.checked)} /> Enabled</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-black" checked={d.trusted} onChange={(e) => set("trusted", e.target.checked)} /> Trusted (lower auto-publish threshold)</label>
          </div>
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn-primary" disabled={busy === "save"}>{busy === "save" ? <Spinner /> : "Save source"}</button>
            <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}

      {!sources ? <Spinner /> : (
        <div className="overflow-x-auto border-t border-ink">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="text-left">
              {["Source", "Type", "Crawler", "Priority", "Last crawl", "Status", "Robots", ""].map((h) => <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id} className={cn("border-b border-hair align-top", !s.enabled && "opacity-50")}>
                  <td className="py-3 pr-4">
                    <p className="font-medium">{s.name}{s.trusted && <span className="chip ml-2">trusted</span>}</p>
                    <a href={s.base_url} target="_blank" rel="noopener noreferrer" className="block max-w-xs truncate text-xs text-muted hover:underline">{s.base_url}</a>
                  </td>
                  <td className="py-3 pr-4 text-xs">{s.source_type}</td>
                  <td className="py-3 pr-4 font-mono text-xs">{s.crawler_type}{s.requires_js ? " · js" : ""}</td>
                  <td className="py-3 pr-4 text-xs">{s.priority}</td>
                  <td className="py-3 pr-4 text-xs">{s.last_crawled ? timeAgo(s.last_crawled) : "never"}</td>
                  <td className="py-3 pr-4 text-xs">
                    <span className={cn(s.status === "error" && "text-alert", s.status === "ok" && "text-signal")}>{s.status}</span>
                    {s.last_error && <p className="mt-1 max-w-xs truncate text-faint" title={s.last_error}>{s.last_error}</p>}
                  </td>
                  <td className="py-3 pr-4 text-xs">{s.robots_status}</td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <button className="btn-secondary btn-sm" disabled={busy === s.id || !s.enabled} onClick={() => crawl(s)}>{busy === s.id ? <Spinner /> : "Crawl now"}</button>
                      <button className="btn-ghost btn-sm" onClick={() => setEditing({ id: s.id, draft: { ...EMPTY, ...s } })}>Edit</button>
                      <button className="btn-ghost btn-sm" onClick={() => toggle(s, "enabled")}>{s.enabled ? "Disable" : "Enable"}</button>
                      <button className="btn-ghost btn-sm text-alert" onClick={() => remove(s)}>×</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
