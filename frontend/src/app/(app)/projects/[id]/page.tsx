"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { EligibilityBadge, MatchBadge, CompetitivenessBadge } from "@/components/badges";
import { ProjectForm } from "@/components/ProjectForm";
import { CardSkeleton, ConfigNotice, EmptyState, ErrorNotice, PageHeader, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn, deadlineLabel } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { MatchResult, OpportunityListItem, Project } from "@/lib/types";

interface Result { opportunity: OpportunityListItem; match: MatchResult }

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null | undefined>(undefined);
  const [tab, setTab] = useState<"matches" | "edit">("matches");
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [showIneligible, setShowIneligible] = useState(false);

  useEffect(() => {
    getSupabase().from("projects").select("*").eq("id", id).maybeSingle().then(({ data }) => setProject(data as Project | null));
  }, [id]);

  useEffect(() => {
    if (!project) return;
    setResults(null);
    setError(null);
    api<{ results: Result[] }>(`/match/recommendations?project_id=${project.id}&limit=30&include_ineligible=${showIneligible}`)
      .then((r) => setResults(r.results))
      .catch((e) => setError(e as ApiError));
  }, [project, showIneligible]);

  if (project === undefined) return <div className="space-y-4"><Skeleton className="h-12 w-1/2" /><Skeleton className="h-64" /></div>;
  if (project === null) return <EmptyState title="Project not found" action={<Link href="/projects" className="btn-primary btn-sm">Back to projects</Link>} />;

  return (
    <>
      <PageHeader eyebrow="Project" title={project.name}
        description={[project.stage, ...project.industry, ...project.technologies.slice(0, 3)].filter(Boolean).join(" · ") || project.description || undefined}
        actions={<>
          <Link href={`/advisor?mode=project&project=${project.id}`} className="btn-secondary">Ask the Advisor</Link>
        </>} />

      <div className="mb-6 flex gap-6 border-b border-hair" role="tablist">
        {(["matches", "edit"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn("-mb-px border-b-2 pb-3 text-sm transition-colors", tab === t ? "border-ink font-medium" : "border-transparent text-muted hover:text-ink")}>
            {t === "matches" ? "Matching opportunities" : "Edit project"}
          </button>
        ))}
      </div>

      {tab === "edit" ? <ProjectForm project={project} /> : (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted">Ranked by alignment with this project and your profile.</p>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" className="accent-black" checked={showIneligible} onChange={(e) => setShowIneligible(e.target.checked)} />
              Show ineligible
            </label>
          </div>
          {error ? (error.notConfigured || error.unreachable
            ? <ConfigNotice service="Matching engine" detail="Project matching runs on the OpenOrbit backend, which is not reachable or not configured." />
            : <ErrorNotice message={error.message} />)
            : !results ? <div className="space-y-3"><CardSkeleton count={3} /></div>
            : results.length === 0 ? <EmptyState title="No matches yet" body="Add industry, technologies and stage to the project, or check back as new opportunities are discovered." />
            : (
              <div className="overflow-x-auto border-t border-ink">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="text-left">
                      {["Match", "Opportunity", "Eligibility", "Deadline", "Competition level", "Why it matches", "What is missing"].map((h) => (
                        <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {results.map(({ opportunity: o, match: m }) => {
                      const d = deadlineLabel(o.deadline);
                      return (
                        <tr key={o.id} className="border-b border-hair align-top transition-colors hover:bg-wash">
                          <td className="py-3 pr-4"><MatchBadge match={m} /></td>
                          <td className="py-3 pr-4">
                            <Link href={`/opportunities/${o.slug}`} className="font-medium underline-offset-4 hover:underline">{o.title}</Link>
                            <span className="block text-xs text-muted">{o.type}{o.is_demo ? " · Demo" : ""}</span>
                          </td>
                          <td className="py-3 pr-4"><EligibilityBadge value={m.eligibility} /></td>
                          <td className={cn("py-3 pr-4 text-xs", d.tone === "urgent" && "text-alert")}>{d.text}</td>
                          <td className="py-3 pr-4"><CompetitivenessBadge level={o.competitiveness_level} /></td>
                          <td className="py-3 pr-4 text-xs">{m.reasons.slice(0, 3).map((r) => <p key={r}>✓ {r}</p>)}</td>
                          <td className="py-3 pr-4 text-xs text-muted">
                            {[...m.warnings, ...m.missing_information].slice(0, 3).map((w) => <p key={w}>— {w}</p>)}
                            {!m.warnings.length && !m.missing_information.length && "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </div>
      )}
    </>
  );
}
