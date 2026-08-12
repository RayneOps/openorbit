import { ExternalLink, Trophy } from "lucide-react";
import type { WinnerSummary } from "@rayne/types";
import { Card } from "@/components/ui/card";

export function WinnerCard({ winner }: { winner: WinnerSummary }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning">
          <Trophy size={13} /> {winner.year} Winner
        </span>
        {winner.country && <span className="text-xs text-text-muted">{winner.country}</span>}
      </div>
      <p className="mt-2 text-sm font-semibold text-text-primary">{winner.winnerName}</p>
      {winner.team && <p className="text-xs text-text-muted">{winner.team}</p>}
      {winner.project && <p className="mt-1 text-sm text-accent">{winner.project}</p>}
      {winner.projectDescription && (
        <p className="mt-1 text-sm text-text-secondary">{winner.projectDescription}</p>
      )}
      {winner.prize && <p className="mt-2 text-sm font-medium text-success">{winner.prize}</p>}
      {winner.sourceUrl && (
        <a
          href={winner.sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-2 flex items-center gap-1 text-xs text-primary hover:text-primary-hover"
        >
          Official announcement <ExternalLink size={11} />
        </a>
      )}
    </Card>
  );
}
