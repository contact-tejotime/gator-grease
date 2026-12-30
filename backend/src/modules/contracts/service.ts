import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import {
  bookings,
  companies,
  contractLines,
  contracts,
  customers,
  files,
  jobs,
  jobTemplates,
  locations,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import type { UploadedFile } from "../../http/upload.ts";
import {
  addDays,
  addMonths,
  daysBetween,
  localDate,
  localTime,
  monthRange,
  zonedMoment,
  type DateString,
} from "../../lib/dates.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import {
  requireLocation,
  totalCapacity,
  trapsOf,
} from "../customers/service.ts";
import { saveFile } from "../files/service.ts";
import { SYSTEM, writeDiary } from "../jobs/diary.ts";
import {
  insertJob,
  linesOf as jobLinesOf,
  repeatSteps,
  type Job,
} from "../jobs/service.ts";
import { frequencyLabel, type Frequency } from "../jobs/words.ts";
import { startingLines, type Line } from "../pricing/rules.ts";
import { listPrices, requireTemplate } from "../pricing/service.ts";
import { afterAccept } from "../quotes/service.ts";
import { bookedSteps, insertBooking } from "../scheduling/bookings.ts";
import {
  listTrucks,
  openBookingOf,
  requireStaff,
  type Booking,
} from "../scheduling/common.ts";
import { closedDaySet } from "../scheduling/queues.ts";
import {
  BOOK_AHEAD_DAYS,
  contractStatus,
  increasedPrice,
  isVisitDue,
  nextDueDate,
  RENEWAL_LEAD_DAYS,
  VISIT_DUE_LEAD_DAYS,
  visitDates,
  visitsPerYear,
  type ContractStatus,
} from "./rules.ts";

export type Contract = typeof contracts.$inferSelect;
export type ContractLine = typeof contractLines.$inferSelect;

export const CONTRACT_VIEWS = [
  "all",
  "active",
  "not_signed",
  "renewal_due",
  "missed_service",
  "cancel_requested",
  "ended",
] as const;
export type ContractView = (typeof CONTRACT_VIEWS)[number];

export const STATUS_WORDS: Record<ContractStatus, string> = {
  not_signed: "Not signed yet",
  active: "Active",
  renewal_due: "Renewal due",
  missed_service: "Service overdue",
  cancel_requested: "Asked to cancel",
  ended: "Ended",
};

/* ---------- Reading ---------- */

async function requireContract(
  executor: Executor,
  companyId: string,
  id: string,
  lock = false,
): Promise<Contract> {
  const query = executor
    .select()
    .from(contracts)
    .where(and(eq(contracts.companyId, companyId), eq(contracts.id, id)));
  const [contract] = lock ? await query.for("update") : await query;
  if (!contract) throw notFound("This contract does not exist.");
  return contract;
}

function linesOf(executor: Executor, contractIds: string[]) {
  if (contractIds.length === 0) return Promise.resolve([] as ContractLine[]);
  return executor
    .select()
    .from(contractLines)
    .where(inArray(contractLines.contractId, contractIds))
    .orderBy(asc(contractLines.position));
}

const priceOf = (lines: Pick<ContractLine, "quantity" | "unitPriceCents">[]) =>
  lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);

/** Contracts with a job under way or a visit on the board. */
async function liveVisits(
  executor: Executor,
  companyId: string,
): Promise<Set<string>> {
  const rows = await executor
    .select({ contractId: jobs.contractId })
    .from(jobs)
    .where(
      and(
        eq(jobs.companyId, companyId),
        inArray(jobs.status, ["work_order", "in_progress"]),
        sql`${jobs.contractId} is not null`,
      ),
    );
  return new Set(
    rows.flatMap((row) => (row.contractId ? [row.contractId] : [])),
  );
}

export type ContractRow = {
  id: string;
  customerId: string;
  customer: string;
  locationId: string;
  location: string;
  address: string;
  city: string;
  frequency: Frequency;
  frequencyLabel: string;
  booking: Contract["booking"];
  startsOn: DateString;
  nextVisitOn: DateString;
  renewsOn: DateString;
  signedOn: DateString | null;
  yearlyIncreasePercent: number;
  priceCents: number;
  yearlyCents: number;
  visitsPerYear: number;
  status: ContractStatus;
  statusLabel: string;
  technicianId: string | null;
  technician: string | null;
  /** Days the next visit is late. 0 when it is not. */
  daysLate: number;
  daysToRenewal: number;
  cancelNote: string | null;
  hasOpenJob: boolean;
};

