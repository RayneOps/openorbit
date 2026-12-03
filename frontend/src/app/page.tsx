import Link from "next/link";

import { HomeStats } from "@/components/HomeStats";
import { getServerSupabase, serverSupabaseConfigured } from "@/lib/supabase/server";

export const revalidate = 300;

async function loadStats() {
  if (!serverSupabaseConfigured()) return null;
  try {
    const supabase = await getServerSupabase();
    const { data } = await supabase.rpc("public_stats");
    return data as { opportunities: number; sources: number; countries: number; upcoming_deadlines: number } | null;
  } catch {
    return null;
  }
}

const PIPELINE = [
  ["Discover", "Crawlers monitor universities, foundations, governments, hackathon platforms and accelerators."],
  ["Understand", "Gemini extracts deadlines, eligibility, prizes and requirements into structured records."],
  ["Validate", "Every record is schema-checked, de-duplicated and verified. Unknown stays unknown."],
  ["Match", "A deterministic engine compares each opportunity with your profile and projects."],
];

export default async function Home() {
  const stats = await loadStats();
  let signedIn = false;
  if (serverSupabaseConfigured()) {
    const supabase = await getServerSupabase();
    signedIn = Boolean((await supabase.auth.getUser()).data.user);
  }

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between border-b border-ink px-4 sm:px-8">
        <span className="flex items-baseline gap-1.5">
          <span className="display text-2xl leading-none">OpenOrbit</span>
          <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">by RayneOps</span>
        </span>
        <nav className="flex items-center gap-2">
          {signedIn ? (
            <Link href="/command-center" className="btn-primary btn-sm">Open Command Center</Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost btn-sm">Sign in</Link>
              <Link href="/signup" className="btn-primary btn-sm">Create account</Link>
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-8">
        <section className="grid gap-10 py-16 sm:py-24 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div className="animate-fade-up">
            <p className="eyebrow mb-6">Opportunity intelligence</p>
            <h1 className="display text-[56px] leading-[0.95] sm:text-[88px]">
              Find opportunities worth your attention.
            </h1>
          </div>
          <div className="animate-fade-up" style={{ animationDelay: "80ms" }}>
            <p className="text-lg leading-relaxed text-muted">
              OpenOrbit continuously discovers scholarships, fellowships, competitions, grants, hackathons and other
              opportunities across the web.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={signedIn ? "/command-center" : "/signup"} className="btn-primary">Get Started</Link>
              <Link href={signedIn ? "/discover" : "/signup?next=/discover"} className="btn-secondary">Discover Opportunities</Link>
            </div>
          </div>
        </section>

        <HomeStats stats={stats} />

        <section className="grid gap-0 border-b border-ink py-16 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE.map(([title, body], i) => (
            <div key={title} className="border-t border-hair py-6 pr-6 sm:[&:nth-child(-n+2)]:border-t-0 lg:border-t-0 lg:border-l lg:pl-6 lg:first:border-l-0 lg:first:pl-0">
              <p className="font-mono text-xs text-muted">0{i + 1}</p>
              <p className="display mt-2 text-3xl">{title}</p>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </div>
          ))}
        </section>

        <footer className="flex flex-col gap-2 py-10 text-xs text-muted sm:flex-row sm:justify-between">
          <span>Accurate and incomplete beats complete and fabricated.</span>
          <span>Match scores express alignment — never the odds of winning.</span>
        </footer>
      </main>
    </div>
  );
}
