import { and, eq, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { manifests } from "../../db/schema/index.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { newRequestCount } from "../portal/requests.ts";
import { waitingForTime } from "./needs-you.ts";

/*
 * The numbers beside the sidebar links: things waiting in that area. The
 * same counts as the dashboard and the pages they open.
 */

export async function readNavCounts(context: AppContext, companyId: string) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const [requests, waiting, [manifestsReady]] = await Promise.all([
    newRequestCount(context, companyId),
    waitingForTime(db, companyId, today),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(manifests)
      .where(
        and(
          eq(manifests.companyId, companyId),
          eq(manifests.status, "ready_to_send"),
        ),
      ),
  ]);
  return {
    /** New requests from the portal, on the jobs page. */
    jobs: requests,
    /** Jobs waiting for a time, on the dispatch page. */
    dispatch: waiting.free.length + waiting.handedBack.length,
    /** Manifests ready to send, on the loads page. */
    loads: manifestsReady?.count ?? 0,
  };
}
