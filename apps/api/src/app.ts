import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { metaRouter } from "./routes/meta";
import { opportunitiesRouter } from "./routes/opportunities";
import { organizationsRouter } from "./routes/organizations";
import { reportsRouter } from "./routes/reports";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: (process.env.CORS_ORIGIN ?? "http://localhost:3000").split(","),
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  // General API rate limit; search/report endpoints are the ones most
  // worth protecting from abuse per the project's security requirements.
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api", apiLimiter);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  });

  app.use("/api/opportunities", opportunitiesRouter);
  app.use("/api/organizations", organizationsRouter);
  app.use("/api", metaRouter);
  app.use("/api/reports", reportsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
