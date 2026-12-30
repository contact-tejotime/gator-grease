import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import {
  customers,
  handBacks,
  jobLines,
  jobs,
  queues,
  quotes,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { takeNumber } from "../../lib/counters.ts";
import { moneyLabel } from "../../lib/money.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { summarizeContracts } from "../contracts/summary.ts";
import {
  requireCustomer,
  requireLocation,
  totalCapacity,
  trapsOf,
} from "../customers/service.ts";
import { billingOfJob } from "../invoices/summary.ts";
import {
  estimateProfit,
  startingLines,
  totalsOf,
  withCategory,
  type JobCategory,
  type Line,
} from "../pricing/rules.ts";
import {
  listPrices,
  listTemplates,
  requireTemplate,
} from "../pricing/service.ts";
import { reportProgress } from "../reports/progress.ts";
import { complianceOfJob } from "../loads/summary.ts";
import { bookingOfJob } from "../scheduling/common.ts";
import { readDiary, SYSTEM, writeDiary, type Author } from "./diary.ts";
import { stageOf } from "./stage.ts";
import { categoryLabel, type Frequency } from "./words.ts";

export type Job = typeof jobs.$inferSelect;
export type JobStatus = Job["status"];

/** Work can still change on these. The others are history. */
export const OPEN_STATUSES: readonly JobStatus[] = [
  "draft",
  "quote",
  "work_order",
  "in_progress",
];
export const isOpen = (job: Pick<Job, "status">) =>
  OPEN_STATUSES.includes(job.status);

/* ---------- Finding a job of the own company ---------- */

export async function requireJob(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Job> {
  const [job] = await executor
    .select()
    .from(jobs)
    .where(and(eq(jobs.companyId, companyId), eq(jobs.id, id)));
  if (!job) throw notFound("This job does not exist.");
  return job;
}

/** The same, and nobody else changes the job until the transaction ends. */
export async function lockJob(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<Job> {
  const [job] = await tx
    .select()
    .from(jobs)
    .where(and(eq(jobs.companyId, companyId), eq(jobs.id, id)))
    .for("update");
  if (!job) throw notFound("This job does not exist.");
  return job;
}

export async function lockOpenJob(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<Job> {
  const job = await lockJob(tx, companyId, id);
  if (!isOpen(job)) {
    throw conflict(
      "This job is closed and cannot be changed.",
      undefined,
      "job_closed",
    );
  }
  return job;
}

export function linesOf(executor: Executor, jobId: string) {
  return executor
    .select({
      id: jobLines.id,
      priceItemId: jobLines.priceItemId,
      description: jobLines.description,
      quantity: jobLines.quantity,
      unitPriceCents: jobLines.unitPriceCents,
    })
    .from(jobLines)
    .where(eq(jobLines.jobId, jobId))
    .orderBy(asc(jobLines.position));
}

export async function replaceLines(
  tx: Transaction,
  job: Pick<Job, "id" | "companyId">,
  lines: readonly Line[],
): Promise<void> {
  await tx.delete(jobLines).where(eq(jobLines.jobId, job.id));
  if (lines.length === 0) return;
  await tx.insert(jobLines).values(
    lines.map((line, position) => ({
      priceItemId: line.priceItemId,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      companyId: job.companyId,
      jobId: job.id,
      position,
    })),
  );
}

export async function quoteOf(executor: Executor, jobId: string) {
  const [quote] = await executor
    .select()
    .from(quotes)
    .where(eq(quotes.jobId, jobId));
  return quote ?? null;
}

/* ---------- Reading ---------- */

/** Everything the job card shows. */
export async function readJob(
  { db, now = () => new Date() }: { db: Executor; now?: () => Date },
  companyId: string,
  id: string,
) {
  const job = await requireJob(db, companyId, id);
  // One after the other: inside a transaction there is one connection.
  const company = await loadCompany(db, companyId);
  const booking = await bookingOfJob(db, company, id);
  const [contract] = job.contractId
    ? await summarizeContracts(db, companyId, todayOf({ now }, company), {
        id: job.contractId,
      })
    : [];
  const [handBack] =
    booking?.status === "handed_back"
      ? await db
          .select({
            reason: handBacks.reason,
            note: handBacks.note,
            at: handBacks.createdAt,
            technician: users.name,
          })
          .from(handBacks)
          .innerJoin(users, eq(users.id, handBacks.technicianId))
          .where(eq(handBacks.bookingId, booking.id))
      : [];
  const [queue] = job.queueId
    ? await db
        .select({ id: queues.id, name: queues.name })
        .from(queues)
        .where(eq(queues.id, job.queueId))
    : [];
  const customer = await requireCustomer(db, companyId, job.customerId);
  const location = await requireLocation(db, companyId, job.locationId);
  const traps = await trapsOf(db, [job.locationId]);
  const template = await requireTemplate(db, companyId, job.templateId);
  const lines = await linesOf(db, id);
  const quote = await quoteOf(db, id);
  const report = await reportProgress(db, id);
  const compliance = await complianceOfJob(db, id, todayOf({ now }, company));
  const diary = await readDiary(db, id);
  const invoice = await billingOfJob(db, id, todayOf({ now }, company));
  const totals = totalsOf(lines, job.taxRateBasisPoints);
  return {
    job,
    stage: stageOf({
      status: job.status,
      booked: booking !== null && booking.status !== "handed_back",
      invoiceSent: invoice !== null && invoice.status === "sent",
      paid: invoice?.state === "paid",
      reportSent: report?.status === "sent",
    }),
    booking,
    handBack: handBack ?? null,
    contract: contract ?? null,
    queue: queue ?? null,
    customer,
    location: { ...location, traps },
    template: {
      id: template.id,
      name: template.name,
      createsManifest: template.createsManifest,
      addsCleaningPrice: template.addsCleaningPrice,
    },
    /** The service report, once the technician has started it. */
    report,
    /** The truck load and the manifest, once the job is completed. */
    ...compliance,
    /** The invoice the job is on, from the start of the visit. */
    invoice,
    lines,
    ...totals,
    /** A cleaning for a trap size that is not in the price list. */
    missingPrice: lines.some((line) => line.unitPriceCents === 0),
    quote,
    diary,
    profit: estimateProfit(
      {
        revenueCents: totals.subtotalCents,
        laborMinutes: job.durationMinutes,
        gallons: job.estimatedGallons,
      },
      company,
    ),
  };
}

export type JobRecord = Awaited<ReturnType<typeof readJob>>;

/* ---------- Creating and changing ---------- */

export type JobInput = {
  locationId: string;
  templateId?: string;
  category?: JobCategory;
  frequency?: Frequency | null;
  description?: string;
  instructions?: string | null;
  poNumber?: string | null;
  preferredTime?: Job["preferredTime"];
  durationMinutes?: number;
  estimatedGallons?: number;
};

export type NewJob = JobInput & {
  source?: Job["source"];
  status?: JobStatus;
  /** A contract has its own price: these lines are used as they are. */
  lines?: readonly Line[];
  author?: Author;
  createdText?: string;
};

/** Adds a job with the price, description and instructions of its template. */
export async function insertJob(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  companyId: string,
  createdBy: string | null,
  input: NewJob,
): Promise<Job> {
  const company = await loadCompany(tx, companyId);
  const location = await requireLocation(tx, companyId, input.locationId).catch(
    () => {
      throw badRequest("Check the marked fields.", {
        locationId: "This location does not exist.",
      });
    },
  );
  const customer = await requireCustomer(tx, companyId, location.customerId);
  if (location.archivedAt || customer.archivedAt) {
    throw conflict(
      "This location is archived. Restore it before you add a job.",
    );
  }
  const templates = await listTemplates(tx, companyId);
  const template = input.templateId
    ? await requireTemplate(tx, companyId, input.templateId)
    : templates[0];
  if (!template) {
    throw conflict("Add a job template in Settings first.");
  }
  const category = input.category ?? template.category;
  const capacity = totalCapacity(await trapsOf(tx, [location.id]));

  const [job] = await tx
    .insert(jobs)
    .values({
      companyId,
      number: await takeNumber(tx, companyId, "job"),
      customerId: customer.id,
      locationId: location.id,
      templateId: template.id,
      source: input.source ?? "office",
      status: input.status ?? "draft",
      category,
      description: input.description ?? template.description,
      instructions: input.instructions ?? template.instructions,
      frequency: input.frequency ?? null,
      poNumber: input.poNumber ?? null,
      preferredTime: input.preferredTime ?? null,
      taxRateBasisPoints: company.taxRateBasisPoints,
      durationMinutes: input.durationMinutes ?? template.durationMinutes,
      estimatedGallons: input.estimatedGallons ?? capacity,
      createdBy,
      createdAt: context.now(),
    })
    .returning();
  if (!job) throw new Error("The job was not saved.");
  await replaceLines(
    tx,
    job,
    input.lines ??
      startingLines({
        prices: await listPrices(tx, companyId),
        template,
        templateLines: template.lines,
        capacity,
        category,
      }),
  );
  await writeDiary(context, tx, {
    companyId,
    jobId: job.id,
    kind: "status",
    author: input.author ?? SYSTEM,
    text: input.createdText ?? "Job created.",
  });
  return job;
}

export async function createJob(
  context: AppContext,
  user: CurrentUser,
  input: JobInput,
): Promise<JobRecord> {
  const job = await context.db.transaction((tx) =>
    insertJob(context, tx, user.companyId, user.id, { ...input, author: user }),
  );
  return readJob(context, user.companyId, job.id);
}

const totalOf = async (tx: Transaction, job: Job) =>
  totalsOf(await linesOf(tx, job.id), job.taxRateBasisPoints).totalCents;

/** After the draft, the diary keeps what the price was before. */
async function noteNewPrice(
  context: AppContext,
  tx: Transaction,
  user: CurrentUser,
  job: Job,
  before: number,
): Promise<void> {
  const after = await totalOf(tx, job);
  if (job.status === "draft" || after === before) return;
  await writeDiary(context, tx, {
    companyId: job.companyId,
    jobId: job.id,
    kind: "status",
    author: user,
    text: `Price changed from ${moneyLabel(before)} to ${moneyLabel(after)}.`,
  });
}

/**
 * What else follows a change of a job's prices, in the same transaction:
 * module 7 updates the draft invoice.
 */
export type LineStep = (
  context: AppContext,
  tx: Transaction,
  input: { job: Job; author: Author },
) => Promise<void>;
export const lineSteps: LineStep[] = [];

/**
 * What else follows when a work order repeats, in the same transaction: the
 * contracts module makes the contract that brings the next visits.
 */
export type RepeatStep = (
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
) => Promise<void>;
export const repeatSteps: RepeatStep[] = [];

export async function updateJob(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<JobInput>,
): Promise<JobRecord> {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, companyId, id);
    const { locationId, templateId, category, ...details } = changes;
    const before = await totalOf(tx, job);
    const next: Partial<typeof jobs.$inferInsert> = { ...details };

    if (locationId !== undefined && locationId !== job.locationId) {
      if (job.status !== "draft") {
        throw conflict(
          "The location of this job is fixed. Make a new job for another one.",
        );
      }
      const location = await requireLocation(tx, companyId, locationId);
      next.locationId = location.id;
      next.customerId = location.customerId;
    }
    if (templateId !== undefined || next.locationId) {
      // Starts again from the template, for the traps of the location.
      const template = await requireTemplate(
        tx,
        companyId,
        templateId ?? job.templateId,
      );
      const capacity = totalCapacity(
        await trapsOf(tx, [next.locationId ?? job.locationId]),
      );
      next.templateId = template.id;
      next.category = category ?? template.category;
      next.estimatedGallons = details.estimatedGallons ?? capacity;
      if (template.id !== job.templateId) {
        next.description = details.description ?? template.description;
        next.instructions = details.instructions ?? template.instructions;
        next.durationMinutes =
          details.durationMinutes ?? template.durationMinutes;
      }
      await replaceLines(
        tx,
        job,
        startingLines({
          prices: await listPrices(tx, companyId),
          template,
          templateLines: template.lines,
          capacity,
          category: next.category,
        }),
      );
    } else if (category !== undefined && category !== job.category) {
      next.category = category;
      await replaceLines(
        tx,
        job,
        withCategory(
          await linesOf(tx, id),
          await listPrices(tx, companyId),
          category,
        ),
      );
      if (job.status !== "draft") {
        await writeDiary(context, tx, {
          companyId,
          jobId: id,
          kind: "status",
          author: user,
          text: `Category changed to ${categoryLabel(category).toLowerCase()}.`,
        });
      }
    }
    if (Object.keys(next).length > 0) {
      await tx.update(jobs).set(next).where(eq(jobs.id, id));
    }
    await noteNewPrice(context, tx, user, job, before);
    for (const step of lineSteps)
      await step(context, tx, { job, author: user });
    if (details.frequency && job.status === "work_order") {
      const changed = await requireJob(tx, companyId, id);
      for (const step of repeatSteps) await step(context, tx, changed);
    }
  });
  return readJob(context, companyId, id);
}

export async function saveLines(
  context: AppContext,
  user: CurrentUser,
  id: string,
  lines: readonly Line[],
): Promise<JobRecord> {
  await context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, user.companyId, id);
    const known = new Set(
      [
        ...(await listPrices(tx, user.companyId)),
        // A price that left the list stays on the jobs that have it.
        ...(await linesOf(tx, id)).map((line) => ({ id: line.priceItemId })),
      ].map((item) => item.id),
    );
    const wrong = lines.findIndex(
      (line) => line.priceItemId !== null && !known.has(line.priceItemId),
    );
    if (wrong >= 0) {
      throw badRequest("Check the marked fields.", {
        [`lines.${wrong}.priceItemId`]: "Choose a price from the price list.",
      });
    }
    const before = await totalOf(tx, job);
    await replaceLines(tx, job, lines);
    await noteNewPrice(context, tx, user, job, before);
    for (const step of lineSteps)
      await step(context, tx, { job, author: user });
  });
  return readJob(context, user.companyId, id);
}

/** The customer of a job, for messages. */
export async function customerOf(executor: Executor, job: Job) {
  const [customer] = await executor
    .select()
    .from(customers)
    .where(eq(customers.id, job.customerId));
  if (!customer) throw new Error("The customer of the job is missing.");
  return customer;
}
