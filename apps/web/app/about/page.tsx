import type { Metadata } from "next";
import { brand } from "@rayne/config";
import { StaticPage } from "@/components/static-page";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <StaticPage title={`About ${brand.name}`}>
      <p>
        {brand.name} is an opportunity intelligence platform. Instead of listing fellowships,
        hackathons, grants and scholarships as bare links, we turn each one into a structured,
        decision-ready profile — eligibility, cost, funding, what's actually covered, and where
        the information came from.
      </p>
      <h2>What we don't do</h2>
      <p>
        We don't guess. If a source doesn't confirm a detail — say, whether travel is covered —
        we show "Not specified," never a fabricated "Yes" or "No." Accuracy comes before
        completeness.
      </p>
      <h2>Where the data comes from</h2>
      <p>
        Every opportunity links back to its official source. We prioritize official organizer
        pages, universities, governments and reputable NGOs — see each opportunity's "Source &
        evidence" section for details.
      </p>
    </StaticPage>
  );
}
