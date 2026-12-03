"use client";

import Link from "next/link";

import { useUser } from "@/components/UserProvider";
import { PageHeader } from "@/components/ui";

export default function SettingsPage() {
  const { profile, email } = useUser();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        description="Configure your account, notifications, connected services, and API preferences."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          {
            title: "Profile",
            desc: "Edit your personal profile information used for eligibility matching.",
            href: "/profile",
            icon: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 14a7 7 0 0 0-7 7h14a7 7 0 0 0-7-7z",
          },
          {
            title: "Workspaces",
            desc: "Manage your personal, startup, and project workspaces.",
            href: "/workspaces",
            icon: "M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7zm0 4h20M6 16h.01M10 16h.01",
          },
          {
            title: "Notifications",
            desc: "Configure email, Telegram, and in-app notification preferences.",
            href: "/profile#notifications",
            icon: "M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9",
          },
          {
            title: "Connected accounts",
            desc: "Email provider connections for the Email Agent (not available yet).",
            href: "/communications",
            icon: "M13.828 10.172a4 4 0 0 0-5.656 0l-4 4a4 4 0 1 0 5.656 5.656l1.102-1.101m-.758-4.899a4 4 0 0 0 5.656 0l4-4a4 4 0 0 0-5.656-5.656l-1.1 1.1",
          },
          {
            title: "Security",
            desc: "Change your password and manage account security.",
            href: "/update-password",
            icon: "M12 15v2m-6 4h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2zm10-10V7a4 4 0 0 0-8 0v4h8z",
          },
        ].map((item) => (
          <Link key={item.href} href={item.href} className="card-interactive p-4 flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-wash mt-0.5">
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d={item.icon} />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium">{item.title}</p>
              <p className="mt-0.5 text-xs text-muted">{item.desc}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="border-t border-hair pt-4 text-xs text-faint">
        <p>Signed in as {email}</p>
        <p className="mt-1">OpenOrbit — Private Alpha · a RayneOps product</p>
      </div>
    </div>
  );
}
