import { CheckCircle2, AlertCircle, XCircle, Clock, ShieldQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { VerificationStatus } from "@rayne/types";

const CONFIG: Record<
  VerificationStatus,
  { label: string; icon: typeof CheckCircle2; variant: "success" | "warning" | "danger" | "outline" }
> = {
  VERIFIED: { label: "Official source verified", icon: CheckCircle2, variant: "success" },
  PARTIALLY_VERIFIED: { label: "Partially verified", icon: ShieldQuestion, variant: "warning" },
  NEEDS_REVIEW: { label: "Needs verification", icon: AlertCircle, variant: "warning" },
  EXPIRED: { label: "Expired", icon: Clock, variant: "outline" },
  REJECTED: { label: "Verification failed", icon: XCircle, variant: "danger" },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const { label, icon: Icon, variant } = CONFIG[status];
  return (
    <Badge variant={variant}>
      <Icon size={12} />
      {label}
    </Badge>
  );
}
