import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { AppContext } from "./context.ts";
import { createDatabase } from "./db/client.ts";
import { createBox } from "./lib/crypto.ts";
import { createLogger } from "./lib/logger.ts";
import { createMessenger } from "./messages/messenger.ts";
import { createTransports } from "./messages/transports.ts";
import { removeExpiredLogins } from "./modules/auth/sessions.ts";
import { planContractVisits } from "./modules/contracts/service.ts";
import { sendHeldInvoices } from "./modules/invoices/service.ts";
import { sendVisitReminders } from "./modules/scheduling/reminders.ts";
import { startMailcrm, stopMailcrm } from "./modules/mailcrm/index.ts";
import { createPgBossQueue } from "./queue/queue.ts";
import { createLocalStorage } from "./storage/local.ts";

const config = loadConfig();
const logger = createLogger(config.logLevel);
const { db, pool } = createDatabase(config.databaseUrl);
pool.on("error", (error) =>
  logger.error({ error: error.message }, "database connection lost"),
);
const now = () => new Date();
const queue = createPgBossQueue(config.databaseUrl, logger);
const transports = createTransports(config);
const storage = createLocalStorage(config.uploadDir);
const messenger = createMessenger({
  db,
  queue,
  transports,
  box: createBox(config.appSecret, "messages"),
  storage,
  logger,
  now,
});
const context: AppContext = {
  config,
  db,
  storage,
  messenger,
  logger,
  now,
};

const app = createApp(context);
await queue.start({
  "deliver-message": ({ messageId }, { lastTry }) =>
    messenger.deliver(messageId, lastTry),
  "clean-up": () => removeExpiredLogins(context),
  "contract-visits": async () => {
    const made = await planContractVisits(context);
    if (made > 0) logger.info({ made }, "contract visits planned");
  },
  "visit-reminders": async () => {
    const sent = await sendVisitReminders(context);
    if (sent > 0) logger.info({ sent }, "visit reminders sent");
  },
  "held-invoices": async () => {
    const sent = await sendHeldInvoices(context);
    if (sent > 0) logger.info({ sent }, "held invoices sent");
  },
});
// MailCRM's sender, inbox sync and nightly jobs.
await startMailcrm();
const server = app.listen(config.port, () => {
  logger.info(
    {
      port: config.port,
      email: transports.email ? "on" : "off",
      texts: transports.text ? "on" : "off",
    },
    "API is ready",
  );
});

/** Coolify stops the old container on every deploy: finish what is running. */
let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info("stopping");
  setTimeout(() => process.exit(1), 15_000).unref();
  const closed = new Promise((resolve) => server.close(resolve));
  // Before waiting: MailCRM's open inbox streams would keep the server from closing.
  await stopMailcrm();
  await closed;
  await queue.stop();
  await pool.end();
  process.exit(0);
}
process.on("SIGTERM", () => void stop());
process.on("SIGINT", () => void stop());
