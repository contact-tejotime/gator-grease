import type { Config } from "./config.ts";
import type { Database } from "./db/client.ts";
import type { Logger } from "./lib/logger.ts";
import type { Messenger } from "./messages/messenger.ts";
import type { StripeGateway } from "./modules/online/stripe.ts";
import type { JobQueue } from "./queue/queue.ts";
import type { Storage } from "./storage/storage.ts";

/** What every service may use. Built once in server.ts, or per test. */
export type AppContext = {
  config: Config;
  db: Database;
  storage: Storage;
  messenger: Messenger;
  /** Work for after the request. */
  queue: JobQueue;
  /** Online payment. Null while it is switched off. */
  stripe: StripeGateway | null;
  logger: Logger;
  /** The clock. Tests replace it to move time. */
  now: () => Date;
};
