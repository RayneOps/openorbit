import { redirect } from "next/navigation";

import { AppShell } from "@/components/AppShell";
import { SetupScreen } from "@/components/SetupScreen";
import { UserProvider } from "@/components/UserProvider";
import { getServerSupabase, serverSupabaseConfigured } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

// Per-user, auth-gated pages: always render on request (never prerender the setup screen at build time).
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!serverSupabaseConfigured()) return <SetupScreen />;
  const supabase = await getServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();

  return (
    <UserProvider userId={user.id} email={user.email ?? null} initialProfile={(profile as Profile) ?? null}>
      <AppShell>{children}</AppShell>
    </UserProvider>
  );
}
