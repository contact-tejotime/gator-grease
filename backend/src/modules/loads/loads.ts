import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import {
  bookings,
  disposalReports,
  jobs,
  loadPickups,
  locations,
  manifests,
  trucks,
  truckLoads,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import type { UploadedFile } from "../../http/upload.ts";
import { addDays, dateLabel, startOfDay } from "../../lib/dates.ts";
import { takeNumber } from "../../lib/counters.ts";
import { ApiError, badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { addFileRule, saveFile } from "../files/service.ts";
import { writeDiary, type Author } from "../jobs/diary.ts";
import type { Job } from "../jobs/service.ts";
import { requireTemplate } from "../pricing/service.ts";
import { answeredOf, type Report } from "../reports/progress.ts";
import { questionsOf } from "../reports/forms.ts";
import { SYSTEM_KEYS } from "../reports/questions.ts";
import { completionSteps } from "../reports/service.ts";
import {
  capacityOf,
  LIVE_STATUSES,
  loadReaders,
  requireStaff,
  type Booking,
  type Truck,
} from "../scheduling/common.ts";
import { readFacility, ruleFor } from "./facility.ts";
import {
  dueOnOf,
  gallonGap,
  gapWords,
  loadLabel,
  manifestLabel,
} from "./rules.ts";

/*
 * Truck loads: what each truck collects between two disposal runs. A job
 * adds its gallons when it is completed; the disposal report empties the
 * load and starts the days to send its manifests; the office closes it once
 * the gallons are checked.
 */

export type Load = typeof truckLoads.$inferSelect;
export type DisposalRecord = typeof disposalReports.$inferSelect;
export type SignerRole = "hauler" | "operator";

/* ---------- Gallons on board ---------- */

/** The dispatch board and the phone see what is on each truck's open load. */
loadReaders.push(async (executor, companyId) => {
  const rows = await executor
    .select({
      truckId: truckLoads.truckId,
      gallons: sql<number>`coalesce(sum(${loadPickups.gallons}), 0)::int`,
    })
    .from(truckLoads)
    .leftJoin(loadPickups, eq(loadPickups.loadId, truckLoads.id))
    .where(
      and(eq(truckLoads.companyId, companyId), eq(truckLoads.status, "open")),
    )
    .groupBy(truckLoads.truckId);
  return new Map(rows.map((row) => [row.truckId, row.gallons]));
});

/* ---------- The open load of a truck ---------- */

/**
 * The truck's open load, opened now when there is none. The truck row is
 * locked first, so two jobs completed at once share one load.
 */
async function openLoadOf(
  tx: Transaction,
  companyId: string,
  truckId: string,
  openedBy: string | null,
  now: Date,
): Promise<Load> {
  await tx
    .select({ id: trucks.id })
    .from(trucks)
    .where(eq(trucks.id, truckId))
    .for("update");
  const [open] = await tx
    .select()
    .from(truckLoads)
    .where(and(eq(truckLoads.truckId, truckId), eq(truckLoads.status, "open")));
  if (open) return open;
  const [load] = await tx
    .insert(truckLoads)
    .values({
      companyId,
      number: await takeNumber(tx, companyId, "load"),
      truckId,
      openedBy,
      createdAt: now,
    })
    .returning();
  if (!load) throw new Error("The load was not opened.");
  return load;
}

/** The truck of a visit: the booking's, else the one the technician drives. */
async function truckOfVisit(
  executor: Executor,
  companyId: string,
  booking: Pick<Booking, "truckId" | "technicianId">,
): Promise<Truck | null> {
  const fleet = await executor
    .select()
    .from(trucks)
    .where(eq(trucks.companyId, companyId))
    .orderBy(asc(trucks.createdAt));
  const active = fleet.filter((truck) => !truck.archivedAt);
  return (
    fleet.find((truck) => truck.id === booking.truckId) ??
    active.find((truck) => truck.defaultDriverId === booking.technicianId) ??
    (active.length === 1 ? (active[0] ?? null) : null)
  );
}

/**
 * The gallons of a completed visit go on the truck's load, and the job gets
 * its manifest. Used when a job is completed, and by the sample data.
 */
export async function recordPickup(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  input: {
    company: Company;
    job: Job;
    booking: Pick<Booking, "truckId" | "technicianId">;
    report: Pick<Report, "openForBusiness" | "jobId" | "versionId" | "id">;
    gallons: number;
    author: Author;
  },
): Promise<{ load: Load | null; manifestNumber: number | null }> {
  const { company, job, gallons } = input;
  if (gallons <= 0) return { load: null, manifestNumber: null };
  const now = context.now();
  const truck = await truckOfVisit(tx, company.id, input.booking);
  const load = truck
    ? await openLoadOf(
        tx,
        company.id,
        truck.id,
        "id" in input.author ? input.author.id : null,
        now,
      )
    : null;
  if (load) {
    await tx.insert(loadPickups).values({
      companyId: company.id,
      loadId: load.id,
      jobId: job.id,
      gallons,
      addedBy: "id" in input.author ? input.author.id : null,
      createdAt: now,
    });
  }
  const template = await requireTemplate(tx, company.id, job.templateId);
  let manifestNumber: number | null = null;
  if (template.createsManifest) {
    const removedOn = await removalDateOf(
      tx,
      input.report,
      todayOf(context, company),
    );
    const [place] = await tx
      .select({ state: locations.state })
      .from(locations)
      .where(eq(locations.id, job.locationId));
    const rule = await ruleFor(tx, company.id, place?.state ?? "FL");
    manifestNumber = await takeNumber(tx, company.id, "manifest");
    await tx.insert(manifests).values({
      companyId: company.id,
      number: manifestNumber,
      jobId: job.id,
      loadId: load?.id ?? null,
      removedOn,
      openForBusiness: input.report.openForBusiness ?? false,
      dueOn: dueOnOf(rule, { removedOn, disposedOn: null }),
      createdAt: now,
    });
  }
  const parts = [
    load && truck
      ? `${gallons} gallons added to load ${loadLabel(load.number)} on ${truck.name}.`
      : `${gallons} gallons removed, but there is no truck to put them on: add a truck in Settings.`,
    manifestNumber !== null &&
      `Manifest ${manifestLabel(manifestNumber)} waits for the disposal run.`,
  ].filter(Boolean);
  await writeDiary(context, tx, {
    companyId: company.id,
    jobId: job.id,
    kind: "status",
    author: input.author,
    text: parts.join(" "),
  });
  return { load, manifestNumber };
}

/** The removal date the technician answered, else today. */
async function removalDateOf(
  executor: Executor,
  report: Pick<Report, "versionId" | "id" | "jobId">,
  today: string,
): Promise<string> {
  const questions = await questionsOf(executor, report.versionId);
  const answered = await answeredOf(executor, report as Report, questions);
  const value = answered.values.get(SYSTEM_KEYS.removalDate);
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : today;
}

completionSteps.push((context, tx, input) =>
  recordPickup(context, tx, {
    company: input.company,
    job: input.job,
    booking: input.booking,
    report: input.report,
    gallons: input.gallons.totalGallons,
    author: input.author,
  }).then(() => undefined),
);

/* ---------- Reading ---------- */

export type PickupView = {
  id: string;
  jobId: string | null;
  jobNumber: number | null;
  place: string | null;
  gallons: number;
  note: string | null;
  manifest: { id: string; label: string; status: string } | null;
};

export type DisposalView = {
  facility: string | null;
  disposedOn: string | null;
  takenById: string | null;
  takenBy: string | null;
  operatorName: string | null;
  gallonsReceived: number | null;
  ticketNumber: string | null;
  ticketPhotoFileId: string | null;
  haulerName: string | null;
  haulerSignatureFileId: string | null;
  haulerSignedAt: Date | null;
  operatorSignatureFileId: string | null;
  operatorSignedAt: Date | null;
  note: string | null;
  recordedAt: Date | null;
  recordedBy: string | null;
};

export type LoadView = {
  id: string;
  number: number;
  label: string;
  status: Load["status"];
  openedAt: Date;
  truck: {
    id: string;
    name: string;
    tankGallons: number[];
    capacityGallons: number;
  };
  pickups: PickupView[];
  collectedGallons: number;
  disposal: DisposalView | null;
  /** Collected minus received, once the facility counted. */
  gapGallons: number | null;
  gapText: string | null;
  signed: boolean;
  closedAt: Date | null;
  closedBy: string | null;
  closeNote: string | null;
};

const nameOf = async (executor: Executor, ids: (string | null)[]) => {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map<string, string>();
  const rows = await executor
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, wanted));
  return new Map(rows.map((row) => [row.id, row.name]));
};

