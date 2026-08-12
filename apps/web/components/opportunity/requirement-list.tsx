import { Square, SquareCheckBig } from "lucide-react";
import type { RequiredMaterial } from "@rayne/types";

export function RequirementList({ materials }: { materials: RequiredMaterial[] }) {
  if (!materials.length) {
    return <p className="text-sm text-text-muted">No specific materials confirmed yet.</p>;
  }

  return (
    <ul className="space-y-2">
      {materials.map((m) => (
        <li key={m.label} className="flex items-center gap-2 text-sm text-text-secondary">
          {m.required ? (
            <SquareCheckBig size={16} className="text-primary" />
          ) : (
            <Square size={16} className="text-text-muted" />
          )}
          {m.label}
          {!m.required && <span className="text-xs text-text-muted">(optional)</span>}
        </li>
      ))}
    </ul>
  );
}