async function describeContracts(
  context: AppContext,
  executor: Executor,
  company: Company,
  rows: Contract[],
): Promise<ContractRow[]> {
  if (rows.length === 0) return [];
  const today = todayOf(context, company);
  const [lines, places, people, live] = await Promise.all([
    linesOf(
      executor,
      rows.map((row) => row.id),
    ),
    executor
      .select({
        id: locations.id,
        name: locations.name,
        address: locations.address,
        city: locations.city,
        customer: customers.name,
      })
      .from(locations)
      .innerJoin(customers, eq(customers.id, locations.customerId))
      .where(eq(locations.companyId, company.id)),
    executor
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.companyId, company.id)),
    liveVisits(executor, company.id),
  ]);
  return rows.map((row) => {
    const place = places.find((item) => item.id === row.locationId);
    const own = lines.filter((line) => line.contractId === row.id);
    const price = priceOf(own);
    const status = contractStatus(row, today, live.has(row.id));
    return {
      id: row.id,
      customerId: row.customerId,
      customer: place?.customer ?? "",
      locationId: row.locationId,
      location: place?.name ?? "",
      address: place?.address ?? "",
      city: place?.city ?? "",
      frequency: row.frequency,
      frequencyLabel: frequencyLabel(row.frequency),
      booking: row.booking,
      startsOn: row.startsOn,
      nextVisitOn: row.nextVisitOn,
      renewsOn: row.renewsOn,
      signedOn: row.signedOn,
      yearlyIncreasePercent: row.yearlyIncreasePercent,
      priceCents: price,
      yearlyCents: price * visitsPerYear(row.frequency),
      visitsPerYear: visitsPerYear(row.frequency),
      status,
      statusLabel: STATUS_WORDS[status],
      technicianId: row.technicianId,
      technician:
        people.find((person) => person.id === row.technicianId)?.name ?? null,
      daysLate:
        status === "missed_service" ? daysBetween(row.nextVisitOn, today) : 0,
      daysToRenewal: daysBetween(today, row.renewsOn),
      cancelNote: row.cancelNote,
      hasOpenJob: live.has(row.id),
    };
  });
}

export async function listContracts(
  context: AppContext,
  companyId: string,
  filter: {
    view: ContractView;
    frequency: Frequency | null;
    q: string | null;
    customerId: string | null;
  },
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const rows = await db
    .select()
    .from(contracts)
    .where(eq(contracts.companyId, companyId))
    .orderBy(asc(contracts.nextVisitOn), asc(contracts.createdAt));
  const all = await describeContracts(context, db, company, rows);
  const search = filter.q?.toLowerCase();
  const matches = all.filter(
    (row) =>
      (!filter.frequency || row.frequency === filter.frequency) &&
      (!filter.customerId || row.customerId === filter.customerId) &&
      (!search ||
        [row.customer, row.location, row.city].some((text) =>
          text.toLowerCase().includes(search),
        )),
  );
  const inView = (view: ContractView) =>
    view === "all"
      ? matches.filter((row) => row.status !== "ended")
      : matches.filter((row) => row.status === view);
  const open = all.filter((row) => row.status !== "ended");
  const today = todayOf(context, company);
  return {
    contracts: inView(filter.view),
    counts: Object.fromEntries(
      CONTRACT_VIEWS.map((view) => [view, inView(view).length]),
    ) as Record<ContractView, number>,
    totals: {
      active: open.length,
      yearlyCents: open.reduce((sum, row) => sum + row.yearlyCents, 0),
      dueSoon: open.filter(
        (row) => !row.hasOpenJob && isVisitDue(row.nextVisitOn, today),
      ).length,
      renewalsSoon: open.filter(
        (row) =>
          row.daysToRenewal <= RENEWAL_LEAD_DAYS && row.daysToRenewal >= 0,
      ).length,
    },
    today,
  };
}

