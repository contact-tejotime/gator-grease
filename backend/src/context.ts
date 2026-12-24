import type { Config } from "./config.ts";
import type { Database } from "./db/client.ts";
import type { Logger } from "./lib/logger.ts";
import type { Messenger } from "./messages/messenger.ts";
import type { Storage } from "./storage/storage.ts";

/** What every service may use. Built once in server.ts, or per test. */
export type AppContext = {
  config: Config;
  db: Database;
  storage: Storage;
  messenger: Messenger;
  logger: Logger;
  /** The clock. Tests replace it to move time. */
  now: () => Date;
};
