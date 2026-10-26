const DAY = 86_400_000;

export function daysUntil(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - now.getTime()) / DAY);
}

export function formatDate(iso: string | null, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!iso) return "Not stated";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...opts });
}

export function deadlineLabel(iso: string | null, now: Date = new Date()): { text: string; tone: "urgent" | "soon" | "normal" | "closed" | "unknown" } {
  const d = daysUntil(iso, now);
  if (d === null) return { text: "No deadline stated", tone: "unknown" };
  if (d < 0) return { text: `Closed ${formatDate(iso)}`, tone: "closed" };
  if (d === 0) return { text: "Closes today", tone: "urgent" };
  if (d <= 3) return { text: `${d} day${d === 1 ? "" : "s"} left`, tone: "urgent" };
  if (d <= 14) return { text: `${d} days left · ${formatDate(iso, { year: undefined })}`, tone: "soon" };
  return { text: formatDate(iso), tone: "normal" };
}

export function feeLabel(fee: number | null, currency: string | null): string {
  if (fee === null || fee === undefined) return "Fee not stated";
  if (fee === 0) return "Free";
  return `${currency ?? ""} ${fee.toLocaleString()}`.trim();
}

export function scopeLabel(o: { scope: string | null; country: string | null; continent: string | null; location?: string | null }): string {
  if (o.scope === "International") return "International";
  if (o.scope === "Continental") return o.continent ?? "Continental";
  if (o.scope === "Country") return o.country ?? "National";
  return o.location ?? o.country ?? o.continent ?? "Scope not stated";
}

export function greeting(date: Date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function timeAgo(iso: string, now: Date = new Date()): string {
  const s = Math.floor((now.getTime() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
