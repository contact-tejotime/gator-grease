import type { Pool, PoolClient, QueryResultRow } from "pg";

let current: Pool | null = null;
export function useMailcrmPool(pool: Pool): void {
  current = pool;
}
function live(): Pool {
  if (!current) throw new Error("MailCRM has no database pool yet.");
  return current;
}
/** The shared pool, looked up on every use. */
export const pool: Pick<
  Pool,
  "query" | "connect" | "totalCount" | "idleCount" | "waitingCount"
> = {
  query: ((...args: unknown[]) =>
    (live().query as (...a: unknown[]) => unknown)(...args)) as Pool["query"],
  connect: ((...args: unknown[]) =>
    (live().connect as (...a: unknown[]) => unknown)(
      ...args,
    )) as Pool["connect"],
  get totalCount() {
    return live().totalCount;
  },
  get idleCount() {
    return live().idleCount;
  },
  get waitingCount() {
    return live().waitingCount;
  },
};

export async function many<T extends QueryResultRow = any>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  return (await live().query<T>(sql, params as unknown[])).rows;
}

export async function one<T extends QueryResultRow = any>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<T | null> {
  return (await live().query<T>(sql, params as unknown[])).rows[0] ?? null;
}
export async function exec(
  sql: string,
  params: readonly unknown[] = [],
): Promise<number> {
  return (await live().query(sql, params as unknown[])).rowCount ?? 0;
}
export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await live().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
