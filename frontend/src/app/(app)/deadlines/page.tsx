"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { cn, daysUntil } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

interface Item { id: string; slug: string; title: string; type: string; deadline: string; mine: "saved" | "tracking" | null }

export default function DeadlinesPage() {
  const [view, setView] = useState<"list" | "calendar">("list");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [items, setItems] = useState<Item[] | null>(null);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });

  useEffect(() => {
    const sb = getSupabase();
    const now = new Date().toISOString();
    setItems(null);
    (async () => {
      const [saved, apps] = await Promise.all([
        sb.from("saved_opportunities").select("opportunity_id"),
        sb.from("applications").select("opportunity_id").in("status", ["Interested", "Planning", "Preparing"]),
      ]);
      const savedIds = new Set((saved.data ?? []).map((r) => r.opportunity_id as string));
      const trackIds = new Set((apps.data ?? []).map((r) => r.opportunity_id as string));
      let q = sb.from("opportunities").select("id,slug,title,type,deadline").eq("status", "published").gte("deadline", now)
        .order("deadline").limit(300);
      if (scope === "mine") q = q.in("id", [...new Set([...savedIds, ...trackIds])].concat("00000000-0000-0000-0000-000000000000"));
      const { data } = await q;
      setItems((data ?? []).map((o) => ({ ...(o as Omit<Item, "mine">), mine: trackIds.has(o.id) ? "tracking" : savedIds.has(o.id) ? "saved" : null })));
    })();
  }, [scope]);

  const byMonth = useMemo(() => {
    const groups = new Map<string, Item[]>();
    (items ?? []).forEach((i) => {
      const key = new Date(i.deadline).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      groups.set(key, [...(groups.get(key) ?? []), i]);
    });
    return [...groups.entries()];
  }, [items]);

  const calendarDays = useMemo(() => {
    const first = new Date(month);
    const offset = (first.getDay() + 6) % 7; // Monday start
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => {
      const day = i - offset + 1;
      if (day < 1 || day > daysInMonth) return null;
      const date = new Date(month.getFullYear(), month.getMonth(), day);
      const due = (items ?? []).filter((it) => new Date(it.deadline).toDateString() === date.toDateString());
      return { day, date, due };
    });
  }, [month, items]);

  return (
    <>
      <PageHeader eyebrow="Deadlines" title="Deadlines"
        actions={<>
          <div className="flex border border-ink">
            {(["mine", "all"] as const).map((s) => (
              <button key={s} onClick={() => setScope(s)} className={cn("h-9 px-3 text-xs", scope === s ? "bg-ink text-paper" : "hover:bg-wash")}>
                {s === "mine" ? "Saved & tracked" : "All open"}
              </button>
            ))}
          </div>
          <div className="flex border border-ink">
            {(["list", "calendar"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={cn("h-9 px-3 text-xs capitalize", view === v ? "bg-ink text-paper" : "hover:bg-wash")}>{v}</button>
            ))}
          </div>
        </>} />

      {!items ? <Skeleton className="h-80" /> : view === "list" ? (
        items.length === 0 ? (
          <EmptyState title="No upcoming deadlines" body={scope === "mine" ? "Save or track opportunities to see their deadlines here." : "No open opportunities with deadlines right now."} />
        ) : (
          <div className="space-y-10">
            {byMonth.map(([label, group]) => (
              <section key={label} className="animate-fade-up">
                <h2 className="display mb-3 text-2xl">{label}</h2>
                <ul className="divide-y divide-hair border-y border-ink">
                  {group.map((i) => {
                    const d = daysUntil(i.deadline)!;
                    return (
                      <li key={i.id}>
                        <Link href={`/opportunities/${i.slug}`} className="grid grid-cols-[64px_1fr_auto] items-center gap-4 py-3 transition-colors hover:bg-wash sm:px-2">
                          <span className="text-center">
                            <span className="display block text-3xl leading-none">{new Date(i.deadline).getDate()}</span>
                            <span className="text-[10px] uppercase text-muted">{new Date(i.deadline).toLocaleDateString("en-GB", { weekday: "short" })}</span>
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{i.title}</span>
                            <span className="text-xs text-muted">{i.type}{i.mine ? ` · ${i.mine}` : ""}</span>
                          </span>
                          <span className={cn("font-mono text-xs", d <= 3 ? "text-alert" : d <= 14 ? "text-ink" : "text-muted")}>
                            {d === 0 ? "today" : `${d}d`}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )
      ) : (
        <div className="animate-fade-in">
          <div className="mb-4 flex items-center justify-between">
            <button className="btn-ghost btn-sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>← Prev</button>
            <h2 className="display text-2xl">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
            <button className="btn-ghost btn-sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Next →</button>
          </div>
          <div className="grid grid-cols-7 border-l border-t border-ink text-xs">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="eyebrow border-b border-r border-ink p-2">{d}</div>
            ))}
            {calendarDays.map((c, i) => (
              <div key={i} className={cn("min-h-20 border-b border-r border-hair p-1.5 sm:min-h-28", !c && "bg-wash",
                c && c.date.toDateString() === new Date().toDateString() && "bg-signal-wash")}>
                {c && (
                  <>
                    <p className="font-mono text-[11px] text-muted">{c.day}</p>
                    <div className="mt-1 space-y-1">
                      {c.due.slice(0, 3).map((it) => (
                        <Link key={it.id} href={`/opportunities/${it.slug}`} title={it.title}
                          className={cn("block truncate px-1 py-0.5 text-[10px] leading-tight sm:text-[11px]", it.mine ? "bg-ink text-paper" : "border border-hair hover:border-ink")}>
                          {it.title}
                        </Link>
                      ))}
                      {c.due.length > 3 && <p className="text-[10px] text-muted">+{c.due.length - 3} more</p>}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
