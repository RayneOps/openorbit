"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AdminOpportunityPanel } from "@/components/AdminOpportunityPanel";
import { AnalysisView } from "@/components/AnalysisView";
import { CompetitivenessBadge, DemoBadge, EligibilityBadge, MatchBadge } from "@/components/badges";
import { useUser } from "@/components/UserProvider";
import { ConfigNotice, EmptyState, ErrorNotice, Skeleton, Spinner, Toast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { APPLICATION_STATUSES } from "@/lib/constants";
import { cn, deadlineLabel, feeLabel, formatDate, scopeLabel } from "@/lib/format";
import { useSaved } from "@/lib/hooks";
import { getSupabase } from "@/lib/supabase/client";
import type { AdvisorAnalysis, Application, MatchResult, Opportunity, PreviousWinner, Project } from "@/lib/types";

function Row({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-4 border-b border-hair py-3 text-sm sm:grid-cols-[180px_1fr]">
      <dt className="eyebrow pt-0.5">{label}</dt>
      <dd className={cn(muted && "text-faint")}>{children}</dd>
    </div>
  );
}

function List({ items, empty = "Not stated" }: { items: string[] | null | undefined; empty?: string }) {
  if (!items?.length) return <span className="text-faint">{empty}</span>;
  return <ul className="list-disc space-y-1 pl-4 marker:text-faint">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}

function MatchPanel({ title, match, loading }: { title: string; match: MatchResult | null; loading: boolean }) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-4">
        <p className="eyebrow text-ink">{title}</p>
        {match && <EligibilityBadge value={match.eligibility} />}
      </div>
      {loading ? <Skeleton className="mt-4 h-24" /> : !match ? (
        <p className="mt-3 text-sm text-muted">Match unavailable.</p>
      ) : (
        <>
          <div className="mt-3"><MatchBadge match={match} size="lg" /></div>
          <p className="text-[11px] text-faint">Alignment — not a probability of winning</p>
          <ul className="mt-4 space-y-1.5 text-sm">
            {match.reasons.map((r) => <li key={r} className="flex gap-2"><span className="text-signal">✓</span>{r}</li>)}
            {match.warnings.map((w) => <li key={w} className="flex gap-2 text-alert"><span>!</span>{w}</li>)}
          </ul>
          {match.missing_information.length > 0 && (
            <div className="mt-4 border-t border-hair pt-3 text-xs text-muted">
              <p className="mb-1 font-medium text-ink">Missing from your profile</p>
              {match.missing_information.join(" · ")}
              <Link href="/profile" className="ml-1 underline underline-offset-4">Update</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function OpportunityPage() {
  const { slug } = useParams<{ slug: string }>();
  const { isAdmin, userId } = useUser();
  const { saved, toggle } = useSaved();
  const [opp, setOpp] = useState<Opportunity | null | undefined>(undefined);
  const [winners, setWinners] = useState<PreviousWinner[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string>("");
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [projectMatch, setProjectMatch] = useState<MatchResult | null>(null);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState<ApiError | null>(null);
  const [application, setApplication] = useState<Application | null>(null);
  const [analysis, setAnalysis] = useState<{ mode: string; summary: string; data: AdvisorAnalysis | null } | null>(null);
  const [analysing, setAnalysing] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<ApiError | null>(null);
  const [report, setReport] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.from("opportunities").select("*").eq("slug", slug).maybeSingle().then(async ({ data }) => {
      setOpp((data as Opportunity) ?? null);
      if (!data) return;
      const [w, p, a] = await Promise.all([
        sb.from("previous_winners").select("*").eq("opportunity_id", data.id).order("year", { ascending: false }),
        sb.from("projects").select("*").order("updated_at", { ascending: false }),
        sb.from("applications").select("*").eq("opportunity_id", data.id).maybeSingle(),
      ]);
      setWinners((w.data as PreviousWinner[]) ?? []);
      setProjects((p.data as Project[]) ?? []);
      if (p.data?.length) setProjectId(p.data[0].id);
      setApplication((a.data as Application) ?? null);
    });
  }, [slug]);

  const loadMatches = useCallback(async (oppId: string, pid: string) => {
    setMatchLoading(true);
    try {
      const mine = await api<{ matches: Record<string, MatchResult> }>("/match/batch", { method: "POST", body: JSON.stringify({ opportunity_ids: [oppId] }) });
      setMatch(mine.matches[oppId] ?? null);
      if (pid) {
        const proj = await api<{ matches: Record<string, MatchResult> }>("/match/batch", { method: "POST", body: JSON.stringify({ opportunity_ids: [oppId], project_id: pid }) });
        setProjectMatch(proj.matches[oppId] ?? null);
      } else setProjectMatch(null);
    } catch (e) {
      setMatchError(e as ApiError);
    } finally {
      setMatchLoading(false);
    }
  }, []);

  useEffect(() => { if (opp) loadMatches(opp.id, projectId); }, [opp, projectId, loadMatches]);

  const setStatus = async (status: string) => {
    if (!opp) return;
    const sb = getSupabase();
    if (!status) {
      await sb.from("applications").delete().eq("opportunity_id", opp.id).eq("user_id", userId);
      setApplication(null);
      return;
    }
    const { data } = await sb.from("applications").upsert({
      user_id: userId, opportunity_id: opp.id, status, project_id: projectId || null,
      applied_at: status === "Applied" ? new Date().toISOString() : application?.applied_at ?? null,
    }, { onConflict: "user_id,opportunity_id" }).select().single();
    setApplication(data as Application);
    setToast(`Tracking as “${status}”`);
  };

  const analyse = async (mode: "competition" | "winners" | "prepare") => {
    if (!opp) return;
    setAnalysing(mode);
    setAnalysisError(null);
    try {
      const r = await api<{ reply: string; analysis: AdvisorAnalysis | null }>("/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: `Analyse ${opp.title}`, mode, opportunity_id: opp.id, project_id: projectId || null }),
      });
      setAnalysis({ mode, summary: r.reply, data: r.analysis });
    } catch (e) {
      setAnalysisError(e as ApiError);
    } finally {
      setAnalysing(null);
    }
  };

  const submitReport = async () => {
    if (!opp || report.trim().length < 5) return;
    await getSupabase().from("opportunity_reports").insert({ opportunity_id: opp.id, user_id: userId, message: report.trim() });
    setReport("");
    setReportOpen(false);
    setToast("Thanks — an admin will review it.");
  };

  if (opp === undefined) {
    return <div className="space-y-4"><Skeleton className="h-4 w-40" /><Skeleton className="h-14 w-3/4" /><Skeleton className="h-64" /></div>;
  }
  if (opp === null) {
    return <EmptyState title="Opportunity not found" body="It may have been removed or merged." action={<Link href="/discover" className="btn-primary btn-sm">Back to Discover</Link>} />;
  }

  const d = deadlineLabel(opp.deadline);
  const project = projects.find((p) => p.id === projectId);

  return (
    <article className="space-y-10">
      <header className="border-b border-ink pb-8 animate-fade-up">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link href={`/discover?type=${encodeURIComponent(opp.type)}`} className="chip-ink">{opp.type}</Link>
          <span className="chip">{scopeLabel(opp)}</span>
          {opp.format && <span className="chip">{opp.format}</span>}
          {opp.status === "expired" && <span className="chip border-alert text-alert">Closed</span>}
          {opp.status !== "published" && opp.status !== "expired" && <span className="chip border-ink">Status: {opp.status}</span>}
          {opp.is_demo && <DemoBadge />}
        </div>
        <h1 className="display text-4xl leading-[1.02] sm:text-6xl">{opp.title}</h1>
        {opp.organizer && (
          <p className="mt-3 text-muted">
            by {opp.organizer_url ? <a href={opp.organizer_url} target="_blank" rel="noopener noreferrer nofollow" className="text-ink underline underline-offset-4">{opp.organizer}</a> : opp.organizer}
          </p>
        )}
        <div className="mt-8 grid grid-cols-2 gap-px border border-ink bg-ink sm:grid-cols-4">
          {[
            ["Deadline", <span key="d" className={cn(d.tone === "urgent" && "text-alert")}>{d.text}</span>],
            ["Prize", opp.prize ?? <span key="p" className="text-faint">Not stated</span>],
            ["Funding", opp.funding ?? <span key="f" className="text-faint">Not stated</span>],
            ["Application fee", feeLabel(opp.application_fee, opp.currency)],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-paper p-4">
              <p className="eyebrow mb-1">{label}</p>
              <p className="text-sm font-medium">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {opp.application_url && (
            <a href={opp.application_url} target="_blank" rel="noopener noreferrer nofollow" className="btn-primary">Apply on official site ↗</a>
          )}
          {opp.official_url && opp.official_url !== opp.application_url && (
            <a href={opp.official_url} target="_blank" rel="noopener noreferrer nofollow" className="btn-secondary">Official page ↗</a>
          )}
          <button className={saved.has(opp.id) ? "btn-secondary" : "btn-ghost"} onClick={() => toggle(opp.id)}>
            {saved.has(opp.id) ? "Saved" : "Save"}
          </button>
          <select className="h-10 border border-ink bg-paper px-3 text-sm" value={application?.status ?? ""}
            onChange={(e) => setStatus(e.target.value)} aria-label="Application status">
            <option value="">Track application…</option>
            {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </header>

      <div className="grid gap-10 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-10">
          {(opp.short_description || opp.description) && (
            <section className="animate-fade-up">
              <p className="text-lg leading-relaxed">{opp.short_description}</p>
              {opp.description && opp.description !== opp.short_description && (
                <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted">{opp.description}</p>
              )}
            </section>
          )}

          <section>
            <h2 className="eyebrow mb-2 text-ink">Details</h2>
            <dl className="border-t border-ink">
              <Row label="Type">{opp.type}{opp.subtype ? ` — ${opp.subtype}` : ""}</Row>
              <Row label="Geographic scope">{scopeLabel(opp)}{opp.location ? ` · ${opp.location}` : ""}</Row>
              <Row label="Format" muted={!opp.format}>{opp.format ?? "Not stated"}</Row>
              <Row label="Deadline">{opp.deadline ? formatDate(opp.deadline, { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "Not stated"}
                {opp.deadline_text && <span className="block text-xs text-muted">As published: “{opp.deadline_text}”</span>}</Row>
              {(opp.start_date || opp.end_date) && <Row label="Dates">{formatDate(opp.start_date)} – {formatDate(opp.end_date)}</Row>}
              <Row label="Eligibility"><List items={opp.eligibility} /></Row>
              {opp.age_requirement && <Row label="Age">{opp.age_requirement}</Row>}
              {opp.education_requirement && <Row label="Education">{opp.education_requirement}</Row>}
              {opp.nationality_requirement && <Row label="Nationality">{opp.nationality_requirement}</Row>}
              {opp.experience_requirement && <Row label="Experience">{opp.experience_requirement}</Row>}
              {opp.team_requirement && <Row label="Team">{opp.team_requirement}</Row>}
              <Row label="Requirements"><List items={opp.requirements} /></Row>
              <Row label="Application process" muted={!opp.application_process}>{opp.application_process ?? "Not stated"}</Row>
              {opp.benefits.length > 0 && <Row label="Benefits"><List items={opp.benefits} /></Row>}
              <Row label="Technology / industry" muted={!opp.technologies.length && !opp.industry.length}>
                {[...opp.industry, ...opp.technologies, ...opp.themes].length
                  ? <div className="flex flex-wrap gap-1.5">{[...opp.industry, ...opp.technologies, ...opp.themes].map((t) => <span key={t} className="chip">{t}</span>)}</div>
                  : "Not stated"}
              </Row>
            </dl>
          </section>

          <section>
            <h2 className="eyebrow mb-2 text-ink">Competition history & competitiveness</h2>
            <dl className="border-t border-ink">
              <Row label="Competitiveness"><CompetitivenessBadge level={opp.competitiveness_level} />
                {opp.competitiveness_reasons.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted">{opp.competitiveness_reasons.map((r) => <li key={r}>— {r}</li>)}</ul>}
              </Row>
              {opp.competition_edition && <Row label="Edition">{opp.competition_edition}</Row>}
              {opp.first_edition_year && <Row label="Running since">{opp.first_edition_year}</Row>}
              <Row label="Published numbers" muted={!opp.published_applicant_count && !opp.published_finalist_count && !opp.published_winner_count}>
                {opp.published_applicant_count || opp.published_finalist_count || opp.published_winner_count
                  ? [opp.published_applicant_count && `${opp.published_applicant_count.toLocaleString()} applicants`,
                    opp.published_finalist_count && `${opp.published_finalist_count.toLocaleString()} finalists`,
                    opp.published_winner_count && `${opp.published_winner_count.toLocaleString()} winners`].filter(Boolean).join(" · ")
                  : "Not published by the organizer"}
              </Row>
              {opp.selection_stages.length > 0 && <Row label="Selection stages"><List items={opp.selection_stages} /></Row>}
              {opp.judging_criteria.length > 0 && <Row label="Judging criteria"><List items={opp.judging_criteria} /></Row>}
            </dl>
          </section>

          <section>
            <h2 className="eyebrow mb-3 text-ink">Previous winners</h2>
            {winners.length === 0 ? (
              <p className="border-t border-ink pt-3 text-sm text-muted">
                {opp.previous_winner_information ?? "No previous winners have been documented for this opportunity."}
              </p>
            ) : (
              <div className="overflow-x-auto border-t border-ink">
                <table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="text-left">
                    {["Year", "Winner", "Project", "Industry", "Prize"].map((h) => <th key={h} className="eyebrow border-b border-hair py-2 pr-4 font-medium">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {winners.map((w) => (
                      <tr key={w.id} className="border-b border-hair align-top">
                        <td className="py-2.5 pr-4 font-mono text-xs">{w.year ?? w.edition ?? "—"}</td>
                        <td className="py-2.5 pr-4">{w.winner_url ? <a href={w.winner_url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{w.winner_name ?? w.organization}</a> : (w.winner_name ?? w.organization ?? "—")}
                          {w.winner_country && <span className="block text-xs text-muted">{w.winner_country}</span>}</td>
                        <td className="py-2.5 pr-4">{w.project_name ?? "—"}{w.project_description && <span className="block text-xs text-muted line-clamp-2">{w.project_description}</span>}</td>
                        <td className="py-2.5 pr-4 text-xs">{w.industry.join(", ") || "—"}</td>
                        <td className="py-2.5 pr-4 text-xs">{w.prize ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-faint">Extracted from the organizer&apos;s published pages{winners.some((w) => !w.verified) ? "; not all entries are admin-verified" : ""}.</p>
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="eyebrow text-ink">AI Advisor analysis</h2>
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary btn-sm" disabled={!!analysing} onClick={() => analyse("competition")}>{analysing === "competition" ? <Spinner /> : "Analyse opportunity"}</button>
                <button className="btn-secondary btn-sm" disabled={!!analysing || !winners.length || !project} onClick={() => analyse("winners")}
                  title={!winners.length ? "No documented winners" : !project ? "Create a project first" : ""}>{analysing === "winners" ? <Spinner /> : "Compare with winners"}</button>
                <button className="btn-secondary btn-sm" disabled={!!analysing} onClick={() => analyse("prepare")}>{analysing === "prepare" ? <Spinner /> : "Application checklist"}</button>
              </div>
            </div>
            {analysisError && (analysisError.notConfigured || analysisError.unreachable
              ? <ConfigNotice service="AI Advisor" detail="AI analysis runs on the backend with Gemini, which is not reachable or not configured." />
              : <ErrorNotice message={analysisError.message} />)}
            {analysis ? <AnalysisView summary={analysis.summary} analysis={analysis.data} /> : !analysisError && (
              <p className="border-t border-ink pt-3 text-sm text-muted">Get an explanation of eligibility, structure and judging criteria grounded in this record{project ? ` and your project “${project.name}”` : ""}.</p>
            )}
          </section>

          <section className="border-t border-ink pt-6 text-xs text-muted">
            <p>Source: {opp.source_url ? <a href={opp.source_url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{opp.source_name ?? opp.source_url}</a> : "—"}</p>
            <p className="mt-1">First discovered {formatDate(opp.first_discovered_at)} · Last verified {opp.last_verified_at ? formatDate(opp.last_verified_at) : "never"} · Last updated {formatDate(opp.last_updated_at)}</p>
            {!reportOpen ? (
              <button className="mt-3 underline underline-offset-4 hover:text-ink" onClick={() => setReportOpen(true)}>Report outdated information</button>
            ) : (
              <div className="mt-3 max-w-lg space-y-2 animate-fade-up">
                <textarea className="field-area" rows={3} placeholder="What's wrong or out of date?" value={report} onChange={(e) => setReport(e.target.value)} />
                <div className="flex gap-2">
                  <button className="btn-primary btn-sm" onClick={submitReport} disabled={report.trim().length < 5}>Send report</button>
                  <button className="btn-ghost btn-sm" onClick={() => setReportOpen(false)}>Cancel</button>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-8 lg:self-start">
          {matchError && (matchError.notConfigured || matchError.unreachable)
            ? <ConfigNotice service="Matching engine" detail="Match explanations come from the OpenOrbit backend, which is not reachable." />
            : <MatchPanel title="Why it matches me" match={match} loading={matchLoading} />}
          {projects.length > 0 ? (
            <div className="space-y-2">
              <select className="field" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
                {projects.map((p) => <option key={p.id} value={p.id}>Project: {p.name}</option>)}
              </select>
              {!matchError && <MatchPanel title="Why it matches my project" match={projectMatch} loading={matchLoading} />}
            </div>
          ) : (
            <div className="card p-5 text-sm">
              <p className="eyebrow mb-2 text-ink">Why it matches my project</p>
              <p className="text-muted">Add a project to see project-level fit.</p>
              <Link href="/projects/new" className="btn-secondary btn-sm mt-3">Add project</Link>
            </div>
          )}
          {isAdmin && <AdminOpportunityPanel opportunity={opp} onChange={setOpp} />}
        </aside>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </article>
  );
}