/** One contract with its price, visits and agreement. */
export async function readContract(
  context: AppContext,
  companyId: string,
  id: string,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const contract = await requireContract(db, companyId, id);
  const [row] = await describeContracts(context, db, company, [contract]);
  if (!row) throw notFound("This contract does not exist.");
  const [lines, template, visits, agreement] = await Promise.all([
    linesOf(db, [id]),
    requireTemplate(db, companyId, contract.templateId),
    db
      .select({
        id: jobs.id,
        number: jobs.number,
        status: jobs.status,
        createdAt: jobs.createdAt,
        closedAt: jobs.closedAt,
        startsAt: bookings.startsAt,
        bookingStatus: bookings.status,
      })
      .from(jobs)
      .leftJoin(
        bookings,
        and(
          eq(bookings.jobId, jobs.id),
          inArray(bookings.status, [
            "scheduled",
            "on_my_way",
            "on_site",
            "handed_back",
            "done",
          ]),
        ),
      )
      .where(eq(jobs.contractId, id))
      .orderBy(desc(jobs.number)),
    contract.agreementFileId
      ? db
          .select({ id: files.id, name: files.originalName })
          .from(files)
          .where(eq(files.id, contract.agreementFileId))
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);
  return {
    ...row,
    visitTime: contract.visitTime,
    durationMinutes: contract.durationMinutes,
    category: contract.category,
    templateId: contract.templateId,
    template: template.name,
    notes: contract.notes,
    endsOn: contract.endsOn,
    endedAt: contract.endedAt,
    endedReason: contract.endedReason,
    cancelRequestedAt: contract.cancelRequestedAt,
    lines: lines.map((line) => ({
      id: line.id,
      priceItemId: line.priceItemId,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
    nextPriceCents: increasedPrice(row.priceCents, row.yearlyIncreasePercent),
    upcoming: visitDates(contract.nextVisitOn, contract.frequency, {
      count: 4,
      until: contract.endsOn,
    }),
    visits,
    agreement,
    timeZone: company.timeZone,
  };
}

/* ---------- Making and changing ---------- */

export type ContractInput = {
  locationId: string;
  templateId: string | null;
  frequency: Frequency;
  booking: Contract["booking"];
  startsOn: DateString;
  renewsOn: DateString | null;
  yearlyIncreasePercent: number;
  signedOn: DateString | null;
  visitTime: string;
  durationMinutes: number | null;
  technicianId: string | null;
  category: Contract["category"] | null;
  lines: Line[] | null;
  notes: string | null;
};

async function replaceLines(
  tx: Transaction,
  contract: Pick<Contract, "id" | "companyId">,
  lines: readonly Line[],
): Promise<void> {
  await tx
    .delete(contractLines)
    .where(eq(contractLines.contractId, contract.id));
  if (lines.length === 0) return;
  await tx.insert(contractLines).values(
    lines.map((line, position) => ({
      companyId: contract.companyId,
      contractId: contract.id,
      priceItemId: line.priceItemId,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      position,
    })),
  );
}

export async function createContract(
  context: AppContext,
  user: CurrentUser,
  input: ContractInput,
) {
  const { companyId } = user;
  const id = await context.db.transaction(async (tx) => {
    const location = await requireLocation(
      tx,
      companyId,
      input.locationId,
    ).catch(() => {
      throw badRequest("Check the marked fields.", {
        locationId: "Choose a location.",
      });
    });
    if (location.archivedAt) {
      throw conflict("This location is archived. Restore it first.");
    }
    const templates = await tx
      .select()
      .from(jobTemplates)
      .where(
        and(
          eq(jobTemplates.companyId, companyId),
          isNull(jobTemplates.archivedAt),
        ),
      )
      .orderBy(asc(jobTemplates.createdAt));
    const template = input.templateId
      ? await requireTemplate(tx, companyId, input.templateId)
      : await requireTemplate(tx, companyId, templates[0]?.id ?? "");
    if (input.technicianId) {
      await requireStaff(tx, companyId, input.technicianId);
    }
    const capacity = totalCapacity(await trapsOf(tx, [location.id]));
    const category = input.category ?? template.category;
    const lines =
      input.lines ??
      startingLines({
        prices: await listPrices(tx, companyId),
        template,
        templateLines: template.lines,
        capacity,
        category,
      });
    const [contract] = await tx
      .insert(contracts)
      .values({
        companyId,
        customerId: location.customerId,
        locationId: location.id,
        templateId: template.id,
        frequency: input.frequency,
        booking: input.booking,
        startsOn: input.startsOn,
        nextVisitOn: input.startsOn,
        renewsOn: input.renewsOn ?? addMonths(input.startsOn, 12),
        yearlyIncreasePercent: input.yearlyIncreasePercent,
        signedOn: input.signedOn,
        visitTime: input.visitTime,
        durationMinutes: input.durationMinutes ?? template.durationMinutes,
        technicianId: input.technicianId,
        category,
        notes: input.notes,
        createdBy: user.id,
        createdAt: context.now(),
      })
      .returning();
    if (!contract) throw new Error("The contract was not saved.");
    await replaceLines(tx, contract, lines);
    await planVisitsOf(context, tx, await loadCompany(tx, companyId), contract);
    return contract.id;
  });
  return readContract(context, companyId, id);
}

export type ContractChanges = Partial<
  Omit<ContractInput, "locationId" | "startsOn" | "booking"> & {
    nextVisitOn: DateString;
    booking: Contract["booking"];
  }
>;

export async function updateContract(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: ContractChanges,
) {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const contract = await requireContract(tx, companyId, id, true);
    if (contract.endedAt) throw conflict("This contract has ended.");
    const { lines, templateId, ...details } = changes;
    if (details.technicianId) {
      await requireStaff(tx, companyId, details.technicianId);
    }
    const next: Partial<typeof contracts.$inferInsert> = {};
    for (const [key, value] of Object.entries(details)) {
      if (value !== undefined) {
        (next as Record<string, unknown>)[key] = value;
      }
    }
    if (templateId) {
      next.templateId = (await requireTemplate(tx, companyId, templateId)).id;
    }
    if (Object.keys(next).length > 0) {
      await tx.update(contracts).set(next).where(eq(contracts.id, id));
    }
    if (lines) await replaceLines(tx, contract, lines);
  });
  return readContract(context, companyId, id);
}

/** Another year, at the new price. */
export async function renewContract(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { increasePercent: number | null },
) {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const contract = await requireContract(tx, companyId, id, true);
    if (contract.endedAt) throw conflict("This contract has ended.");
    const percent = input.increasePercent ?? contract.yearlyIncreasePercent;
    const lines = await linesOf(tx, [id]);
    if (percent > 0) {
      for (const line of lines) {
        await tx
          .update(contractLines)
          .set({ unitPriceCents: increasedPrice(line.unitPriceCents, percent) })
          .where(eq(contractLines.id, line.id));
      }
    }
    await tx
      .update(contracts)
      .set({
        renewsOn: addMonths(contract.renewsOn, 12),
        cancelRequestedAt: null,
        cancelNote: null,
      })
      .where(eq(contracts.id, id));
  });
  return readContract(context, companyId, id);
}

