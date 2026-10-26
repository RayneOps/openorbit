"use client";

import { Counter } from "@/components/ui";

interface Stats { opportunities: number; sources: number; countries: number; upcoming_deadlines: number }

export function HomeStats({ stats }: { stats: Stats | null }) {
  const items: [string, number | undefined][] = [
    ["Opportunities discovered", stats?.opportunities],
    ["Sources monitored", stats?.sources],
    ["Countries covered", stats?.countries],
    ["Upcoming deadlines", stats?.upcoming_deadlines],
  ];
  return (
    <section className="grid grid-cols-2 border-y border-ink lg:grid-cols-4" aria-label="Live statistics">
      {items.map(([label, value], i) => (
        <div key={label} className={`p-5 sm:p-6 ${i % 2 ? "border-l border-hair" : ""} ${i >= 2 ? "border-t border-hair lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
          <p className="display text-5xl leading-none sm:text-6xl"><Counter value={value ?? null} duration={1100} /></p>
          <p className="eyebrow mt-3">{label}</p>
        </div>
      ))}
      {!stats && (
        <p className="col-span-full border-t border-hair px-5 py-2 text-xs text-muted">Live statistics appear once the database is connected.</p>
      )}
    </section>
  );
}
