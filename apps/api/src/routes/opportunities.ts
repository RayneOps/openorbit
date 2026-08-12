import { Router } from "express";
import {
  getOpportunityBySlug,
  listFeaturedSections,
  searchOpportunities,
} from "../services/opportunityService";
import { opportunitySearchQuerySchema } from "../validation/opportunityQuery";

export const opportunitiesRouter = Router();

opportunitiesRouter.get("/", async (req, res, next) => {
  try {
    const parsed = opportunitySearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    }
    const result = await searchOpportunities(parsed.data);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.get("/sections/home", async (_req, res, next) => {
  try {
    const sections = await listFeaturedSections();
    res.json(sections);
  } catch (err) {
    next(err);
  }
});

opportunitiesRouter.get("/:slug", async (req, res, next) => {
  try {
    const opportunity = await getOpportunityBySlug(req.params.slug);
    if (!opportunity) {
      return res.status(404).json({ error: "Opportunity not found" });
    }
    res.json(opportunity);
  } catch (err) {
    next(err);
  }
});
