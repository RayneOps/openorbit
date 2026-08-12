"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { submitReport } from "@/lib/api";

const REASONS: { value: string; label: string }[] = [
  { value: "expired", label: "Expired" },
  { value: "scam_suspicious", label: "Scam / suspicious" },
  { value: "wrong_information", label: "Wrong information" },
  { value: "broken_link", label: "Broken application link" },
  { value: "incorrect_deadline", label: "Incorrect deadline" },
  { value: "duplicate", label: "Duplicate" },
  { value: "other", label: "Other" },
];

export function ReportButton({ opportunityId }: { opportunityId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0].value);
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");

  async function handleSubmit() {
    setStatus("submitting");
    try {
      await submitReport({ opportunityId, reason });
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 text-xs text-text-muted hover:text-danger"
      >
        <Flag size={12} /> Report an issue
      </button>
    );
  }

  if (status === "done") {
    return <p className="text-xs text-success">Thanks — this has been sent for review.</p>;
  }

  return (
    <div className="rounded-xl border border-border-subtle bg-background-elevated p-3">
      <p className="mb-2 text-xs font-medium text-text-secondary">What's wrong with this listing?</p>
      <select
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="mb-2 w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-primary"
      >
        {REASONS.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <Button size="sm" onClick={handleSubmit} disabled={status === "submitting"}>
          {status === "submitting" ? "Sending..." : "Submit report"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {status === "error" && <p className="mt-2 text-xs text-danger">Couldn't submit — try again.</p>}
    </div>
  );
}
