import { Router } from "express";
import { prisma } from "../lib/prisma";
import type { OrganizationSummary } from "@rayne/types";

export const organizationsRouter = Router();

organizationsRouter.get("/", async (_req, res, next) => {
  try {
    const orgs = await prisma.organization.findMany({
      include: { _count: { select: { opportunities: true } } },
      orderBy: { name: "asc" },
    });

    const verifiedCounts = await prisma.opportunity.groupBy({
      by: ["organizationId"],
      where: { verificationStatus: "VERIFIED" },
      _count: { _all: true },
    });
    const verifiedMap = new Map(verifiedCounts.map((v) => [v.organizationId, v._count._all]));

    const result: OrganizationSummary[] = orgs.map((o) => ({
      id: o.id,
      slug: o.slug,
      name: o.name,
      type: o.type,
      logoUrl: o.logoUrl,
      website: o.website,
      opportunityCount: o._count.opportunities,
      verifiedOpportunityCount: verifiedMap.get(o.id) ?? 0,
    }));

    res.json(result);
  } catch (err) {
    next(err);
  }
});

organizationsRouter.get("/:slug", async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({
      where: { slug: req.params.slug },
      include: { _count: { select: { opportunities: true } } },
    });
    if (!org) return res.status(404).json({ error: "Organization not found" });

    const verifiedCount = await prisma.opportunity.count({
      where: { organizationId: org.id, verificationStatus: "VERIFIED" },
    });

    const result: OrganizationSummary = {
      id: org.id,
      slug: org.slug,
      name: org.name,
      type: org.type,
      logoUrl: org.logoUrl,
      website: org.website,
      opportunityCount: org._count.opportunities,
      verifiedOpportunityCount: verifiedCount,
    };

    res.json({ organization: { ...result, description: org.description, verified: org.verified } });
  } catch (err) {
    next(err);
  }
});