export async function requestCancel(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { note: string | null },
) {
  const { companyId } = user;
  const contract = await requireContract(context.db, companyId, id);
  if (contract.endedAt) throw conflict("This contract has ended.");
  await context.db
    .update(contracts)
    .set({ cancelRequestedAt: context.now(), cancelNote: input.note })
    .where(eq(contracts.id, id));
  return readContract(context, companyId, id);
}

/** Ends the contract. Visits that were not started are cancelled. */
export async function endContract(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { reason: string | null },
) {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const contract = await requireContract(tx, companyId, id, true);
    if (contract.endedAt) throw conflict("This contract has ended already.");
    const company = await loadCompany(tx, companyId);
    const today = todayOf(context, company);
    await tx
      .update(contracts)
      .set({
        endedAt: context.now(),
        endedReason: input.reason,
        endsOn: today,
      })
      .where(eq(contracts.id, id));
    const open = await tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.contractId, id), eq(jobs.status, "work_order")));
    for (const job of open) {
      await tx
        .update(bookings)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(bookings.jobId, job.id),
            inArray(bookings.status, ["scheduled", "handed_back"]),
          ),
        );
      await tx
        .update(jobs)
        .set({
          status: "cancelled",
          closedAt: context.now(),
          closedReason: "The contract ended.",
        })
        .where(eq(jobs.id, job.id));
      await writeDiary(context, tx, {
        companyId,
        jobId: job.id,
        kind: "status",
        author: user,
        text: "Cancelled: the contract ended.",
      });
    }
  });
  return readContract(context, companyId, id);
}