export async function describeLoads(
  executor: Executor,
  rows: Load[],
): Promise<LoadView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const fleet = await executor
    .select()
    .from(trucks)
    .where(
      inArray(
        trucks.id,
        rows.map((row) => row.truckId),
      ),
    );
  const pickups = await executor
    .select({
      id: loadPickups.id,
      loadId: loadPickups.loadId,
      jobId: loadPickups.jobId,
      gallons: loadPickups.gallons,
      note: loadPickups.note,
      jobNumber: jobs.number,
      place: locations.name,
    })
    .from(loadPickups)
    .leftJoin(jobs, eq(jobs.id, loadPickups.jobId))
    .leftJoin(locations, eq(locations.id, jobs.locationId))
    .where(inArray(loadPickups.loadId, ids))
    .orderBy(asc(loadPickups.createdAt));
  const papers = await executor
    .select({
      id: manifests.id,
      jobId: manifests.jobId,
      number: manifests.number,
      status: manifests.status,
    })
    .from(manifests)
    .where(inArray(manifests.loadId, ids));
  const reports = await executor
    .select()
    .from(disposalReports)
    .where(inArray(disposalReports.loadId, ids));
  const facility = rows[0]
    ? await readFacility(executor, rows[0].companyId)
    : null;
  const names = await nameOf(executor, [
    ...rows.map((row) => row.closedBy),
    ...reports.flatMap((report) => [report.takenBy, report.recordedBy]),
  ]);
  return rows.map((row) => {
    const truck = fleet.find((item) => item.id === row.truckId);
    const own = pickups.filter((pickup) => pickup.loadId === row.id);
    const collected = own.reduce((sum, pickup) => sum + pickup.gallons, 0);
    const report = reports.find((item) => item.loadId === row.id) ?? null;
    const gap = gallonGap(
      collected,
      report?.recordedAt ? report.gallonsReceived : null,
    );
    return {
      id: row.id,
      number: row.number,
      label: loadLabel(row.number),
      status: row.status,
      openedAt: row.createdAt,
      truck: {
        id: row.truckId,
        name: truck?.name ?? "Truck",
        tankGallons: truck?.tankGallons ?? [],
        capacityGallons: truck ? capacityOf(truck) : 0,
      },
      pickups: own.map((pickup) => {
        const paper = papers.find((item) => item.jobId === pickup.jobId);
        return {
          id: pickup.id,
          jobId: pickup.jobId,
          jobNumber: pickup.jobNumber,
          place: pickup.place,
          gallons: pickup.gallons,
          note: pickup.note,
          manifest: paper
            ? {
                id: paper.id,
                label: manifestLabel(paper.number),
                status: paper.status,
              }
            : null,
        };
      }),
      collectedGallons: collected,
      disposal: report
        ? {
            facility: facility?.name || null,
            disposedOn: report.disposedOn,
            takenById: report.takenBy,
            takenBy: report.takenBy
              ? (names.get(report.takenBy) ?? null)
              : null,
            operatorName: report.operatorName,
            gallonsReceived: report.gallonsReceived,
            ticketNumber: report.ticketNumber,
            ticketPhotoFileId: report.ticketPhotoFileId,
            haulerName: report.haulerName,
            haulerSignatureFileId: report.haulerSignatureFileId,
            haulerSignedAt: report.haulerSignedAt,
            operatorSignatureFileId: report.operatorSignatureFileId,
            operatorSignedAt: report.operatorSignedAt,
            note: report.note,
            recordedAt: report.recordedAt,
            recordedBy: report.recordedBy
              ? (names.get(report.recordedBy) ?? null)
              : null,
          }
        : null,
      gapGallons: gap,
      gapText: gap ? gapWords(gap) : null,
      signed: Boolean(
        report?.haulerSignatureFileId && report.operatorSignatureFileId,
      ),
      closedAt: row.closedAt,
      closedBy: row.closedBy ? (names.get(row.closedBy) ?? null) : null,
      closeNote: row.closeNote,
    };
  });
}

