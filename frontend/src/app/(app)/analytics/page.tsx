"use client";

import { EmptyState, PageHeader } from "@/components/ui";

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analytics"
        title="Analytics"
        description="Application outcomes, match rates, agent task performance, and opportunity discovery trends across your workspaces."
      />
      <EmptyState
        title="Analytics coming soon"
        body="Analytics will show your application outcomes, discovery trends, agent performance, and AI token usage. This feature is being built as applications accumulate data."
      />
    </div>
  );
}
