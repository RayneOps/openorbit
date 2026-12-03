"use client";

import { useEffect, useState } from "react";

import { ConfigNotice, EmptyState, Field, PageHeader, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

interface Submission { id: string; url: string; title: string | null; status: string; review_notes: string | null; error: string | null; created_at: string }

const STATUS_TEXT: Record<string, string> = {
  pending: "Queued", processing: "Processing", needs_review: "Awaiting admin review", approved: "Published",
  rejected: "Not accepted", duplicate: "Already listed", failed: "Could not process",
};

export default function RecommendPage() {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState<Submission[] | null>(null);

  const load = () => getSupabase().from("submissions").select("id,url,title,status,review_notes,error,created_at")
    .order("created_at", { ascending: false }).limit(30).then(({ data }) => setMine((data as Submission[]) ?? []));
  useEffect(() => { load(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/submissions", { method: "POST", body: JSON.stringify({ url, title: title || null, short_description: description || null, reason: reason || null }) });
      setDone(true);
      setUrl(""); setTitle(""); setDescription(""); setReason("");
      load();
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Recommend" title="Recommend an opportunity"
        description="Paste a link. We fetch the page, extract the details with AI, check for duplicates, and an admin reviews it before it's published." />
      <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
        <form onSubmit={submit} className="space-y-4">
          <Field label="URL"><input className="field" type="url" required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <Field label="Title (optional)"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} /></Field>
          <Field label="Short description (optional)"><textarea className="field-area" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></Field>
          <Field label="Why is it useful? (optional)"><textarea className="field-area" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} /></Field>
          {error && (error.notConfigured || error.unreachable
            ? <ConfigNotice service="Submission pipeline" detail="Submissions are processed by the OpenOrbit backend, which is not reachable or not configured." />
            : <p className="text-sm text-alert" role="alert">{error.message}</p>)}
          {done && <p className="border border-signal bg-signal-wash p-3 text-sm text-signal animate-fade-in">Thanks — your submission is being processed.</p>}
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : "Submit for review"}</button>
        </form>

        <aside>
          <p className="eyebrow mb-3 text-ink">Your submissions</p>
          {!mine ? <Spinner /> : mine.length === 0 ? <EmptyState title="None yet" /> : (
            <ul className="divide-y divide-hair border-y border-ink">
              {mine.map((s) => (
                <li key={s.id} className="py-3 text-sm">
                  <p className="truncate font-medium">{s.title || s.url}</p>
                  <p className="mt-0.5 flex items-center justify-between gap-2 text-xs">
                    <span className={cn(s.status === "approved" && "text-signal", ["rejected", "failed"].includes(s.status) && "text-alert", "text-muted")}>{STATUS_TEXT[s.status] ?? s.status}</span>
                    <span className="text-faint">{timeAgo(s.created_at)}</span>
                  </p>
                  {(s.review_notes || s.error) && <p className="mt-1 text-xs text-muted">{s.review_notes || s.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