async function requireLoad(
  executor: Executor,
  companyId: string,
  id: string,
  lock = false,
): Promise<Load> {
  const query = executor
    .select()
    .from(truckLoads)
    .where(and(eq(truckLoads.companyId, companyId), eq(truckLoads.id, id)));
  const [load] = lock ? await query.for("update") : await query;
  if (!load) throw notFound("This load does not exist.");
  return load;
}

/** The loads page: each truck's open load, loads to close, recent ones. */
export async function readLoads({ db }: AppContext, user: CurrentUser) {
  const fleet = await db
    .select()
    .from(trucks)
    .where(eq(trucks.companyId, user.companyId))
    .orderBy(asc(trucks.name));
  const live = await db
    .select()
    .from(truckLoads)
    .where(
      and(
        eq(truckLoads.companyId, user.companyId),
        ne(truckLoads.status, "closed"),
      ),
    )
    .orderBy(asc(truckLoads.number));
  const closed = await db
    .select()
    .from(truckLoads)
    .where(
      and(
        eq(truckLoads.companyId, user.companyId),
        eq(truckLoads.status, "closed"),
      ),
    )
    .orderBy(desc(truckLoads.number))
    .limit(20);
  const views = await describeLoads(db, [...live, ...closed]);
  return {
    trucks: fleet
      .filter(
        (truck) =>
          !truck.archivedAt ||
          views.some(
            (view) => view.truck.id === truck.id && view.status === "open",
          ),
      )
      .map((truck) => ({
        id: truck.id,
        name: truck.name,
        capacityGallons: capacityOf(truck),
        openLoad:
          views.find(
            (view) => view.truck.id === truck.id && view.status === "open",
          ) ?? null,
      })),
    toClose: views.filter((view) => view.status === "disposed"),
    closed: views.filter((view) => view.status === "closed"),
  };
}

