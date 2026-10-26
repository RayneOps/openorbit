"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

import { EmptyState, Field, PageHeader, Spinner, TagInput, Toast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { OPPORTUNITY_TYPES, SCOPES, FORMATS } from "@/lib/constants";
import { cn, formatDate, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { Opportunity } from "@/lib/types";

interface Submission { id: string; url: string; title: string | null; reason: string | null; status: string; error: string | null; review_notes: string | null; opportunity_id: string | null; created_at: string }
interface Report { id: string; message: string; created_at: string; opportunity: { id: string; slug: string; title: string } | null }

const EDITABLE: (keyof Opportunity)[] = [
  "title", "short_description", "description", "type", "scope", "country", "continent", "location", "format", "organizer",
  "official_url", "application_url", "deadline", "application_fee", "currency", "prize", "funding", "eligibility", "requirements",
  "technologies", "industry", "application_process",
];

function Editor({ id, onDone }: { id: string; onDone: () => void }) {
  const [o, setO] = useState<Opportunity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getSupabase().from("opportunities").select("*").eq("id", id).single().then(({ data }) => setO(data as Opportunity)); }, [id]);
  if (!o) return <Spinner />;
  const set = <K extends keyof Opportunity>(k: K, v: Opportunity[K]) => setO({ ...o, [k]: v });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const patch = Object.fromEntries(EDITABLE.map((k) => [k, o[k] === "" ? null : o[k]]));
    const { error } = await getSupabase().from("opportunities").update({ ...patch, last_updated_at: new Date().toISOString() }).eq("id", id);
    setBusy(false);
    if (error) setError(error.message); else onDone();
  };
  const str = (k: keyof Opportunity, label: string, cls = "") => (
    <Field label={label} className={cls}><input className="field" value={(o[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as never)} /></Field>
  );
  return (
    <form onSubmit={save} className="grid gap-4 border border-ink p-5 sm:grid-cols-3 animate-fade-up">
      {str("title", "Title", "sm:col-span-2")}
      <Field label="Type"><select className="field" value={o.type} onChange={(e) => set("type", e.target.value)}>{OPPORTUNITY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="Short description" className="sm:col-span-3"><textarea className="field-area" rows={2} value={o.short_description ?? ""} onChange={(e) => set("short_description", e.target.value)} /></Field>
      <Field label="Scope"><select className="field" value={o.scope ?? ""} onChange={(e) => set("scope", (e.target.value || null) as Opportunity["scope"])}><option value="">—</option>{SCOPES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      {str("country", "Country")}
      {str("continent", "Continent")}
      <Field label="Format"><select className="field" value={o.format ?? ""} onChange={(e) => set("format", (e.target.value || null) as Opportunity["format"])}><option value="">—</option>{FORMATS.map((s) => <option key={s}>{s}</option>)}</select></Field>
      {str("organizer", "Organizer")}
      {str("location", "Location")}
      {str("official_url", "Official URL")}
      {str("application_url", "Application URL")}
      <Field label="Deadline (UTC)"><input className="field" type="datetime-local" value={o.deadline ? o.deadline.slice(0, 16) : ""} onChange={(e) => set("deadline", e.target.value ? new Date(e.target.value + "Z").toISOString() : null)} /></Field>
      <Field label="Application fee" hint="0 = free, blank = unknown"><input className="field" type="number" min={0} value={o.application_fee ?? ""} onChange={(e) => set("application_fee", e.target.value === "" ? null : Number(e.target.value))} /></Field>
      {str("currency", "Currency")}
      {str("prize", "Prize")}
      {str("funding", "Funding")}
      <Field label="Eligibility" className="sm:col-span-3"><TagInput value={o.eligibility} onChange={(v) => set("eligibility", v)} /></Field>
      <Field label="Requirements" className="sm:col-span-3"><TagInput value={o.requirements} onChange={(v) => set("requirements", v)} /></Field>
      <Field label="Industry"><TagInput value={o.industry} onChange={(v) => set("industry", v)} /></Field>
      <Field label="Technologies"><TagInput value={o.technologies} onChange={(v) => set("technologies", v)} /></Field>
      {error && <p className="text-sm text-alert sm:col-span-3">{error}</p>}
      <div className="flex gap-2 sm:col-span-3">
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : "Save changes"}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Close</button>
      </div>
    </form>
  );
}

function Reviews() {
  const params = useSearchParams();
  const [tab, setTab] = useState<"queue" | "submissions" | "reports">((params.get("tab") as "submissions") || "queue");
  const [editId, setEditId] = useState<string | null>(params.get("edit"));
  const [queue, setQueue] = useState<Opportunity[] | null>(null);
  const [subs, setSubs] = useState<Submission[] | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    const sb = getSupabase();
    sb.from("opportunities").select("*").in("status", ["needs_review", "verified", "discovered"]).order("first_discovered_at", { ascending: false }).limit(50)
      .then(({ data }) => setQueue((data as Opportunity[]) ?? []));
    sb.from("submissions").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setSubs((data as Submission[]) ?? []));
    sb.from("opportunity_reports").select("id,message,created_at,opportunity:opportunities(id,slug,title)").eq("resolved", false)
      .order("created_at", { ascending: false }).then(({ data }) => setReports((data as unknown as Report[]) ?? []));
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, action: string) => {
    setBusy(id + action);
    try {
      await api(`/admin/opportunities/${id}/review`, { method: "POST", body: JSON.stringify({ action }) });
      setToast(`${action} ✓`);
      load();
    } catch (e) {
      setToast((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  const reprocess = async (id: string) => {
    try { await api(`/admin/submissions/${id}/reprocess`, { method: "POST" }); setToast("Reprocessing started"); load(); }
    catch (e) { setToast((e as ApiError).message); }
  };

  const resolve = async (id: string) => {
    await getSupabase().from("opportunity_reports").update({ resolved: true }).eq("id", id);
    load();
  };

  return (
    <>
      <PageHeader eyebrow="Admin" title="Reviews" />
      <div className="mb-6 flex gap-6 border-b border-hair" role="tablist">
        {([["queue", `Opportunity queue (${queue?.length ?? "…"})`], ["submissions", "Submissions"], ["reports", `Reports (${reports?.length ?? "…"})`]] as const).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn("-mb-px border-b-2 pb-3 text-sm", tab === t ? "border-ink font-medium" : "border-transparent text-muted hover:text-ink")}>{label}</button>
        ))}
      </div>

      {editId && <div className="mb-8"><Editor id={editId} onDone={() => { setEditId(null); load(); }} /></div>}

      {tab === "queue" && (!queue ? <Spinner /> : queue.length === 0 ? <EmptyState title="Queue is empty" /> : (
        <ul className="space-y-3">
          {queue.map((o) => (
            <li key={o.id} className="card p-4 animate-fade-in">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="eyebrow">{o.type} · {o.status} · confidence {o.ai_confidence ?? "—"}</p>
                  <Link href={`/opportunities/${o.slug}`} className="mt-1 block font-medium hover:underline">{o.title}</Link>
                  <p className="mt-1 text-xs text-muted">{o.organizer ?? "Organizer not stated"} · deadline {formatDate(o.deadline)} · from {o.source_name}</p>
                  {o.verification_notes.length > 0 && <p className="mt-1 text-xs text-alert">{o.verification_notes.join(" · ")}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  <button className="btn-primary btn-sm" disabled={!!busy} onClick={() => act(o.id, "approve")}>{busy === o.id + "approve" ? <Spinner /> : "Approve"}</button>
                  <button className="btn-secondary btn-sm" onClick={() => setEditId(o.id)}>Edit</button>
                  <button className="btn-secondary btn-sm" disabled={!!busy} onClick={() => act(o.id, "expire")}>Expire</button>
                  <button className="btn-ghost btn-sm text-alert" disabled={!!busy} onClick={() => act(o.id, "reject")}>Reject</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ))}

      {tab === "submissions" && (!subs ? <Spinner /> : subs.length === 0 ? <EmptyState title="No submissions" /> : (
        <ul className="divide-y divide-hair border-y border-ink text-sm">
          {subs.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate font-medium hover:underline">{s.title || s.url}</a>
                <p className="text-xs text-muted">{s.status} · {timeAgo(s.created_at)}{s.reason ? ` · “${s.reason}”` : ""}</p>
                {(s.error || s.review_notes) && <p className="text-xs text-muted">{s.error || s.review_notes}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                {s.opportunity_id && <button className="btn-secondary btn-sm" onClick={() => setEditId(s.opportunity_id)}>Open record</button>}
                {["failed", "rejected", "needs_review", "pending"].includes(s.status) && <button className="btn-ghost btn-sm" onClick={() => reprocess(s.id)}>Reprocess</button>}
              </div>
            </li>
          ))}
        </ul>
      ))}

      {tab === "reports" && (!reports ? <Spinner /> : reports.length === 0 ? <EmptyState title="No open reports" /> : (
        <ul className="divide-y divide-hair border-y border-ink text-sm">
          {reports.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Link href={`/opportunities/${r.opportunity?.slug}`} className="font-medium hover:underline">{r.opportunity?.title}</Link>
                <p className="text-muted">{r.message}</p>
                <p className="text-xs text-faint">{timeAgo(r.created_at)}</p>
              </div>
              <div className="flex gap-1">
                {r.opportunity && <button className="btn-secondary btn-sm" onClick={() => setEditId(r.opportunity!.id)}>Edit</button>}
                <button className="btn-ghost btn-sm" onClick={() => resolve(r.id)}>Resolve</button>
              </div>
            </li>
          ))}
        </ul>
      ))}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

export default function ReviewsPage() {
  return <Suspense><Reviews /></Suspense>;
}
