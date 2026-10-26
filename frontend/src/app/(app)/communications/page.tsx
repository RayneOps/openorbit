"use client";

import { EmptyState, PageHeader } from "@/components/ui";

export default function CommunicationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communications"
        title="Communications"
        description="Draft and track correspondence with opportunity organizers. The Email Agent can draft clarification emails, follow-ups, and detect status updates — all requiring your explicit approval before sending."
      />
      <EmptyState
        title="No communications yet"
        body="Connect an email provider to enable the Email Agent. It will draft organizer emails, follow-ups, and detect incoming application status updates. No messages are sent without your approval. This feature is being built in Phase 4."
      />
    </div>
  );
}
