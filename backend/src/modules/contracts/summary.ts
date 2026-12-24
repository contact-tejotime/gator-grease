import { and, eq, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import { contractLines, contracts, jobs } from "../../db/schema/index.ts";
import type { DateString } from "../../lib/dates.ts";
import { frequencyLabel, type Frequency } from "../jobs/words.ts";
import { contractStatus, visitsPerYear, type ContractStatus } from "./rules.ts";

/*
 * The short form of a contract, for the job card and the customers list. It
 * reads the tables itself, so the jobs module can use it without a cycle.
 */

export type ContractSummary = {
  id: string;
  customerId: string;
  locationId: string;
  frequency: Frequency;
  frequencyLabel: string;
  booking: "fixed_date" | "flexible";
  nextVisitOn: DateString;
  renewsOn: DateString;
  signedOn: DateString | null;
  priceCents: number;
  yearlyCents: number;
  status: ContractStatus;
};

/** Every contract of a company that has not ended, with its status today. */
export async function summarizeContracts(
  executor: Executor,
  companyId: string,
  today: DateString,
  filter: { id?: string } = {},
): Promise<ContractSummary[]> {
  const rows = await executor
    .select({
      id: contracts.id,
      customerId: contracts.customerId,
      locationId: contracts.locationId,
      frequency: contracts.frequency,
      booking: contracts.booking,
      nextVisitOn: contracts.nextVisitOn,
      renewsOn: contracts.renewsOn,
      signedOn: contracts.signedOn,
      endedAt: contracts.endedAt,
      cancelRequestedAt: contracts.cancelRequestedAt,
      priceCents: sql<number>`coalesce((select sum(quantity * unit_price_cents)
        from ${contractLines} cl where cl.contract_id = ${contracts}.id), 0)::int`,
      hasLiveVisit: sql<boolean>`exists (select 1 from ${jobs} j
        where j.contract_id = ${contracts}.id
        and j.status in ('work_order', 'in_progress'))`,
    })
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, companyId),
        filter.id ? eq(contracts.id, filter.id) : undefined,
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    customerId: row.customerId,
    locationId: row.locationId,
    frequency: row.frequency,
    frequencyLabel: frequencyLabel(row.frequency),
    booking: row.booking,
    nextVisitOn: row.nextVisitOn,
    renewsOn: row.renewsOn,
    signedOn: row.signedOn,
    priceCents: row.priceCents,
    yearlyCents: row.priceCents * visitsPerYear(row.frequency),
    status: contractStatus(row, today, row.hasLiveVisit),
  }));
}