export async function readLoad(
  { db }: AppContext,
  user: CurrentUser,
  id: string,
) {
  const load = await requireLoad(db, user.companyId, id);
  const [view] = await describeLoads(db, [load]);
  if (!view) throw notFound("This load does not exist.");
  return { load: view };
}

/* ---------- Opening by hand ---------- */

/**
 * The office opens a load, for example for gallons already on the truck when
 * the company started using this system.
 */
export async function openLoad(
  context: AppContext,
  user: CurrentUser,
  input: { truckId: string; gallons: number; note: string | null },
) {
  const loadId = await context.db.transaction(async (tx) => {
    const [truck] = await tx
      .select()
      .from(trucks)
      .where(
        and(eq(trucks.companyId, user.companyId), eq(trucks.id, input.truckId)),
      )
      .for("update");
    if (!truck || truck.archivedAt) {
      throw badRequest("Check the marked fields.", {
        truckId: "Choose a truck.",
      });
    }
    const [open] = await tx
      .select()
      .from(truckLoads)
      .where(
        and(eq(truckLoads.truckId, truck.id), eq(truckLoads.status, "open")),
      );
    if (open) {
      throw conflict(
        `${truck.name} already has load ${loadLabel(open.number)} open. A new one opens by itself after the disposal run.`,
        undefined,
        "load_open",
      );
    }
    if (input.gallons > capacityOf(truck)) {
      throw badRequest("Check the marked fields.", {
        gallons: `${truck.name} holds ${capacityOf(truck)} gallons.`,
      });
    }
    const load = await openLoadOf(
      tx,
      user.companyId,
      truck.id,
      user.id,
      context.now(),
    );
    if (input.gallons > 0) {
      await tx.insert(loadPickups).values({
        companyId: user.companyId,
        loadId: load.id,
        gallons: input.gallons,
        note: input.note ?? "On the truck before this system",
        addedBy: user.id,
        createdAt: context.now(),
      });
    }
    return load.id;
  });
  return readLoad(context, user, loadId);
}

/* ---------- Who may record a disposal ---------- */

/**
 * A technician records the disposal of a truck they drive: its usual driver,
 * or booked on it today.
 */
