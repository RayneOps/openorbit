import { Badge } from "@/components/ui/badge";
import type { FeeStatus, FundingStatus } from "@rayne/types";

const FUNDING_LABEL: Record<FundingStatus, string> = {
  FULLY_FUNDED: "Fully funded",
  PARTIALLY_FUNDED: "Partially funded",
  SELF_FUNDED: "Self-funded",
  UNKNOWN: "Funding not specified",
};

const FUNDING_VARIANT: Record<FundingStatus, "success" | "info" | "outline"> = {
  FULLY_FUNDED: "success",
  PARTIALLY_FUNDED: "info",
  SELF_FUNDED: "outline",
  UNKNOWN: "outline",
};

export function FundingBadge({ status }: { status: FundingStatus }) {
  return <Badge variant={FUNDING_VARIANT[status]}>{FUNDING_LABEL[status]}</Badge>;
}

const FEE_LABEL: Record<FeeStatus, string> = {
  FREE: "Free to apply",
  PAID: "Paid application",
  CONDITIONAL: "Fee may apply",
  UNKNOWN: "Fee not specified",
};

const FEE_VARIANT: Record<FeeStatus, "success" | "warning" | "outline"> = {
  FREE: "success",
  PAID: "warning",
  CONDITIONAL: "warning",
  UNKNOWN: "outline",
};

export function FeeBadge({ status }: { status: FeeStatus }) {
  return <Badge variant={FEE_VARIANT[status]}>{FEE_LABEL[status]}</Badge>;
}
