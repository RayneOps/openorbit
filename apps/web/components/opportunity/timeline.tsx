import type { TimelineEvent } from "@rayne/types";
import { formatDate } from "@/lib/format";

export function Timeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) {
    return <p className="text-sm text-text-muted">Timeline not yet available.</p>;
  }

  return (
    <ol className="relative ml-2 space-y-6 border-l border-border-subtle pl-6">
      {events.map((event, i) => (
        <li key={`${event.label}-${i}`} className="relative">
          <span className="absolute -left-[1.65rem] top-1 h-2.5 w-2.5 rounded-full border-2 border-primary bg-background" />
          <p className="text-sm font-medium text-text-primary">{event.label}</p>
          <p className="text-xs text-text-muted">
            {formatDate(event.date)}
            {event.isEstimate && " (estimated)"}
          </p>
        </li>
      ))}
    </ol>
  );
}
