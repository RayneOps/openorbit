"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { APPLICATION_STATUSES } from "@/lib/constants";
import { cn, deadlineLabel, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { Application, ApplicationStatus } from "@/lib/types";

const ACTIVE: ApplicationStatus[] = ["Interested", "Planning", "Preparing", "Applied", "Shortlisted"];
const DONE: ApplicationStatus[] = ["Won", "Rejected", "Withdrawn"];

export default function ApplicationsPage() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    getSupabase().from("applications")
      .select("*, opportunity:opportunities(id,title,slug,type,deadline,organizer,status)")
      .order("updated_at", { ascending: false })
      .then(({ data }) => setApps((data as Application[]) ?? []));
  }, []);

  const update = async (id: string, patch: Partial<Application>) => {
    setApps((prev) => prev?.map((a) => (a.id === id ? { ...a, ...patch } : a)) ?? null);
    await getSupabase().from("applications").update(patch).eq("id", id);
  };

  const remove = async (id: string) => {
    setApps((prev) => prev?.filter((a) => a.id !== id) ?? null);
    await getSupabase().from("applications").delete().eq("id", id);
  };

  const column = (status: ApplicationStatus) => (apps ?? []).filter((a) => a.status === status);

  const renderCard = (a: Application) => {
    const d = deadlineLabel(a.opportunity?.deadline ?? null);
    return (
      <div key={a.id} className="card p-3 animate-fade-in">
        <Link href={`/opportunities/${a.opportunity?.slug}`} className="text-sm font-medium leading-snug hover:underline">{a.opportunity?.title}</Link>
        <p className={cn("mt-1 text-xs", d.tone === "urgent" ? "text-alert" : "text-muted")}>{d.text}</p>
        {editing === a.id ? (
          <div className="mt-2 space-y-2">
            <textarea className="field-area text-xs" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" />
            <div className="flex gap-1">
              <button className="btn-primary btn-sm" onClick={() => { update(a.id, { notes }); setEditing(null); }}>Save</button>
              <button className="btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </div>
        ) : a.notes ? <p className="mt-2 whitespace-pre-line text-xs text-muted">{a.notes}</p> : null}
        <div className="mt-3 flex items-center gap-1">
          <select className="h-7 flex-1 border border-hair bg-paper px-1 text-xs" value={a.status}
            onChange={(e) => update(a.id, { status: e.target.value as ApplicationStatus, ...(e.target.value === "Applied" && !a.applied_at ? { applied_at: new Date().toISOString() } : {}) })}>
            {APPLICATION_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button className="btn-ghost btn-sm px-2" onClick={() => { setEditing(a.id); setNotes(a.notes ?? ""); }}>Notes</button>
          <button className="btn-ghost btn-sm px-2 text-faint hover:text-alert" onClick={() => remove(a.id)} aria-label="Remove">×</button>
        </div>
        <p className="mt-2 text-[10px] text-faint">Updated {timeAgo(a.updated_at)}</p>
      </div>
    );
  };

  return (
    <>
      <PageHeader eyebrow="Applications" title="Application tracker"
        description="Track each opportunity from interest to outcome. Set a status from any opportunity page." />
      {!apps ? <Skeleton className="h-64" /> : apps.length === 0 ? (
        <EmptyState title="No applications tracked" body="Open an opportunity and choose “Track application” to add it here."
          action={<Link href="/discover" className="btn-primary btn-sm">Find opportunities</Link>} />
      ) : (
        <div className="space-y-10">
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-5 lg:overflow-visible">
            {ACTIVE.map((s) => (
              <section key={s} className="w-64 shrink-0 snap-start lg:w-auto">
                <p className="eyebrow mb-2 flex justify-between border-b border-ink pb-2 text-ink">{s}<span className="font-mono text-muted">{column(s).length}</span></p>
                <div className="space-y-2">{column(s).map(renderCard)}</div>
              </section>
            ))}
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            {DONE.map((s) => (
              <section key={s}>
                <p className="eyebrow mb-2 flex justify-between border-b border-hair pb-2">{s}<span className="font-mono">{column(s).length}</span></p>
                <div className="space-y-2">{column(s).map(renderCard)}</div>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
