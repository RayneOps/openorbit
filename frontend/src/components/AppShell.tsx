"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useUser } from "@/components/UserProvider";
import { cn } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";

// ---------------------------------------------------------------------------
// Nav definitions
// ---------------------------------------------------------------------------

type NavItem = { href: string; label: string; icon: string; badge?: string };

const PRIMARY_NAV: NavItem[] = [
  { href: "/command-center", label: "Command Center", icon: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" },
  { href: "/discover", label: "Discover", icon: "M11 4a7 7 0 1 0 0 14A7 7 0 0 0 11 4zm9 16-4-4" },
  { href: "/agents", label: "Agent Workspace", icon: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2A7.2 7.2 0 0 1 4.8 12c0-2.46 1.26-4.63 3.17-5.88C8.61 7.32 10.26 8 12 8s3.39-.68 4.03-1.88A7.22 7.22 0 0 1 19.2 12 7.2 7.2 0 0 1 12 19.2z" },
  { href: "/monitors", label: "Opportunity Monitors", icon: "M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" },
];

const SECONDARY_NAV: NavItem[] = [
  { href: "/applications", label: "Applications", icon: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 0 2-2h2a2 2 0 0 0 2 2m-6 9 2 2 4-4" },
  { href: "/workspaces", label: "Workspaces", icon: "M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7zm0 4h20M6 16h.01M10 16h.01" },
  { href: "/vault", label: "Knowledge Vault", icon: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z" },
  { href: "/communications", label: "Communications", icon: "M3 8l7.89 5.26a2 2 0 0 0 2.22 0L21 8M5 19h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2z" },
];

const TERTIARY_NAV: NavItem[] = [
  { href: "/analytics", label: "Analytics", icon: "M9 19v-6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2zm0 0V9a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v10m-6 0a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2m0 0V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z" },
  { href: "/settings", label: "Settings", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Control Center", icon: "M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" },
  { href: "/admin/sources", label: "Sources", icon: "M13.828 10.172a4 4 0 0 0-5.656 0l-4 4a4 4 0 1 0 5.656 5.656l1.102-1.101m-.758-4.899a4 4 0 0 0 5.656 0l4-4a4 4 0 0 0-5.656-5.656l-1.1 1.1" },
  { href: "/admin/crawlers", label: "Crawlers", icon: "M4 4a2 2 0 0 0-2 2v1h20V6a2 2 0 0 0-2-2H4zM18 9H6l1 9h10l1-9z" },
  { href: "/admin/reviews", label: "Reviews", icon: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { href: "/admin/users", label: "Users", icon: "M12 4.354a4 4 0 1 1 0 5.292M15 21H3v-1a6 6 0 0 1 12 0v1zm0 0h6v-1a6 6 0 0 0-9-5.197" },
  { href: "/admin/system", label: "System", icon: "M5 12h14M12 5l7 7-7 7" },
];

const MOBILE_TABS: (NavItem & { iconPath: string })[] = [
  { href: "/command-center", label: "Home", icon: "", iconPath: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" },
  { href: "/discover", label: "Discover", icon: "", iconPath: "M11 4a7 7 0 1 0 0 14A7 7 0 0 0 11 4zm9 16-4-4" },
  { href: "/agents", label: "Agents", icon: "", iconPath: "M13 2L3 14h9l-1 8 10-12h-9l1-8z" },
  { href: "/monitors", label: "Monitors", icon: "", iconPath: "M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" },
  { href: "/applications", label: "Apply", icon: "", iconPath: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 0 2-2h2a2 2 0 0 0 2 2m-6 9 2 2 4-4" },
];

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function NavIcon({ path, className }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/command-center") return pathname === "/command-center" || pathname === "/overview";
  return pathname === href || pathname.startsWith(href + "/");
}

function NavLink({ href, label, icon, pathname, onClick, badge }: NavItem & { pathname: string; onClick?: () => void }) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-sm py-1.5 pl-2 pr-3 text-sm transition-colors",
        active ? "bg-ink text-paper" : "text-muted hover:bg-wash hover:text-ink"
      )}
    >
      <NavIcon path={icon} className={active ? "stroke-paper" : undefined} />
      <span className="flex-1 truncate">{label}</span>
      {badge && (
        <span className={cn("ml-auto h-5 min-w-[20px] rounded-full px-1.5 text-center font-mono text-[10px] leading-5",
          active ? "bg-paper/20 text-paper" : "bg-signal text-paper")}>{badge}</span>
      )}
    </Link>
  );
}

function NavGroup({ items, label, pathname, onNavigate }: { items: NavItem[]; label?: string; pathname: string; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-px">
      {label && <p className="mb-1 pl-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">{label}</p>}
      {items.map((n) => <NavLink key={n.href} {...n} pathname={pathname} onClick={onNavigate} />)}
    </div>
  );
}

function WorkspaceSelector() {
  return (
    <div className="flex items-center gap-2 rounded-sm border border-hair bg-wash px-2.5 py-2 text-sm">
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-ink text-[10px] font-bold text-paper">P</div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium leading-tight text-ink">Personal</p>
        <p className="text-[10px] text-faint">Profile workspace</p>
      </div>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
    </div>
  );
}

function AllNavGroups({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const { isAdmin } = useUser();
  return (
    <nav className="flex flex-col gap-4" aria-label="Main navigation">
      <NavGroup items={PRIMARY_NAV} pathname={pathname} onNavigate={onNavigate} />
      <div className="h-px bg-hair" />
      <NavGroup items={SECONDARY_NAV} pathname={pathname} onNavigate={onNavigate} />
      <div className="h-px bg-hair" />
      <NavGroup items={TERTIARY_NAV} pathname={pathname} onNavigate={onNavigate} />
      {isAdmin && (
        <>
          <div className="h-px bg-hair" />
          <NavGroup items={ADMIN_NAV} label="Admin" pathname={pathname} onNavigate={onNavigate} />
        </>
      )}
    </nav>
  );
}

function Wordmark() {
  return (
    <Link href="/command-center" className="flex items-center gap-2">
      <div className="flex h-7 w-7 items-center justify-center bg-ink">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-paper" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="font-display text-lg font-normal tracking-tight leading-none">RayneOps</span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">Hub</span>
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Main AppShell
// ---------------------------------------------------------------------------

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, email } = useUser();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => setMoreOpen(false), [pathname]);

  const signOut = async () => {
    await getSupabase().auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const fullscreen = pathname.startsWith("/advisor");

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_1fr]">
      {/* ---------------------------------------------------------------- Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-hair bg-paper px-3 py-4 md:flex">
        <div className="mb-4 px-1">
          <Wordmark />
        </div>

        <div className="mb-3 px-1">
          <WorkspaceSelector />
        </div>

        <div className="flex-1 overflow-y-auto py-1">
          <AllNavGroups pathname={pathname} />
        </div>

        <div className="border-t border-hair pt-3">
          <div className="flex items-center gap-2 rounded-sm px-2 py-1.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-wash text-[10px] font-bold text-muted uppercase">
              {(profile?.full_name?.[0] || email?.[0] || "?")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{profile?.full_name || email}</p>
              <button onClick={signOut} className="text-[10px] text-faint hover:text-ink">Sign out</button>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------------------------------------------------------------- Mobile header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hair bg-paper px-4 md:hidden">
        <Wordmark />
        <Link href="/workspaces" className="text-xs text-muted">{profile?.full_name?.split(" ")[0] || "Profile"}</Link>
      </header>

      {/* ---------------------------------------------------------------- Main content */}
      <main className={cn(
        "min-w-0 px-4 pb-28 pt-6 sm:px-8 md:pb-12 md:pt-8 lg:px-10",
        fullscreen && "px-0 pt-0 pb-0 sm:px-0 md:pb-0 md:pt-0 lg:px-0"
      )}>
        <div key={pathname} className={cn(!fullscreen && "mx-auto max-w-5xl", "animate-fade-in")}>
          {children}
        </div>
      </main>

      {/* ---------------------------------------------------------------- Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-hair bg-paper pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Mobile navigation"
      >
        {MOBILE_TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1 text-[9px] font-medium uppercase tracking-wider",
              isActive(pathname, t.href) ? "text-ink" : "text-faint"
            )}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d={t.iconPath} />
            </svg>
            {t.label}
          </Link>
        ))}
      </nav>

      {/* ---------------------------------------------------------------- Mobile overflow drawer */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal>
          <button
            className="absolute inset-0 bg-ink/20 animate-fade-in"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto border-t border-hair bg-paper p-5 animate-fade-up">
            <div className="mb-4"><WorkspaceSelector /></div>
            <AllNavGroups pathname={pathname} onNavigate={() => setMoreOpen(false)} />
            <button onClick={signOut} className="btn-secondary mt-6 w-full">Sign out</button>
          </div>
        </div>
      )}
    </div>
  );
}