async function mayUseLoad(
  executor: Executor,
  company: Company,
  user: CurrentUser,
  load: Load,
  today: string,
): Promise<boolean> {
  const [truck] = await executor
    .select({ driver: trucks.defaultDriverId })
    .from(trucks)
    .where(eq(trucks.id, load.truckId));
  if (truck?.driver === user.id) return true;
  const [booked] = await executor
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.technicianId, user.id),
        eq(bookings.truckId, load.truckId),
        ne(bookings.status, "cancelled"),
        gte(bookings.startsAt, startOfDay(today, company.timeZone)),
        lt(bookings.startsAt, startOfDay(addDays(today, 1), company.timeZone)),
      ),
    )
    .limit(1);
  return booked !== undefined;
}

/** A load the technician may work on; other loads look missing. */
async function techLoad(
  context: AppContext,
  executor: Executor,
  user: CurrentUser,
  id: string,
  lock = false,
): Promise<{ load: Load; company: Company }> {
  const company = await loadCompany(executor, user.companyId);
  const load = await requireLoad(executor, user.companyId, id, lock);
  const today = todayOf(context, company);
  if (!(await mayUseLoad(executor, company, user, load, today))) {
    throw notFound("This load does not exist.");
  }
  return { load, company };
}

/** A technician sees the ticket photo and signatures of loads they work on. */
addFileRule(async (context, user, file) => {
  if (!user.roles.includes("technician")) return false;
  const [report] = await context.db
    .select({ loadId: disposalReports.loadId })
    .from(disposalReports)
    .where(
      and(
        eq(disposalReports.companyId, user.companyId),
        sql`${file.id} in (${disposalReports.ticketPhotoFileId}, ${disposalReports.haulerSignatureFileId}, ${disposalReports.operatorSignatureFileId})`,
      ),
    );
  if (!report) return false;
  const company = await loadCompany(context.db, user.companyId);
  const load = await requireLoad(context.db, user.companyId, report.loadId);
  return mayUseLoad(context.db, company, user, load, todayOf(context, company));
});

/* ---------- The technician's load ---------- */

/** The load of the truck the technician drives today. */
export async function readCurrentLoad(context: AppContext, user: CurrentUser) {
  const { db } = context;
  const company = await loadCompany(db, user.companyId);
  const today = todayOf(context, company);
  const [booked] = await db
    .select({ truckId: bookings.truckId })
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.technicianId, user.id),
        ne(bookings.status, "cancelled"),
        sql`${bookings.truckId} is not null`,
        gte(bookings.startsAt, startOfDay(today, company.timeZone)),
        lt(bookings.startsAt, startOfDay(addDays(today, 1), company.timeZone)),
      ),
    )
    .orderBy(asc(bookings.startsAt))
    .limit(1);
  const [driven] = booked?.truckId
    ? [{ id: booked.truckId }]
    : await db
        .select({ id: trucks.id })
        .from(trucks)
        .where(
          and(
            eq(trucks.companyId, user.companyId),
            eq(trucks.defaultDriverId, user.id),
          ),
        )
        .limit(1);
  if (!driven) return { load: null };
  const [load] = await db
    .select()
    .from(truckLoads)
    .where(
      and(eq(truckLoads.truckId, driven.id), eq(truckLoads.status, "open")),
    );
  if (!load) return { load: null };
  const [view] = await describeLoads(db, [load]);
  return { load: view ?? null };
}

export async function readTechLoad(
  context: AppContext,
  user: CurrentUser,
  id: string,
) {
  const { load } = await techLoad(context, context.db, user, id);
  const [view] = await describeLoads(context.db, [load]);
  const facility = await readFacility(context.db, user.companyId);
  return {
    load: view,
    facility: facility ? { name: facility.name || null } : null,
  };
}

/* ---------- The disposal report ---------- */

/** The load may still change: not closed, and no manifest of it sent. */
async function checkChangeable(executor: Executor, load: Load) {
  if (load.status === "closed") {
    throw conflict("This load is closed.", undefined, "load_closed");
  }
  const [sent] = await executor
    .select({ number: manifests.number })
    .from(manifests)
    .where(and(eq(manifests.loadId, load.id), eq(manifests.status, "sent")))
    .limit(1);
  if (sent) {
    throw conflict(
      `Manifest ${manifestLabel(sent.number)} of this load was sent with these disposal details, so they cannot change.`,
      undefined,
      "manifest_sent",
    );
  }
}

