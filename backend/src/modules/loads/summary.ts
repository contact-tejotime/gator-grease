import { eq } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import { loadPickups, manifests, truckLoads } from "../../db/schema/index.ts";
import { daysLeftOf, loadLabel, manifestLabel } from "./rules.ts";

/* What the job card shows of the truck load and the manifest. */

export type JobCompliance = {
  load: { id: string; label: string; status: string; gallons: number } | null;
  manifest: {
    id: string;
    label: string;
    status: string;
    dueOn: string | null;
    daysLeft: number | null;
  } | null;
};

export async function complianceOfJob(
  executor: Executor,
  jobId: string,
  today: string,
): Promise<JobCompliance> {
  const [pickup] = await executor
    .select({
      id: truckLoads.id,
      number: truckLoads.number,
      status: truckLoads.status,
      gallons: loadPickups.gallons,
    })
    .from(loadPickups)
    .innerJoin(truckLoads, eq(truckLoads.id, loadPickups.loadId))
    .where(eq(loadPickups.jobId, jobId));
  const [paper] = await executor
    .select()
    .from(manifests)
    .where(eq(manifests.jobId, jobId));
  return {
    load: pickup
      ? {
          id: pickup.id,
          label: loadLabel(pickup.number),
          status: pickup.status,
          gallons: pickup.gallons,
        }
      : null,
    manifest: paper
      ? {
          id: paper.id,
          label: manifestLabel(paper.number),
          status: paper.status,
          dueOn: paper.dueOn,
          daysLeft:
            paper.dueOn && paper.status !== "sent"
              ? daysLeftOf(paper.dueOn, today)
              : null,
        }
      : null,
  };
}
