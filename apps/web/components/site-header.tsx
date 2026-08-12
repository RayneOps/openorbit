import Link from "next/link";
import { Compass } from "lucide-react";
import { brand } from "@rayne/config";

const NAV = [
  { href: "/opportunities", label: "Opportunities" },
  { href: "/organizations", label: "Organizations" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-primary text-white">
            <Compass size={17} />
          </span>
          <span className="text-base font-semibold tracking-tight text-text-primary">
            {brand.shortName}
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm text-text-secondary transition-colors hover:text-text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/opportunities"
            className="rounded-lg bg-gradient-primary px-4 py-2 text-sm font-medium text-white shadow-glow transition hover:brightness-110"
          >
            Explore
          </Link>
        </div>
      </div>
    </header>
  );
}
