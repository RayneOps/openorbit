import type { NextFunction, Request, Response } from "express";

/** Centralized error handler — never leak stack traces or internals to clients. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
) {
  console.error("[api] unhandled error:", err);
  if (res.headersSent) return;
  res.status(500).json({ error: "Internal server error" });
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Not found" });
}
