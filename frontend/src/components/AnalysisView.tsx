import type { AdvisorAnalysis } from "@/lib/types";

function Block({ title, items, tone }: { title: string; items?: string[] | null; tone?: "ai" | "warn" }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="eyebrow mb-1.5 text-ink">{title}</p>
      <ul className={`space-y-1 text-sm ${tone === "ai" ? "border-l-2 border-dashed border-neutral-300 pl-3 italic text-muted" : ""} ${tone === "warn" ? "text-alert" : ""}`}>
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}

/** Renders advisor analysis, visually separating documented facts from AI interpretation. */
export function AnalysisView({ summary, analysis }: { summary: string; analysis: AdvisorAnalysis | null }) {
  return (
    <div className="space-y-5 border-t border-ink pt-4 animate-fade-up">
      <p className="text-sm leading-relaxed">{summary}</p>
      {analysis && (
        <div className="grid gap-5 sm:grid-cols-2">
          {analysis.eligibility_assessment && (
            <div className="sm:col-span-2">
              <p className="eyebrow mb-1.5 text-ink">Eligibility</p>
              <p className="text-sm">{analysis.eligibility_assessment}</p>
            </div>
          )}
          <Block title="Key requirements" items={analysis.key_requirements} />
          <Block title="Judging criteria" items={analysis.judging_criteria} />
          {analysis.competition_structure && (
            <div><p className="eyebrow mb-1.5 text-ink">Structure</p><p className="text-sm">{analysis.competition_structure}</p></div>
          )}
          {analysis.documented_similarities && analysis.documented_similarities.length > 0 && (
            <div className="sm:col-span-2">
              <p className="eyebrow mb-1.5 text-ink">Documented similarity</p>
              <ul className="space-y-2 text-sm">
                {analysis.documented_similarities.map((s) => (
                  <li key={s.point} className="border-l-2 border-ink pl-3">{s.point}{s.evidence && <span className="block text-xs text-muted">Evidence: {s.evidence}</span>}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="sm:col-span-2"><Block title="AI interpretation" items={analysis.ai_interpretation} tone="ai" /></div>
          <Block title="Missing requirements" items={analysis.missing_requirements} tone="warn" />
          <Block title="Not stated in the source" items={analysis.missing_information} />
          <Block title="Documents" items={analysis.documents} />
          <Block title="Steps" items={analysis.steps} />
          <Block title="Key dates" items={analysis.key_dates} />
          <Block title="Project description tips" items={analysis.project_description_tips} />
          <Block title="Open questions to confirm" items={analysis.open_questions} />
          <div className="sm:col-span-2"><Block title="Caveats" items={analysis.caveats} /></div>
        </div>
      )}
    </div>
  );
}
