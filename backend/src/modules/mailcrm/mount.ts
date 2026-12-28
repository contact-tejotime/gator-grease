import express, {
  type Express,
  type Request,
  type RequestHandler,
} from "express";
import type { Pool } from "pg";
import type { AppContext } from "../../context.ts";
import { readSessionToken, siteOf } from "../../http/session-cookie.ts";
import { findSessionUser } from "../auth/sessions.ts";
import {
  mailcrmApiRouter,
  mailcrmPublicRouter,
  mailcrmRouter,
} from "./index.ts";
import { mailcrmCompanyId } from "./platform/company.ts";
import { useMailcrmPool } from "./platform/db.ts";
import { errorHandler } from "./platform/error-handler.ts";
import { Errors } from "./platform/errors.ts";

export type OfficeAdmin = { id: string; companyId: string };
/** Who is calling: an office admin, someone else who is logged in, or nobody. */
export type FindAdmin = (
  request: Request,
) => Promise<OfficeAdmin | "not-admin" | null>;

/**
 * The gate in front of every MailCRM address of the panel, before any body or data is read:
 * 401 without an admin-site login, 403 for anyone who is not an admin, 404 for another company.
 */
export function requireOfficeAdmin(findAdmin: FindAdmin): RequestHandler {
  return (request, response, next) => {
    void (async () => {
      const admin = await findAdmin(request);
      if (!admin) throw Errors.unauthenticated();
      if (admin === "not-admin") throw Errors.forbidden();
      if (admin.companyId !== (await mailcrmCompanyId()))
        throw Errors.notFound();
      request.admin = { id: admin.id };
      response.locals.userId = admin.id;
    })().then(() => next(), next);
  };
}

const signedInAdmin =
  (context: AppContext): FindAdmin =>
  async (request) => {
    const site = siteOf(request);
    const token = site && readSessionToken(request, site);
    const user =
      site && token ? await findSessionUser(context, site, token) : null;
    if (!user) return null;
    const allowed =
      user.site === "admin" && user.roles.includes("admin") && !user.readOnly;
    return allowed ? { id: user.id, companyId: user.companyId } : "not-admin";
  };

/** Logs the group, never the address: tracking and unsubscribe links hold secret tokens. */
const logAs =
  (name: string): RequestHandler =>
  (_request, response, next) => {
    response.locals.route = name;
    next();
  };

const notFound: RequestHandler = (_request, _response, next) =>
  next(Errors.notFound());

/**
 * MailCRM keeps its own routers, request checks and error format, so this runs before the API's
 * own JSON parser (200 kB) and routes. Call it from createApp before `express.json`.
 */
export function mountMailcrm(
  app: Express,
  context: AppContext,
  prefix: string,
): void {
  // Drizzle keeps the pool it was made with; its exported type leaves that out.
  useMailcrmPool((context.db as unknown as { $client: Pool }).$client);
  const json = express.json({ limit: "1mb" });
  app.use(
    `${prefix}/public/mailcrm`,
    logAs(`${prefix}/public/mailcrm/*`),
    mailcrmPublicRouter,
    notFound,
    errorHandler,
  );
  app.use(
    `${prefix}/mailcrm-api`,
    logAs(`${prefix}/mailcrm-api/*`),
    json,
    mailcrmApiRouter,
    notFound,
    errorHandler,
  );
  app.use(
    `${prefix}/mailcrm`,
    logAs(`${prefix}/mailcrm/*`),
    requireOfficeAdmin(signedInAdmin(context)),
    json,
    mailcrmRouter,
    notFound,
    errorHandler,
  );
}
