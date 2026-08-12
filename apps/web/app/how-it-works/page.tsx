import type { Metadata } from "next";
import { StaticPage } from "@/components/static-page";

export const metadata: Metadata = { title: "How it works" };

const STEPS = [
  { title: "Search or browse", body: "Use natural search terms or filters — type, location, funding, deadline." },
  { title: "Compare", body: "See fee, funding, coverage and eligibility side by side on every card." },
  { title: "Understand eligibility", body: "Structured eligibility facets — age, nationality, education, team size." },
  { title: "Check what's covered", body: "Travel, accommodation, meals and more, each marked Covered, Not covered, or Unknown." },
  { title: "Save & track", body: "Save opportunities and track your application status (coming with accounts)." },
  { title: "Apply on the official site", body: "We never intercept applications — you always apply directly with the organizer." },
];

export default function HowItWorksPage() {
  return (
    <StaticPage title="How it works">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {STEPS.map((step, i) => (
          <div key={step.title} className="rounded-xl border border-border-subtle bg-background-elevated p-4">
            <span className="text-xs font-semibold text-primary">Step {i + 1}</span>
            <h3 className="mt-1 font-semibold text-text-primary">{step.title}</h3>
            <p className="mt-1 text-sm text-text-secondary">{step.body}</p>
          </div>
        ))}
      </div>
    </StaticPage>
  );
}