async function disposalOf(
  tx: Transaction,
  load: Load,
  now: Date,
): Promise<DisposalRecord> {
  const [before] = await tx
    .select()
    .from(disposalReports)
    .where(eq(disposalReports.loadId, load.id));
  if (before) return before;
  const [created] = await tx
    .insert(disposalReports)
    .values({ companyId: load.companyId, loadId: load.id, createdAt: now })
    .returning();
  if (!created) throw new Error("The disposal report was not saved.");
  return created;
}

export type DisposalInput = {
  disposedOn: string;
  gallonsReceived: number;
  ticketNumber: string;
  operatorName: string;
  note: string | null;
  /** The office says who took the load; a technician took it themselves. */
  takenById?: string;
};

/**
 * Records what the facility received. The load is then emptied: its
 * manifests get their deadline, and the next pickup opens a new load.
 */
export async function saveDisposal(
  context: AppContext,
  user: CurrentUser,
  loadId: string,
  input: DisposalInput,
  by: "office" | "technician",
) {
  await context.db.transaction(async (tx) => {
    const { load, company } =
      by === "technician"
        ? await techLoad(context, tx, user, loadId, true)
        : {
            load: await requireLoad(tx, user.companyId, loadId, true),
            company: await loadCompany(tx, user.companyId),
          };
    await checkChangeable(tx, load);
    const [view] = await describeLoads(tx, [load]);
    if (!view || view.pickups.length === 0) {
      throw conflict(
        "This load is empty: nothing was collected yet.",
        undefined,
        "load_empty",
      );
    }
    const today = todayOf(context, company);
    if (input.disposedOn > today) {
      throw badRequest("Check the marked fields.", {
        disposedOn: "The disposal cannot be in the future.",
      });
    }
    const facility = await readFacility(tx, user.companyId);
    if (!facility?.name) {
      throw conflict(
        "Add the disposal facility in Settings first: it is printed on every manifest.",
        undefined,
        "no_facility",
      );
    }
    const takenBy =
      by === "technician"
        ? user.id
        : (
            await requireStaff(
              tx,
              user.companyId,
              input.takenById ?? user.id,
            ).catch(() => {
              throw badRequest("Check the marked fields.", {
                takenById: "Choose who took the load.",
              });
            })
          ).id;
    const now = context.now();
    const report = await disposalOf(tx, load, now);
    if (by === "technician") {
      const missing = [
        !report.ticketPhotoFileId && "the photo of the ticket",
        !report.haulerSignatureFileId && "your signature",
        !report.operatorSignatureFileId && "the facility operator's signature",
      ].filter((item): item is string => Boolean(item));
      if (missing.length > 0) {
        throw new ApiError(
          409,
          "disposal_incomplete",
          `Add ${missing.join(" and ")} first.`,
          { details: { missing } },
        );
      }
    }
    await tx
      .update(disposalReports)
      .set({
        facilityId: facility.id,
        disposedOn: input.disposedOn,
        takenBy,
        operatorName: input.operatorName,
        gallonsReceived: input.gallonsReceived,
        ticketNumber: input.ticketNumber,
        note: input.note,
        recordedBy: report.recordedBy ?? user.id,
        recordedAt: report.recordedAt ?? now,
      })
      .where(eq(disposalReports.id, report.id));
    const first = load.status === "open";
    await tx
      .update(truckLoads)
      .set({ status: "disposed" })
      .where(eq(truckLoads.id, load.id));
    await startDeadlines(context, tx, company, load, input.disposedOn, user, {
      facility: facility.name,
      first,
    });
    if (by === "technician") {
      // The run on the board is done.
      await tx
        .update(bookings)
        .set({ status: "done", finishedAt: now })
        .where(
          and(
            eq(bookings.technicianId, user.id),
            eq(bookings.kind, "disposal_run"),
            eq(bookings.truckId, load.truckId),
            inArray(bookings.status, [...LIVE_STATUSES]),
            gte(bookings.startsAt, startOfDay(today, company.timeZone)),
            lt(
              bookings.startsAt,
              startOfDay(addDays(today, 1), company.timeZone),
            ),
          ),
        );
    }
  });
  return readLoad(context, user, loadId);
}

