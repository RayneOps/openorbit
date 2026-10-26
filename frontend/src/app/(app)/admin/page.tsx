"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader, Section, Stat } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

interface AdminStats {
  total: number; new_today: number; new_week: number; active: number; expired: number; pending_verification: number;
  pending_submissions: number; crawler_errors_24h: number; ai_errors_24h: number; pages_pending: number;
  pages_processed_24h: number; pages_rejected_24h: number; pages_failed_24h: number; ai_calls_24h: number;
  ai_tokens_24h: number; users: number;
}
interface LogRow { id: number; component: string; level: string; event: string; message: string; created_at: string }

export default function AdminOverview() {
  const [s, setS] = useState<AdminStats | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);

  useEffect(() => {
    const sb = getSupabase();
    sb.rpc("admin_stats").then(({ data }) => setS(data as AdminStats));
    sb.from("system_logs").select("*").in("level", ["error", "warning"]).order("created_at", { ascending: false }).limit(12)
      .then(({ data }) => setLogs((data as LogRow[]) ?? []));
  }, []);

  return (
    <>
      <PageHeader eyebrow="Admin" title="System overview" />
      <div className="space-y-12">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Stat label="Total opportunities" value={s?.total} />
          <Stat label="New today" value={s?.new_today} />
          <Stat label="New this week" value={s?.new_week} />
          <Stat label="Active" value={s?.active} />
          <Stat label="Expired" value={s?.expired} />
          <Stat label="Pending verification" value={s?.pending_verification} href="/admin/reviews" />
          <Stat label="Pending submissions" value={s?.pending_submissions} href="/admin/reviews?tab=submissions" />
          <Stat label="Crawler errors (24h)" value={s?.crawler_errors_24h} href="/admin/crawlers" />
          <Stat label="AI errors (24h)" value={s?.ai_errors_24h} href="/admin/crawlers#ai" />
          <Stat label="Users" value={s?.users} href="/admin/users" />
        </div>

        <Section title="Recent warnings & errors" action={<Link href="/admin/system" className="text-xs text-muted hover:text-ink">System →</Link>}>
          {logs.length === 0 ? <p className="text-sm text-muted">No recent warnings or errors.</p> : (
            <ul className="divide-y divide-hair border-y border-ink text-sm">
              {logs.map((l) => (
                <li key={l.id} className="grid gap-1 py-2.5 sm:grid-cols-[90px_110px_1fr_80px] sm:gap-4">
                  <span className={l.level === "error" ? "font-mono text-xs text-alert" : "font-mono text-xs text-muted"}>{l.level}</span>
                  <span className="text-xs text-muted">{l.component} · {l.event}</span>
                  <span className="break-words text-xs">{l.message}</span>
                  <span className="text-xs text-faint">{timeAgo(l.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
