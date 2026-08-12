import { Flame, AlertTriangle, CircleCheck, CalendarX2, HelpCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getDeadlineUrgency } from "@/lib/format";

const ICONS = {
  expired: CalendarX2,
  urgent: Flame,
  soon: AlertTriangle,
  normal: CircleCheck,
  none: HelpCircle,
} as const;

const VARIANTS = {
  expired: "outline",
  urgent: "danger",
  soon: "warning",
  normal: "success",
  none: "outline",
} as const;

export function DeadlineBadge({ deadline }: { deadline: string | null }) {
  const urgency = getDeadlineUrgency(deadline);
  const Icon = ICONS[urgency.level];
  return (
    <Badge variant={VARIANTS[urgency.level]}>
      <Icon size={12} />
      {urgency.label}
    </Badge>
  );
}
