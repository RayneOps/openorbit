"use client";

import { OpportunityBrowser } from "@/components/OpportunityBrowser";
import { PageHeader } from "@/components/ui";
import { COMPETITION_TYPES } from "@/lib/constants";

export default function CompetitionsPage() {
  return (
    <>
      <PageHeader eyebrow="Competitions" title="Competition intelligence"
        description="Hackathons, pitch, innovation and startup competitions, business challenges and awards. Competitiveness is based on published evidence only; open any competition for previous winners and an AI analysis." />
      <OpportunityBrowser lockedTypes={COMPETITION_TYPES} />
    </>
  );
}
