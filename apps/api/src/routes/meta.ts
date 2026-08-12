import { Router } from "express";
import { prisma } from "../lib/prisma";
import { OPPORTUNITY_TYPES } from "@rayne/types";

/** Categories (opportunity types) and countries — used to power filter UIs. */
export const metaRouter = Router();

metaRouter.get("/categories", async (_req, res, next) => {
  try {
    const counts = await prisma.opportunity.groupBy({
      by: ["type"],
      _count: { _all: true },
    });
    const countMap = new Map(counts.map((c) => [c.type, c._count._all]));

    const categories = OPPORTUNITY_TYPES.map((type) => ({
      id: type,
      slug: type.toLowerCase().replace(/_/g, "-"),
      name: type
        .toLowerCase()
        .split("_")
        .map((w) => w[0]?.toUpperCase() + w.slice(1))
        .join(" "),
      opportunityCount: countMap.get(type) ?? 0,
    })).filter((c) => c.opportunityCount > 0);

    res.json(categories);
  } catch (err) {
    next(err);
  }
});

metaRouter.get("/countries", async (_req, res, next) => {
  try {
    const rows = await prisma.opportunity.groupBy({
      by: ["country"],
      where: { country: { not: null } },
      _count: { _all: true },
    });
    const countries = rows
      .filter((r) => r.country)
      .map((r) => ({ country: r.country as string, opportunityCount: r._count._all }))
      .sort((a, b) => a.country.localeCompare(b.country));
    res.json(countries);
  } catch (err) {
    next(err);
  }
});
