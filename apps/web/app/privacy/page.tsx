import type { Metadata } from "next";
import { brand } from "@rayne/config";
import { StaticPage } from "@/components/static-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <StaticPage title="Privacy Policy">
      <p>
        Placeholder policy for development. {brand.name} does not yet collect account data in this
        build — no login exists. Replace this page with a reviewed policy before handling real user
        data (see ARCHITECTURE.md, Phase 3 — authentication).
      </p>
      <h2>Analytics</h2>
      <p>
        Anonymous, aggregate search and view analytics are planned (see project spec §45) but are
        not implemented in this build.
      </p>
    </StaticPage>
  );
}
