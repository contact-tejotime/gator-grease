import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client.ts";
import { counters } from "../db/schema/index.ts";

export type CounterName = "job" | "invoice" | "manifest" | "load";

/**
 * Takes the next number of a kind. Two people saving at the same moment get
 * different numbers, and a number is not lost when the transaction fails.
 */
export async function takeNumber(
  tx: Transaction,
  companyId: string,
  name: CounterName,
): Promise<number> {
  const [row] = await tx
    .insert(counters)
    .values({ companyId, name, nextNumber: 2 })
    .onConflictDoUpdate({
      target: [counters.companyId, counters.name],
      set: { nextNumber: sql`${counters.nextNumber} + 1` },
    })
    .returning({ nextNumber: counters.nextNumber });
  if (!row) throw new Error(`No number for ${name}.`);
  return row.nextNumber - 1;
}