export async function saveAgreement(
  context: AppContext,
  user: CurrentUser,
  id: string,
  file: UploadedFile,
) {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const contract = await requireContract(tx, companyId, id, true);
    const company = await loadCompany(tx, companyId);
    const saved = await saveFile(context, tx, {
      companyId,
      uploadedBy: user.id,
      ...file,
    });
    await tx
      .update(contracts)
      .set({
        agreementFileId: saved.id,
        signedOn: contract.signedOn ?? todayOf(context, company),
      })
      .where(eq(contracts.id, id));
  });
  return readContract(context, companyId, id);
}

/* ---------- Due visits and the month ahead ---------- */

export async function listDueVisits(context: AppContext, companyId: string) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const rows = await db
    .select()
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, companyId),
        isNull(contracts.endedAt),
        sql`${contracts.nextVisitOn} <= ${addDays(today, VISIT_DUE_LEAD_DAYS)}`,
      ),
    )
    .orderBy(asc(contracts.nextVisitOn));
  const all = (await describeContracts(context, db, company, rows)).filter(
    (row) => !row.hasOpenJob,
  );
  const cities = [...new Set(all.map((row) => row.city))].sort();
  return {
    today,
    until: addDays(today, VISIT_DUE_LEAD_DAYS),
    total: all.length,
    cities: cities.map((city) => ({
      city,
      visits: all
        .filter((row) => row.city === city)
        .map((row) => ({
          contractId: row.id,
          customer: row.customer,
          location: row.location,
          address: row.address,
          dueOn: row.nextVisitOn,
          daysLate: Math.max(0, daysBetween(row.nextVisitOn, today)),
          frequency: row.frequency,
          frequencyLabel: row.frequencyLabel,
          priceCents: row.priceCents,
          technician: row.technician,
        })),
    })),
  };
}

/** How many contract visits fall on each day of a month. */
export async function monthLoad(
  context: AppContext,
  companyId: string,
  month: string,
) {
  const { db } = context;
  const { from, to } = monthRange(month);
  const rows = await db
    .select({
      id: contracts.id,
      frequency: contracts.frequency,
      nextVisitOn: contracts.nextVisitOn,
      endsOn: contracts.endsOn,
      city: locations.city,
      durationMinutes: contracts.durationMinutes,
    })
    .from(contracts)
    .innerJoin(locations, eq(locations.id, contracts.locationId))
    .where(and(eq(contracts.companyId, companyId), isNull(contracts.endedAt)));
  const days = new Map<DateString, { count: number; minutes: number }>();
  const byCity = new Map<string, number>();
  for (const row of rows) {
    let date = row.nextVisitOn;
    // Visits before the month count on its first day: they are late by then.
    while (date < to && (!row.endsOn || date <= row.endsOn)) {
      if (date >= from || nextDueDate(date, row.frequency) >= from) {
        const key = date < from ? from : date;
        const day = days.get(key) ?? { count: 0, minutes: 0 };
        day.count += 1;
        day.minutes += row.durationMinutes;
        days.set(key, day);
        byCity.set(row.city, (byCity.get(row.city) ?? 0) + 1);
      }
      date = nextDueDate(date, row.frequency);
      if (date <= row.nextVisitOn) break;
    }
  }
  return {
    month,
    from,
    to,
    days: [...days.entries()]
      .map(([date, value]) => ({ date, ...value }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    total: [...days.values()].reduce((sum, day) => sum + day.count, 0),
    byCity: [...byCity.entries()]
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)),
  };
}

/** The dates a new contract would have, before it is saved. */
export function previewContract(input: {
  startsOn: DateString;
  frequency: Frequency;
  renewsOn: DateString | null;
}) {
  return {
    dates: visitDates(input.startsOn, input.frequency, { count: 6 }),
    visitsPerYear: visitsPerYear(input.frequency),
    renewsOn: input.renewsOn ?? addMonths(input.startsOn, 12),
  };
}

/* ---------- Visits from contracts ---------- */

