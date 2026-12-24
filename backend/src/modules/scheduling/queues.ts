import { and, asc, eq, gte, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { isUniqueViolation, type Executor } from "../../db/client.ts";
import { closedDays, jobs, queues } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { addDays, type DateString } from "../../lib/dates.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { writeDiary } from "../jobs/diary.ts";
import { lockOpenJob } from "../jobs/service.ts";

/* Queues for jobs on hold, and the days the company is closed. */

export type Queue = typeof queues.$inferSelect;

export function listQueues(executor: Executor, companyId: string) {
  return executor
    .select({ id: queues.id, name: queues.name, position: queues.position })
    .from(queues)
    .where(and(eq(queues.companyId, companyId), isNull(queues.archivedAt)))
    .orderBy(asc(queues.position), asc(queues.createdAt));
}

const sameName = (error: unknown) =>
  isUniqueViolation(error, "queues_name_key")
    ? conflict("There is a queue with this name already.", {
        name: "There is a queue with this name already.",
      })
    : error;

export async function createQueue(
  context: AppContext,
  user: CurrentUser,
  name: string,
) {
  const [queue] = await context.db
    .insert(queues)
    .values({
      companyId: user.companyId,
      name,
      position: (await listQueues(context.db, user.companyId)).length,
      createdAt: context.now(),
    })
    .returning({ id: queues.id, name: queues.name, position: queues.position })
    .catch((error: unknown) => {
      throw sameName(error);
    });
  if (!queue) throw new Error("The queue was not saved.");
  return queue;
}

export async function updateQueue(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: { name?: string; archived?: boolean },
) {
  return context.db.transaction(async (tx) => {
    const [queue] = await tx
      .select()
      .from(queues)
      .where(and(eq(queues.companyId, user.companyId), eq(queues.id, id)));
    if (!queue) throw notFound("This queue does not exist.");
    if (changes.archived) {
      // Jobs leave the queue: nothing stays on hold in a list nobody sees.
      await tx
        .update(jobs)
        .set({ queueId: null, holdUntil: null })
        .where(eq(jobs.queueId, id));
    }
    const [saved] = await tx
      .update(queues)
      .set({
        ...(changes.name !== undefined && { name: changes.name }),
        ...(changes.archived !== undefined && {
          archivedAt: changes.archived ? context.now() : null,
        }),
      })
      .where(eq(queues.id, id))
      .returning({
        id: queues.id,
        name: queues.name,
        position: queues.position,
      })
      .catch((error: unknown) => {
        throw sameName(error);
      });
    return saved;
  });
}

/** Puts a job in a queue, or takes it out. */
export async function placeInQueue(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: { queueId: string | null; holdUntil: DateString | null },
): Promise<void> {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, companyId, jobId);
    let text = "Taken out of the queue.";
    if (input.queueId) {
      const queue = (await listQueues(tx, companyId)).find(
        (item) => item.id === input.queueId,
      );
      if (!queue) {
        throw badRequest("Check the marked fields.", {
          queueId: "Choose a queue.",
        });
      }
      text = input.holdUntil
        ? `Put in the queue "${queue.name}" until ${input.holdUntil}.`
        : `Put in the queue "${queue.name}".`;
    } else if (!job.queueId) {
      return;
    }
    await tx
      .update(jobs)
      .set({
        queueId: input.queueId,
        holdUntil: input.queueId ? input.holdUntil : null,
      })
      .where(eq(jobs.id, jobId));
    await writeDiary(context, tx, {
      companyId,
      jobId,
      kind: "status",
      author: user,
      text,
    });
  });
}

/* ---------- Closed days ---------- */

/** Closed days from today on. Past ones no longer matter. */
export async function listClosedDays(
  context: AppContext,
  companyId: string,
  from?: DateString,
) {
  const company = await loadCompany(context.db, companyId);
  const start = from ?? addDays(todayOf(context, company), -1);
  return context.db
    .select({
      id: closedDays.id,
      date: closedDays.date,
      reason: closedDays.reason,
    })
    .from(closedDays)
    .where(
      and(eq(closedDays.companyId, companyId), gte(closedDays.date, start)),
    )
    .orderBy(asc(closedDays.date));
}

export async function addClosedDay(
  context: AppContext,
  user: CurrentUser,
  input: { date: DateString; reason: string },
) {
  const [day] = await context.db
    .insert(closedDays)
    .values({ ...input, companyId: user.companyId, createdAt: context.now() })
    .returning({
      id: closedDays.id,
      date: closedDays.date,
      reason: closedDays.reason,
    })
    .catch((error: unknown) => {
      throw isUniqueViolation(error, "closed_days_date_key")
        ? conflict("This day is closed already.", {
            date: "This day is closed already.",
          })
        : error;
    });
  if (!day) throw new Error("The day was not saved.");
  return day;
}

export async function removeClosedDay(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  const removed = await context.db
    .delete(closedDays)
    .where(and(eq(closedDays.companyId, user.companyId), eq(closedDays.id, id)))
    .returning({ id: closedDays.id });
  if (removed.length === 0) throw notFound("This day does not exist.");
}

/** The closed days as a set, for the board and the suggestions. */
export async function closedDaySet(
  executor: Executor,
  companyId: string,
): Promise<Set<DateString>> {
  const rows = await executor
    .select({ date: closedDays.date })
    .from(closedDays)
    .where(eq(closedDays.companyId, companyId));
  return new Set(rows.map((row) => row.date));
}
