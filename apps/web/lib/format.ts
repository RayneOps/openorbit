import type { Money } from "@rayne/types";

/** "HACKATHON" -> "Hackathon"; "INNOVATION_CHALLENGE" -> "Innovation Challenge" */
export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function formatMoney(money: Money | null | undefined): string {
  if (!money) return "Not specified";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: money.currency,
      maximumFractionDigits: 0,
    }).format(money.amount);
  } catch {
    return `${money.amount} ${money.currency}`;
  }
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Not specified";
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export interface DeadlineUrgency {
  label: string;
  daysLeft: number | null;
  level: "expired" | "urgent" | "soon" | "normal" | "none";
}

/** Powers the 🔥 / ⚠ / 🟢 deadline treatment used across cards and the detail page. */
export function getDeadlineUrgency(iso: string | null | undefined): DeadlineUrgency {
  if (!iso) return { label: "No deadline specified", daysLeft: null, level: "none" };

  const deadline = new Date(iso).getTime();
  const now = Date.now();
  const msPerDay = 1000 * 60 * 60 * 24;
  const daysLeft = Math.ceil((deadline - now) / msPerDay);

  if (daysLeft < 0) return { label: "Deadline passed", daysLeft, level: "expired" };
  if (daysLeft === 0) return { label: "Closes today", daysLeft, level: "urgent" };
  if (daysLeft <= 3) return { label: `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`, daysLeft, level: "urgent" };
  if (daysLeft <= 14) return { label: `${daysLeft} days left`, daysLeft, level: "soon" };
  return { label: `${daysLeft} days left`, daysLeft, level: "normal" };
}
