import type { Metadata } from "next";
import { brand } from "@rayne/config";
import { StaticPage } from "@/components/static-page";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <StaticPage title="Terms of Service">
      <p>
        Placeholder terms for development. {brand.name} is an information and discovery layer —
        applications happen on each organizer's official website, and we make no guarantee about
        outcomes or the accuracy of third-party listings beyond the verification status shown on
        each record. Replace this page with reviewed terms before launch.
      </p>
    </StaticPage>
  );
}
