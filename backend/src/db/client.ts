import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index.ts";

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = PgTransaction<
  NodePgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
/** Services take either, so they can run alone or inside a transaction. */
export type Executor = Database | Transaction;

export function createDatabase(databaseUrl: string, maxConnections = 10) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: maxConnections,
    connectionTimeoutMillis: 10_000,
  });
  return { db: drizzle(pool, { schema }) as Database, pool };
}

/** True when a query failed on this unique constraint. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  // Drizzle wraps the driver's error and keeps the original as the cause.
  const cause =
    error instanceof Error && error.cause !== undefined ? error.cause : error;
  return (
    cause instanceof pg.DatabaseError &&
    cause.code === "23505" &&
    cause.constraint === constraint
  );
}

/** True when a row could not be deleted because other rows still point at it. */
export function isForeignKeyViolation(error: unknown): boolean {
  const cause =
    error instanceof Error && error.cause !== undefined ? error.cause : error;
  return cause instanceof pg.DatabaseError && cause.code === "23503";
}

/** True when a query failed on this exclusion constraint: two bookings at once. */
export function isExclusionViolation(
  error: unknown,
  constraint: string,
): boolean {
  const cause =
    error instanceof Error && error.cause !== undefined ? error.cause : error;
  return (
    cause instanceof pg.DatabaseError &&
    cause.code === "23P01" &&
    cause.constraint === constraint
  );
}
