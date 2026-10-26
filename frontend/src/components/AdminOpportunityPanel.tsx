"use client";

import Link from "next/link";
import { useState } from "react";

import { Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Opportunity } from "@/lib/types";

export function AdminOpportunityPanel({ opportunity: o, onChange }: { opportunity: Opportunity; onChange: (o: Opportunity) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posts, setPosts] = useState<{ linkedin: string; x: string } | null>(null);
  const [mergeId, setMergeId] = useState("");

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setError(null);
    try {
      const updated = await api<Opportunity>(`/admin/opportunities/${o.id}/review`, { method: "POST", body: JSON.stringify({ action, ...extra }) });
      onChange({ ...o, ...updated });
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  const social = async () => {
    setBusy("social");
    setError(null);
    try {
      setPosts(await api(`/admin/opportunities/${o.id}/social`, { method: "POST" }));
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="border border-ink p-5">
      <p className="eyebrow mb-1 text-ink">Admin</p>
      <p className="text-xs text-muted">Status: <span className="text-ink">{o.status}</span> · Verification: {o.verification_status} · AI confidence: {o.ai_confidence ?? "—"}</p>
      {o.verification_notes.length > 0 && <p className="mt-2 text-xs text-muted">{o.verification_notes.join(" · ")}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {o.status !== "published" && <button className="btn-primary btn-sm" onClick={() => act("approve")} disabled={!!busy}>{busy === "approve" ? <Spinner /> : "Approve & publish"}</button>}
        <button className="btn-secondary btn-sm" onClick={() => act("verify")} disabled={!!busy}>Mark verified</button>
        {o.status === "published" && <button className="btn-secondary btn-sm" onClick={() => act("unpublish")} disabled={!!busy}>Unpublish</button>}
        <button className="btn-secondary btn-sm" onClick={() => act("expire")} disabled={!!busy}>Expire</button>
        <button className="btn-secondary btn-sm text-alert" onClick={() => act("reject")} disabled={!!busy}>Reject</button>
        <Link href={`/admin/reviews?edit=${o.id}`} className="btn-ghost btn-sm">Edit</Link>
      </div>
      <div className="mt-3 flex gap-1.5">
        <input className="field h-8 text-xs" placeholder="Merge into opportunity ID" value={mergeId} onChange={(e) => setMergeId(e.target.value)} />
        <button className="btn-secondary btn-sm" disabled={!mergeId || !!busy} onClick={() => act("merge", { merge_into: mergeId })}>Merge</button>
      </div>
      <div className="mt-4 border-t border-hair pt-3">
        <button className="btn-secondary btn-sm" onClick={social} disabled={!!busy || o.status !== "published" || o.is_demo}
          title={o.status !== "published" ? "Only for published opportunities" : ""}>
          {busy === "social" ? <Spinner /> : "Generate social posts"}
        </button>
        {posts && (
          <div className="mt-3 space-y-3 animate-fade-up">
            {(["linkedin", "x"] as const).map((p) => (
              <div key={p}>
                <div className="flex items-center justify-between">
                  <p className="eyebrow">{p === "x" ? `X (${posts.x.length}/280)` : "LinkedIn"}</p>
                  <button className="text-xs underline" onClick={() => navigator.clipboard.writeText(posts[p])}>Copy</button>
                </div>
                <p className="mt-1 whitespace-pre-line border border-hair bg-wash p-2 text-xs">{posts[p]}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      {error && <p className="mt-3 text-xs text-alert">{error}</p>}
    </div>
  );
}