/** A work order for one visit of a contract. */
async function insertVisit(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  contract: Contract,
  dueOn: DateString,
): Promise<Job> {
  const lines = await linesOf(tx, [contract.id]);
  const job = await insertJob(context, tx, contract.companyId, null, {
    locationId: contract.locationId,
    templateId: contract.templateId,
    category: contract.category,
    frequency: contract.frequency,
    durationMinutes: contract.durationMinutes,
    source: "contract",
    status: "work_order",
    lines: lines.map((line) => ({
      priceItemId: line.priceItemId,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
    author: SYSTEM,
    createdText: `Created from the contract as a work order. Due ${dueOn}.`,
  });
  await tx
    .update(jobs)
    .set({ contractId: contract.id })
    .where(eq(jobs.id, job.id));
  return { ...job, contractId: contract.id };
}

/**
 * Makes the jobs of one contract that are due. Fixed dates are booked at once
 * with the contract's technician, so they are on the board five weeks ahead.
 * Flexible visits show up two weeks ahead as work orders to schedule.
 */
async function planVisitsOf(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  company: Company,
  contract: Contract,
): Promise<number> {
  if (contract.endedAt) return 0;
  const today = todayOf(context, company);
  let made = 0;
  if (contract.booking === "flexible") {
    const live = await liveVisits(tx, company.id);
    if (
      !live.has(contract.id) &&
      isVisitDue(contract.nextVisitOn, today) &&
      (!contract.endsOn || contract.nextVisitOn <= contract.endsOn)
    ) {
      await insertVisit(context, tx, contract, contract.nextVisitOn);
      made += 1;
    }
    return made;
  }
  const closed = await closedDaySet(tx, company.id);
  const trucks = await listTrucks(tx, company.id);
  let date = contract.nextVisitOn;
  while (
    date <= addDays(today, BOOK_AHEAD_DAYS) &&
    (!contract.endsOn || date <= contract.endsOn)
  ) {
    const job = await insertVisit(context, tx, contract, date);
    made += 1;
    if (contract.technicianId && date >= today) {
      // A closed day moves the visit to the next open one.
      let day = date;
      while (closed.has(day)) day = addDays(day, 1);
      const person = await requireStaff(
        tx,
        company.id,
        contract.technicianId,
      ).catch(() => null);
      const truck = trucks.find(
        (item) => item.defaultDriverId === contract.technicianId,
      );
      if (person) {
        const startsAt = zonedMoment(day, contract.visitTime, company.timeZone);
        // In a savepoint: a refused booking must not undo the job.
        const booked = tx.transaction((inner) =>
          insertBooking(context, inner, {
            companyId: company.id,
            job,
            kind: "visit",
            placement: {
              company,
              person,
              truck: truck ?? null,
              startsAt,
              endsAt: new Date(
                startsAt.getTime() + contract.durationMinutes * 60_000,
              ),
            },
            estimatedGallons: job.estimatedGallons,
            note: null,
            createdBy: null,
            author: SYSTEM,
          }),
        );
        await booked.catch((error: unknown) => {
          // The technician is busy then: the job stays on the list to schedule.
          if (!(error instanceof Error && "code" in error)) throw error;
        });
      }
    }
    date = nextDueDate(date, contract.frequency);
    await tx
      .update(contracts)
      .set({ nextVisitOn: date })
      .where(eq(contracts.id, contract.id));
  }
  return made;
}

/** The daily job: every company, every contract. Returns how many were made. */
export async function planContractVisits(context: AppContext): Promise<number> {
  const list = await context.db.select().from(companies);
  let made = 0;
  for (const company of list) {
    const rows = await context.db
      .select()
      .from(contracts)
      .where(
        and(eq(contracts.companyId, company.id), isNull(contracts.endedAt)),
      );
    for (const contract of rows) {
      made += await context.db.transaction((tx) =>
        planVisitsOf(context, tx, company, contract),
      );
    }
  }
  return made;
}

/* ---------- From an accepted quote ---------- */

const TIME_FOR: Record<NonNullable<Job["preferredTime"]>, string> = {
  mornings: "09:00",
  afternoons: "13:00",
  any: "08:00",
};

/**
 * The contract of a job that repeats, not signed yet. A place that has one for
 * the same work and rhythm keeps it: the job becomes a visit of that contract.
 */
async function contractFromJob(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
  from: "quote" | "work order",
): Promise<Contract | null> {
  if (!job.frequency) return null;
  if (job.contractId) return requireContract(tx, job.companyId, job.contractId);
  const every = frequencyLabel(job.frequency).toLowerCase();
  const note = (contract: Contract, text: string) =>
    tx
      .update(jobs)
      .set({ contractId: contract.id })
      .where(eq(jobs.id, job.id))
      .then(() =>
        writeDiary(context, tx, {
          companyId: job.companyId,
          jobId: job.id,
          kind: "status",
          author: SYSTEM,
          text,
        }),
      );

  const [known] = await tx
    .select()
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, job.companyId),
        eq(contracts.locationId, job.locationId),
        eq(contracts.templateId, job.templateId),
        eq(contracts.frequency, job.frequency),
        isNull(contracts.endedAt),
      ),
    )
    .orderBy(asc(contracts.createdAt))
    .limit(1);
  if (known) {
    await note(
      known,
      `This place has a contract already, ${every}. This job is a visit of it. The prices of the contract stay as they are.`,
    );
    return known;
  }

  const company = await loadCompany(tx, job.companyId);
  const today = todayOf(context, company);
  const jobLinesNow = await jobLinesOf(tx, job.id);
  const [contract] = await tx
    .insert(contracts)
    .values({
      companyId: job.companyId,
      customerId: job.customerId,
      locationId: job.locationId,
      templateId: job.templateId,
      frequency: job.frequency,
      // Until the first visit is booked: that gives the day and the time.
      booking: "flexible",
      startsOn: today,
      // The job itself is the first visit; the next one counts from it.
      nextVisitOn: today,
      renewsOn: addMonths(today, 12),
      yearlyIncreasePercent: 0,
      visitTime: TIME_FOR[job.preferredTime ?? "any"],
      durationMinutes: job.durationMinutes,
      category: job.category,
      notes:
        from === "quote"
          ? `From quote ${job.number}, accepted online.`
          : `From work order ${job.number}.`,
      createdBy: null,
      createdAt: context.now(),
    })
    .returning();
  if (!contract) throw new Error("The contract was not saved.");
  await replaceLines(
    tx,
    contract,
    jobLinesNow.map((line) => ({
      priceItemId: line.priceItemId,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
  );
  await note(
    contract,
    `A contract, ${every}, was made from this ${from}. It is not signed yet.`,
  );
  return contract;
}

/**
 * The first booking of a job that repeats sets the day, the time and the
 * technician of its contract. The next visits are then booked by themselves.
 * A contract the office made by hand keeps the way of booking they chose.
 */
async function repeatBooking(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
  contract: Contract,
  booking: Pick<Booking, "technicianId" | "startsAt" | "endsAt">,
): Promise<void> {
  if (
    contract.endedAt ||
    contract.createdBy ||
    contract.technicianId ||
    contract.booking !== "flexible"
  ) {
    return;
  }
  const company = await loadCompany(tx, job.companyId);
  const today = todayOf(context, company);
  let next = nextDueDate(
    localDate(booking.startsAt, company.timeZone),
    contract.frequency,
  );
  while (next < today) next = nextDueDate(next, contract.frequency);
  const [fixed] = await tx
    .update(contracts)
    .set({
      booking: "fixed_date",
      technicianId: booking.technicianId,
      visitTime: localTime(booking.startsAt, company.timeZone),
      durationMinutes: Math.round(
        (booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000,
      ),
      nextVisitOn: next,
    })
    .where(eq(contracts.id, contract.id))
    .returning();
  if (fixed) await planVisitsOf(context, tx, company, fixed);
}

/** A repeat quote that is accepted becomes a contract. */
afterAccept.push(async (context, tx, job) => {
  await contractFromJob(context, tx, job, "quote");
});

/** So does a work order that repeats, also when that is chosen later. */
repeatSteps.push(async (context, tx, job) => {
  if (job.source === "contract") return;
  const contract = await contractFromJob(context, tx, job, "work order");
  const booking = contract && (await openBookingOf(tx, job.id));
  if (booking) await repeatBooking(context, tx, job, contract, booking);
});

bookedSteps.push(async (context, tx, job, booking) => {
  if (job.source === "contract") return;
  const contract = await contractFromJob(context, tx, job, "work order");
  if (contract) await repeatBooking(context, tx, job, contract, booking);
});

/** The contract of a job, for the job card. */
export async function contractOfJob(
  context: AppContext,
  executor: Executor,
  company: Company,
  job: Pick<Job, "contractId">,
): Promise<ContractRow | null> {
  if (!job.contractId) return null;
  const [contract] = await executor
    .select()
    .from(contracts)
    .where(eq(contracts.id, job.contractId));
  if (!contract) return null;
  const [row] = await describeContracts(context, executor, company, [contract]);
  return row ?? null;
}
