import Link from "next/link";
import { brand } from "@rayne/config";

export function SiteFooter() {
  return (
    <footer className="border-t border-border-subtle">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-text-primary">{brand.name}</p>
            <p className="mt-1 max-w-md text-sm text-text-muted">{brand.tagline}</p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-secondary">
            <Link href="/about" className="hover:text-text-primary">About</Link>
            <Link href="/how-it-works" className="hover:text-text-primary">How it works</Link>
            <Link href="/privacy" className="hover:text-text-primary">Privacy</Link>
            <Link href="/terms" className="hover:text-text-primary">Terms</Link>
          </nav>
        </div>
        <p className="mt-8 text-xs text-text-muted">
          © {new Date().getFullYear()} {brand.name}. Opportunity data is aggregated from public
          sources and linked back to the official organizer — always verify details on the
          official application page before applying.
        </p>
      </div>
    </footer>
  );
}
