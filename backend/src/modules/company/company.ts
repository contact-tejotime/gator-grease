import { eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { companies } from "../../db/schema/index.ts";
import { localDate, type DateString } from "../../lib/dates.ts";

export type Company = typeof companies.$inferSelect;

export async function loadCompany(
  executor: Executor,
  companyId: string,
): Promise<Company> {
  const [company] = await executor
    .select()
    .from(companies)
    .where(eq(companies.id, companyId));
  if (!company) throw new Error("The company of this login is missing.");
  return company;
}

/** Today where the company is. */
export const todayOf = (
  { now }: Pick<AppContext, "now">,
  company: Pick<Company, "timeZone">,
): DateString => localDate(now(), company.timeZone);
