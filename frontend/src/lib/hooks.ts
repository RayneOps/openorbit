"use client";

import { useCallback, useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";
import type { MatchResult } from "@/lib/types";

/** The signed-in user's saved opportunity IDs, with optimistic toggling. */
export function useSaved() {
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    sb.from("saved_opportunities").select("opportunity_id").then(({ data }) => {
      setSaved(new Set((data ?? []).map((r) => r.opportunity_id as string)));
      setLoaded(true);
    });
  }, []);

  const toggle = useCallback(async (id: string) => {
    const sb = getSupabase();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const isSaved = saved.has(id);
    setSaved((prev) => {
      const next = new Set(prev);
      if (isSaved) next.delete(id); else next.add(id);
      return next;
    });
    const { error } = isSaved
      ? await sb.from("saved_opportunities").delete().eq("opportunity_id", id).eq("user_id", user.id)
      : await sb.from("saved_opportunities").insert({ opportunity_id: id, user_id: user.id });
    if (error) {
      setSaved((prev) => {
        const next = new Set(prev);
        if (isSaved) next.add(id); else next.delete(id);
        return next;
      });
    }
  }, [saved]);

  return { saved, toggle, loaded };
}

/** Match scores for a list of opportunity IDs, computed by the backend matching engine. */
export function useMatches(ids: string[], projectId?: string | null) {
  const [matches, setMatches] = useState<Record<string, MatchResult>>({});
  const [error, setError] = useState<ApiError | null>(null);
  const key = ids.join(",") + "|" + (projectId ?? "");

  useEffect(() => {
    if (!ids.length) return;
    let cancelled = false;
    api<{ matches: Record<string, MatchResult> }>("/match/batch", {
      method: "POST",
      body: JSON.stringify({ opportunity_ids: ids, project_id: projectId ?? null }),
    })
      .then((r) => { if (!cancelled) setMatches((m) => ({ ...m, ...r.matches })); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e : new ApiError(String(e), 0)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { matches, error };
}
