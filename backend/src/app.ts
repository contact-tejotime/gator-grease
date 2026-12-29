import express, { type Express } from "express";
import helmet from "helmet";
import { sql } from "drizzle-orm";
import type { AppContext } from "./context.ts";
import { describeError, errorHandler } from "./http/errors.ts";
import { mountRoutes } from "./http/mount.ts";
import type { Route } from "./http/route.ts";
import { notFound } from "./lib/errors.ts";
import { authRoutes } from "./modules/auth/routes.ts";
import { companyRoutes } from "./modules/company/routes.ts";
import { contractRoutes } from "./modules/contracts/routes.ts";
import { customerRoutes } from "./modules/customers/routes.ts";
import { dashboardRoutes } from "./modules/dashboard/routes.ts";
import { fileRoutes } from "./modules/files/routes.ts";
import { invoiceRoutes } from "./modules/invoices/routes.ts";
import { onlineRoutes } from "./modules/online/routes.ts";
import { mountStripeWebhook } from "./modules/online/webhook.ts";
import { portalRoutes } from "./modules/portal/routes.ts";
import { jobRoutes } from "./modules/jobs/routes.ts";
import { pricingRoutes } from "./modules/pricing/routes.ts";
import { quoteRoutes } from "./modules/quotes/routes.ts";
import { loadRoutes } from "./modules/loads/routes.ts";
import { reportRoutes } from "./modules/reports/routes.ts";
import { schedulingRoutes } from "./modules/scheduling/routes.ts";
import { searchRoutes } from "./modules/search/routes.ts";
import { staffRoutes } from "./modules/staff/routes.ts";
import { mountMailcrm } from "./modules/mailcrm/mount.ts";

export const API_PREFIX = "/api/v1";

/** Every route of the API. A new module adds its list here. */
export const routes: Route[] = [
  ...authRoutes,
  ...staffRoutes,
  ...fileRoutes,
  ...customerRoutes,
  ...searchRoutes,
  ...companyRoutes,
  ...pricingRoutes,
  ...jobRoutes,
  ...quoteRoutes,
  ...schedulingRoutes,
  ...contractRoutes,
  ...reportRoutes,
  ...loadRoutes,
  ...invoiceRoutes,
  ...onlineRoutes,
  ...portalRoutes,
  ...dashboardRoutes,
];

export function createApp(
  context: AppContext,
  routeList: readonly Route[] = routes,
): Express {
  const { config, logger } = context;
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  app.set("trust proxy", config.trustProxy);

  app.use(helmet());

  app.get("/healthz", async (_request, response) => {
    try {
      await Promise.all([
        context.db.execute(sql`select 1`),
        context.storage.check(),
      ]);
      response.json({ status: "ok" });
    } catch (error) {
      logger.error({ error: describeError(error) }, "health check failed");
      response.status(503).json({ status: "unavailable" });
    }
  });

  app.use((request, response, next) => {
    const started = performance.now();
    response.setHeader("Cache-Control", "no-store");
    response.on("finish", () => {
      logger.info(
        {
          method: request.method,
          route: (response.locals.route as string | undefined) ?? "unknown",
          status: response.statusCode,
          ms: Math.round(performance.now() - started),
          userId: response.locals.userId as string | undefined,
        },
        "request",
      );
    });
    next();
  });

  // Before the JSON parser: MailCRM reads larger bodies, and only after its own login check.
  mountMailcrm(app, context, API_PREFIX);
  // Also before it: Stripe signs the bytes, not what a parser makes of them.
  mountStripeWebhook(app, context, API_PREFIX);

  app.use(express.json({ limit: "200kb" }));
  mountRoutes(app, context, API_PREFIX, routeList);
  app.use(() => {
    throw notFound("This address does not exist.");
  });
  app.use(errorHandler(logger));
  return app;
}
