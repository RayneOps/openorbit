"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Visual save toggle. Persistence to a real "My Opportunities" list requires
 * user accounts, which are architected (see packages/db → SavedOpportunity)
 * but not yet wired to auth — this component is local-only for now and is a
 * drop-in point for that API call once Phase 3 auth lands.
 */
export function SaveButton() {
  const [saved, setSaved] = useState(false);

  return (
    <Button
      variant={saved ? "secondary" : "outline"}
      size="md"
      onClick={() => setSaved((s) => !s)}
      aria-pressed={saved}
    >
      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
