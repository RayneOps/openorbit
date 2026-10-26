"use client";

import { EmptyState, PageHeader } from "@/components/ui";

export default function VaultPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Knowledge Vault"
        title="Knowledge Vault"
        description="Documents, approved facts, previous application answers, and memory records across all your workspaces. Everything agents know about you is stored here — reviewable, editable, and deletable."
      />
      <EmptyState
        title="Knowledge Vault"
        body="The Knowledge Vault stores approved facts, documents, and previous application answers that agents use when preparing applications. This feature is being built in Phase 3."
      />
    </div>
  );
}
