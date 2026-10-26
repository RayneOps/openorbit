import { redirect } from "next/navigation";

import { getServerSupabase } from "@/lib/supabase/server";

/** UI guard only — every admin action is also authorized by RLS and the backend. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await getServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (data?.role !== "admin") redirect("/overview");
  return <>{children}</>;
}
