import { cn } from "@/lib/utils";

export function OpportunityScore({
  score,
  size = "md",
}: {
  score: number | null;
  size?: "sm" | "md" | "lg";
}) {
  if (score == null) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-text-muted">
        <span className="inline-block h-2 w-2 rounded-full bg-text-muted/50" />
        Score not yet available
      </div>
    );
  }

  const color = score >= 80 ? "text-success" : score >= 55 ? "text-warning" : "text-text-secondary";
  const dims = size === "lg" ? "h-16 w-16 text-lg" : size === "sm" ? "h-9 w-9 text-xs" : "h-11 w-11 text-sm";

  return (
    <div
      className={cn(
        "flex flex-shrink-0 items-center justify-center rounded-full border-2 border-current font-semibold",
        dims,
        color,
      )}
      title={`Opportunity score: ${score}/100`}
    >
      {score}
    </div>
  );
}