/** The disposal starts the days to send each manifest of the load. */
async function startDeadlines(
  context: AppContext,
  tx: Transaction,
  company: Company,
  load: Load,
  disposedOn: string,
  author: Author,
  words: { facility: string; first: boolean },
) {
  const papers = await tx
    .select({
      id: manifests.id,
      number: manifests.number,
      jobId: manifests.jobId,
      removedOn: manifests.removedOn,
      state: locations.state,
    })
    .from(manifests)
    .innerJoin(jobs, eq(jobs.id, manifests.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(and(eq(manifests.loadId, load.id), ne(manifests.status, "sent")));
  for (const paper of papers) {
    const rule = await ruleFor(tx, company.id, paper.state);
    const dueOn = dueOnOf(rule, { removedOn: paper.removedOn, disposedOn });
    await tx
      .update(manifests)
      .set({ status: "ready_to_send", dueOn })
      .where(eq(manifests.id, paper.id));
    if (words.first) {
      await writeDiary(context, tx, {
        companyId: company.id,
        jobId: paper.jobId,
        kind: "status",
        author,
        text: `Load ${loadLabel(load.number)} emptied at ${words.facility} on ${dateLabel(disposedOn)}. Manifest ${manifestLabel(paper.number)} is ready${dueOn ? `: send it by ${dateLabel(dueOn)}` : ""}.`,
      });
    }
  }
}

export async function saveTicketPhoto(
  context: AppContext,
  user: CurrentUser,
  loadId: string,
  file: UploadedFile,
  by: "office" | "technician",
) {
  await context.db.transaction(async (tx) => {
    const load =
      by === "technician"
        ? (await techLoad(context, tx, user, loadId, true)).load
        : await requireLoad(tx, user.companyId, loadId, true);
    await checkChangeable(tx, load);
    const report = await disposalOf(tx, load, context.now());
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
      originalName: `Ticket ${loadLabel(load.number)}.${file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"}`,
    });
    await tx
      .update(disposalReports)
      .set({ ticketPhotoFileId: saved.id })
      .where(eq(disposalReports.id, report.id));
  });
  return by === "technician"
    ? readTechLoad(context, user, loadId)
    : readLoad(context, user, loadId);
}

/** The hauler and the facility operator sign on the technician's phone. */
export async function saveLoadSignature(
  context: AppContext,
  user: CurrentUser,
  loadId: string,
  role: SignerRole,
  name: string,
  file: UploadedFile,
) {
  await context.db.transaction(async (tx) => {
    const { load } = await techLoad(context, tx, user, loadId, true);
    await checkChangeable(tx, load);
    const report = await disposalOf(tx, load, context.now());
    const saved = await saveFile(context, tx, {
      companyId: user.companyId,
      uploadedBy: user.id,
      ...file,
      originalName: `${role} signature ${loadLabel(load.number)}.png`,
    });
    const now = context.now();
    await tx
      .update(disposalReports)
      .set(
        role === "hauler"
          ? {
              haulerName: name,
              haulerSignatureFileId: saved.id,
              haulerSignedAt: now,
            }
          : {
              operatorName: name,
              operatorSignatureFileId: saved.id,
              operatorSignedAt: now,
            },
      )
      .where(eq(disposalReports.id, report.id));
  });
  return readTechLoad(context, user, loadId);
}

/* ---------- Closing ---------- */

/** The office checks the gallons. Any difference needs a note. */
export async function closeLoad(
  context: AppContext,
  user: CurrentUser,
  loadId: string,
  input: { note: string | null },
) {
  await context.db.transaction(async (tx) => {
    const load = await requireLoad(tx, user.companyId, loadId, true);
    if (load.status === "closed") {
      throw conflict("This load is closed.", undefined, "load_closed");
    }
    const [view] = await describeLoads(tx, [load]);
    if (load.status !== "disposed" || !view?.disposal?.recordedAt) {
      throw conflict("Record the disposal first.", undefined, "not_disposed");
    }
    if (!view.signed) {
      throw conflict(
        "The hauler and the facility operator sign the disposal report first, on the technician's phone.",
        undefined,
        "disposal_unsigned",
      );
    }
    if (view.gapGallons && !input.note) {
      throw badRequest("Check the marked fields.", {
        note: `The facility received ${view.gapText}. Say why before closing.`,
      });
    }
    await tx
      .update(truckLoads)
      .set({
        status: "closed",
        closedAt: context.now(),
        closedBy: user.id,
        closeNote: input.note,
      })
      .where(eq(truckLoads.id, load.id));
  });
  return readLoad(context, user, loadId);
}
