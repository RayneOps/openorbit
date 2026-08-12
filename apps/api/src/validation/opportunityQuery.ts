import { z } from "zod";
import {
  FEE_STATUSES,
  FUNDING_STATUSES,
  LOCATION_FORMATS,
  OPPORTUNITY_TYPES,
} from "@rayne/types";

/** Accepts either a single value or a comma-separated list from a query string. */
function csv<T extends readonly [string, ...string[]]>(values: T) {
  return z.preprocess((val) => {
    if (val == null) return undefined;
    const raw = Array.isArray(val) ? val.join(",") : String(val);
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, z.array(z.enum(values)).optional());
}

export const opportunitySearchQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  organizationSlug: z.string().trim().max(200).optional(),
  type: csv(OPPORTUNITY_TYPES),
  country: z.preprocess((val) => {
    if (val == null) return undefined;
    const raw = Array.isArray(val) ? val.join(",") : String(val);
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }, z.array(z.string()).optional()),
  format: csv(LOCATION_FORMATS),
  feeStatus: csv(FEE_STATUSES),
  fundingStatus: csv(FUNDING_STATUSES),
  travelCovered: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
  accommodationCovered: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
  closingSoon: z.preprocess((v) => v === "true" || v === true, z.boolean()).optional(),
  sort: z.enum(["relevance", "deadline", "newest", "score"]).optional().default("relevance"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(12),
});

export type OpportunitySearchQuery = z.infer<typeof opportunitySearchQuerySchema>;

export const reportBodySchema = z.object({
  opportunityId: z.string().min(1),
  reason: z.enum([
    "expired",
    "scam_suspicious",
    "wrong_information",
    "broken_link",
    "incorrect_deadline",
    "duplicate",
    "other",
  ]),
  message: z.string().trim().max(1000).optional(),
});
