import { Router } from "express";
import { prisma } from "../lib/prisma";
import { reportBodySchema } from "../validation/opportunityQuery";

export const reportsRouter = Router();

reportsRouter.post("/", async (req, res, next) => {
  try {
    const parsed = reportBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid report", details: parsed.error.flatten() });
    }

    const opportunity = await prisma.opportunity.findUnique({
      where: { id: parsed.data.opportunityId },
      select: { id: true },
    });
    if (!opportunity) {
      return res.status(404).json({ error: "Opportunity not found" });
    }

    const report = await prisma.report.create({
      data: {
        opportunityId: parsed.data.opportunityId,
        reason: parsed.data.reason,
        message: parsed.data.message,
      },
    });

    res.status(201).json({ id: report.id, status: report.status });
  } catch (err) {
    next(err);
  }
});
