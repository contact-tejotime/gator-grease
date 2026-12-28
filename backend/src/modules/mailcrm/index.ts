/**
 * MailCRM (docs/mailcrm.md). Each area's routes file adds its routes to the one `mailcrmRouter`
 * (or, for public endpoints, `mailcrmPublicRouter`) when it is imported, so this list is the
 * registration order. A static path must be registered before a `/:id` sibling that would
 * otherwise swallow it.
 */
import { mailcrmRouter } from "./mailcrm.routes.ts";
import { mailcrmPublicRouter } from "./public.routes.ts";
import { mailcrmApiRouter } from "./api-mount.ts";
import "./mailboxes.routes.ts";
import "./campaigns.routes.ts";
import "./leads.routes.ts";
import "./schedule.routes.ts";
import "./settings.routes.ts";
import "./api-keys.routes.ts";
import "./backup.routes.ts";
import "./ai/ai.routes.ts";
import "./verification.routes.ts";
import "./webhooks.routes.ts";
import "./known-ips.routes.ts";
import "./analytics.routes.ts";
import "./notifications.routes.ts";
import "./health.routes.ts";
import "./retention.ts";
import "./unibox/unibox.routes.ts";
import "./tracking.routes.ts";
import "./queue/recalc.ts";
import "./queue/audit.ts";
import "./send-worker.ts";
import "./unibox/store.ts";
import "./unibox/sync.ts";

export { mailcrmRouter, mailcrmPublicRouter, mailcrmApiRouter };
export { startMailcrm, stopMailcrm } from "./lifecycle.ts";
