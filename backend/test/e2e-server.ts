import { rm } from "node:fs/promises";
import { createDatabase } from "../src/db/client.ts";
import { seed } from "../src/db/seed.ts";
import { createLocalStorage } from "../src/storage/local.ts";
import { resetTestDatabase } from "./reset-database.ts";

/*
 * The API for the browser tests: the test database with fresh sample data, on
 * its own port. It never touches the development database and never sends an
 * email or a text.
 */
const databaseUrl = await resetTestDatabase(process.env.TEST_DATABASE_URL);
const UPLOAD_DIR = "./uploads/e2e";
// The files of the last run belong to records that are gone now.
await rm(UPLOAD_DIR, { recursive: true, force: true });
const { db, pool } = createDatabase(databaseUrl, 2);
await seed(db, "e2e sample password", {
  storage: createLocalStorage(UPLOAD_DIR),
});
await pool.end();

Object.assign(process.env, {
  DATABASE_URL: databaseUrl,
  PORT: "4100",
  LOG_LEVEL: "warn",
  ADMIN_URL: "http://localhost:3100",
  USER_URL: "http://localhost:3101",
  UPLOAD_DIR,
  SMTP_HOST: "",
  TWILIO_ACCOUNT_SID: "",
});
await import("../src/server.ts");
