import pg from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";

/** Empties a test database and builds it again from the migrations. */
export async function resetTestDatabase(
  databaseUrl: string | undefined,
): Promise<string> {
  if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith("_test")) {
    throw new Error("Refusing to empty a database that is not for tests.");
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  await client.query(`
    drop schema if exists pgboss cascade;
    drop schema if exists drizzle cascade;
    drop schema if exists public cascade;
    create schema public;
  `);
  await client.end();
  await migrateDatabase(databaseUrl);
  return databaseUrl;
}
