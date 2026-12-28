import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { env } from "./platform/env.ts";
import { AppError } from "./platform/errors.ts";

/**
 * MailCRM API (docs/mailcrm.md): cold email for the office — Quickly's feature set, re-implemented.
 * mount.ts puts it at `/api/v1/mailcrm` behind the one gate: a login on the admin site, the admin
 * role, and the company MailCRM belongs to.
 *
 * DTOs are camelCase; the admin panel's components/mailcrm/types.ts mirrors them by hand, so a shape change lands on both sides at once.
 *
 * Each area registers its routes from its own file (index.ts imports them in order). A static path
 * must be registered before a `/:id` sibling that would otherwise swallow it.
 */
export const mailcrmRouter = Router();

export const adminId = (req: Request) => req.admin!.id;

/** `development` unlocks Quickly's dev-only endpoints (simulated opens, validate queue, …). */
export function requireDevMode(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (env.MAILCRM_MODE !== "development")
    return next(new AppError(404, "NOT_FOUND", "Not found"));
  next();
}
