import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import {
  isExclusionViolation,
  type Executor,
  type Transaction,
} from "../../db/client.ts";
import {
  bookings,
  contracts,
  customers,
  handBacks,
  jobs,
  locations,
  queues,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import {
  addDays,
  localDate,
  localTime,
  startOfDay,
  weekday,
  whenLabel,
  type DateString,
} from "../../lib/dates.ts";
import { badRequest, conflict } from "../../lib/errors.ts";
import {
  jobForTechnician,
  visitBooked,
  visitCancelled,
} from "../../messages/templates.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { requireLocation } from "../customers/service.ts";
import { nextDueDate, VISIT_DUE_LEAD_DAYS } from "../contracts/rules.ts";
import { writeDiary, type Author } from "../jobs/diary.ts";
import { tellCustomer, type Delivery } from "../jobs/notify.ts";
import { customerOf, lockOpenJob, type Job } from "../jobs/service.ts";
import {
  BOARD,
  capacityOf,
  describeBookings,
  gallonsOnBoard,
  LIVE_STATUSES,
  listStaff,
  listTrucks,
  OPEN_STATUSES,
  openBookingOf,
  requireStaff,
  requireTruck,
  windowOf,
  type Booking,
  type BookingView,
  type Person,
  type Truck,
} from "./common.ts";
export { describeBookings, type BookingView };
import { closedDaySet } from "./queues.ts";
import { readTrucks } from "./trucks.ts";

/* Bookings on the dispatch board: making, moving, cancelling and reading them. */

export type BookingInput = {
  jobId: string | null;
  kind: Booking["kind"];
  technicianId: string;
  truckId: string | null;
  date: DateString;
  time: string;
  durationMinutes: number | null;
  estimatedGallons: number | null;
  note: string | null;
};

const taken = (person: Person, error: unknown) =>
  isExclusionViolation(error, "bookings_technician_no_overlap")
    ? conflict(
        `${person.name} has another booking at that time.`,
        { time: `${person.name} has another booking at that time.` },
        "time_taken",
      )
    : error;

/* ---------- Reading ---------- */

/** Bookings that start between two dates, the second not included. */
export function bookingsBetween(
  executor: Executor,
  company: Company,
  from: DateString,
  to: DateString,
  options: { technicianId?: string; live?: boolean } = {},
) {
  return executor
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, company.id),
        gte(bookings.startsAt, startOfDay(from, company.timeZone)),
        lt(bookings.startsAt, startOfDay(to, company.timeZone)),
        options.technicianId
          ? eq(bookings.technicianId, options.technicianId)
          : undefined,
        options.live ? inArray(bookings.status, LIVE_STATUSES) : undefined,
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

/** Gallons planned on each truck on each date, from the live bookings. */
function plannedGallons(
  company: Company,
  rows: Booking[],
): Map<string, number> {
  const planned = new Map<string, number>();
  for (const row of rows) {
    if (!row.truckId || !LIVE_STATUSES.includes(row.status)) continue;
    const key = `${row.truckId}:${localDate(row.startsAt, company.timeZone)}`;
    planned.set(key, (planned.get(key) ?? 0) + row.estimatedGallons);
  }
  return planned;
}

export type ToScheduleRow = {
  id: string;
  number: number;
  category: Job["category"];
  description: string;
  customer: string;
  location: string;
  address: string;
  city: string;
  county: string;
  latitude: number | null;
  longitude: number | null;
  durationMinutes: number;
  estimatedGallons: number;
  preferredTime: Job["preferredTime"];
  source: Job["source"];
  contractId: string | null;
  createdAt: Date;
  queueId: string | null;
  queue: string | null;
  holdUntil: DateString | null;
};

/** Work orders that are not on the board: the right side of the dispatch page. */
export function listToSchedule(
  executor: Executor,
  companyId: string,
): Promise<ToScheduleRow[]> {
  return executor
    .select({
      id: jobs.id,
      number: jobs.number,
      category: jobs.category,
      description: jobs.description,
      customer: customers.name,
      location: locations.name,
      address: locations.address,
      city: locations.city,
      county: locations.county,
      latitude: locations.latitude,
      longitude: locations.longitude,
      durationMinutes: jobs.durationMinutes,
      estimatedGallons: jobs.estimatedGallons,
      preferredTime: jobs.preferredTime,
      source: jobs.source,
      contractId: jobs.contractId,
      createdAt: jobs.createdAt,
      queueId: jobs.queueId,
      queue: queues.name,
      holdUntil: jobs.holdUntil,
    })
    .from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(queues, eq(queues.id, jobs.queueId))
    .where(
      and(
        eq(jobs.companyId, companyId),
        eq(jobs.status, "work_order"),
        sql`not exists (select 1 from ${bookings} b where b.job_id = ${jobs}.id
          and b.status in ('scheduled', 'on_my_way', 'on_site', 'handed_back'))`,
      ),
    )
    .orderBy(
      sql`case ${jobs.category} when 'emergency' then 0 else 1 end`,
      asc(jobs.createdAt),
    );
}

/** Jobs a technician cannot do, waiting for the office. */
export async function listHandedBack(executor: Executor, companyId: string) {
  return executor
    .select({
      id: handBacks.id,
      bookingId: handBacks.bookingId,
      jobId: handBacks.jobId,
      number: jobs.number,
      customer: customers.name,
      location: locations.name,
      city: locations.city,
      technicianId: handBacks.technicianId,
      technician: users.name,
      reason: handBacks.reason,
      note: handBacks.note,
      at: handBacks.createdAt,
      startsAt: bookings.startsAt,
      durationMinutes: jobs.durationMinutes,
      estimatedGallons: jobs.estimatedGallons,
    })
    .from(handBacks)
    .innerJoin(bookings, eq(bookings.id, handBacks.bookingId))
    .innerJoin(jobs, eq(jobs.id, handBacks.jobId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .innerJoin(users, eq(users.id, handBacks.technicianId))
    .where(
      and(
        eq(handBacks.companyId, companyId),
        eq(bookings.status, "handed_back"),
      ),
    )
    .orderBy(asc(handBacks.createdAt));
}

/** Contract visits due within two weeks that have no job yet. */
export async function countDueContracts(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, companyId),
        sql`${contracts.endedAt} is null`,
        sql`${contracts.nextVisitOn} <= ${addDays(today, VISIT_DUE_LEAD_DAYS)}`,
        sql`not exists (select 1 from ${jobs} j where j.contract_id = ${contracts}.id
          and j.status in ('work_order', 'in_progress'))`,
      ),
    );
  return row?.count ?? 0;
}

/** Everything the dispatch page shows for a range of days. */
export async function readBoard(
  context: AppContext,
  companyId: string,
  from: DateString,
  to: DateString,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const [rows, staff, fleet, toSchedule, handedBack, closed, dueContracts] =
    await Promise.all([
      bookingsBetween(db, company, from, to),
      listStaff(db, companyId),
      readTrucks(db, companyId),
      listToSchedule(db, companyId),
      listHandedBack(db, companyId),
      closedDaySet(db, companyId),
      countDueContracts(db, companyId, today),
    ]);
  const planned = plannedGallons(company, rows);
  const list = await describeBookings(db, company, rows);
  return {
    from,
    to,
    today,
    timeZone: company.timeZone,
    board: BOARD,
    closedDays: [...closed].filter((date) => date >= from && date < to).sort(),
    staff: staff.map((person) => ({
      id: person.id,
      name: person.name,
      initials: person.initials,
      technician: person.inField,
      truckId:
        fleet.find((truck) => truck.defaultDriverId === person.id)?.id ?? null,
    })),
    trucks: fleet.map((truck) => ({
      ...truck,
      plannedGallons: planned.get(`${truck.id}:${today}`) ?? 0,
    })),
    bookings: list,
    toSchedule,
    handedBack,
    dueContracts,
  };
}

/* ---------- Suggesting a time ---------- */

export type Suggestion = {
  technicianId: string;
  technician: string;
  truckId: string | null;
  truck: string | null;
  date: DateString;
  time: string;
  reason: string;
};

const roundUp = (minutes: number, step: number) =>
  Math.ceil(minutes / step) * step;

/** Working days from a date on: not closed, not a Sunday. */
function workingDays(
  from: DateString,
  count: number,
  closed: Set<DateString>,
): DateString[] {
  const days: DateString[] = [];
  let date = from;
  while (days.length < count) {
    if (!closed.has(date) && weekday(date) !== 7) days.push(date);
    date = addDays(date, 1);
  }
  return days;
}

/**
 * The first free slot of each technician on the next working days: a free
 * truck with room for the gallons, and a start on the half hour.
 */
export async function suggestTimes(
  context: AppContext,
  companyId: string,
  jobId: string,
): Promise<{ options: Suggestion[] }> {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.companyId, companyId), eq(jobs.id, jobId)));
  if (!job) return { options: [] };
  const today = todayOf(context, company);
  const closed = await closedDaySet(db, companyId);
  const days = workingDays(today, 3, closed);
  const last = days.at(-1) ?? today;
  const [staff, fleet, rows, onBoard] = await Promise.all([
    listStaff(db, companyId),
    listTrucks(db, companyId),
    bookingsBetween(db, company, today, addDays(last, 1), { live: true }),
    gallonsOnBoard(db, companyId),
  ]);
  const technicians = staff.filter((person) => person.inField);
  const planned = plannedGallons(company, rows);
  const nowMinutes =
    Number(localTime(context.now(), company.timeZone).slice(0, 2)) * 60 +
    Number(localTime(context.now(), company.timeZone).slice(3, 5));
  const options: Suggestion[] = [];

  for (const date of days) {
    for (const person of technicians) {
      const truck =
        fleet.find((item) => item.defaultDriverId === person.id) ?? null;
      const busy = rows
        .filter(
          (row) =>
            row.technicianId === person.id &&
            localDate(row.startsAt, company.timeZone) === date,
        )
        .map((row) => ({
          from: minutesInto(company, date, row.startsAt),
          to: minutesInto(company, date, row.endsAt),
        }));
      const earliest =
        date === today
          ? Math.max(
              BOARD.startHour * 60,
              roundUp(nowMinutes + BOARD.slotMinutes, BOARD.slotMinutes),
            )
          : BOARD.startHour * 60;
      for (
        let start = earliest;
        start + job.durationMinutes <= BOARD.endHour * 60;
        start += BOARD.slotMinutes
      ) {
        const end = start + job.durationMinutes;
        if (busy.some((slot) => slot.from < end && slot.to > start)) continue;
        const time = `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
        options.push({
          technicianId: person.id,
          technician: person.name,
          truckId: truck?.id ?? null,
          truck: truck?.name ?? null,
          date,
          time,
          reason: roomWords(
            truck,
            planned,
            onBoard,
            date,
            job.estimatedGallons,
          ),
        });
        break;
      }
    }
  }
  const prefers = (option: Suggestion) =>
    job.preferredTime === "mornings"
      ? option.time < "12:00"
      : job.preferredTime === "afternoons"
        ? option.time >= "12:00"
        : true;
  options.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(prefers(b)) - Number(prefers(a)) ||
      a.time.localeCompare(b.time),
  );
  return { options: options.slice(0, 4) };
}

function minutesInto(company: Company, date: DateString, moment: Date) {
  const day = startOfDay(date, company.timeZone).getTime();
  return Math.round((moment.getTime() - day) / 60_000);
}

function roomWords(
  truck: Truck | null,
  planned: Map<string, number>,
  onBoard: Map<string, number>,
  date: DateString,
  gallons: number,
): string {
  if (!truck) return "No truck is set for this technician.";
  const capacity = capacityOf(truck);
  const used =
    (planned.get(`${truck.id}:${date}`) ?? 0) + (onBoard.get(truck.id) ?? 0);
  const left = capacity - used;
  return left >= gallons
    ? `${truck.name} has room: ${left.toLocaleString("en-US")} of ${capacity.toLocaleString("en-US")} gal free.`
    : `${truck.name} would be full: ${used.toLocaleString("en-US")} of ${capacity.toLocaleString("en-US")} gal planned.`;
}

/* ---------- Making a booking ---------- */

type Placement = {
  company: Company;
  person: Person;
  truck: Truck | null;
  startsAt: Date;
  endsAt: Date;
};

async function checkPlacement(
  tx: Transaction,
  companyId: string,
  input: Pick<BookingInput, "technicianId" | "truckId" | "date" | "time"> & {
    durationMinutes: number;
  },
): Promise<Placement> {
  const company = await loadCompany(tx, companyId);
  const person = await requireStaff(tx, companyId, input.technicianId);
  const truck = input.truckId
    ? await requireTruck(tx, companyId, input.truckId).catch(() => {
        throw badRequest("Check the marked fields.", {
          truckId: "Choose a truck.",
        });
      })
    : null;
  if (truck?.archivedAt) {
    throw badRequest("Check the marked fields.", {
      truckId: "This truck is archived.",
    });
  }
  const closed = await closedDaySet(tx, companyId);
  if (closed.has(input.date)) {
    throw badRequest("Check the marked fields.", {
      date: "The company is closed that day.",
    });
  }
  return {
    company,
    person,
    truck,
    ...windowOf(company, input.date, input.time, input.durationMinutes),
  };
}

/**
 * What else follows when a job is booked, in the same transaction: the
 * contracts module books the next visits of a job that repeats.
 */
export type BookedStep = (
  context: Pick<AppContext, "now">,
  tx: Transaction,
  job: Job,
  booking: Booking,
) => Promise<void>;
export const bookedSteps: BookedStep[] = [];

/** The booking row, inside a transaction. The callers tell people. */
export async function insertBooking(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  input: {
    companyId: string;
    job: Job | null;
    kind: Booking["kind"];
    placement: Placement;
    estimatedGallons: number;
    note: string | null;
    createdBy: string | null;
    author: Author;
  },
): Promise<Booking> {
  const { placement, job } = input;
  if (job) {
    if (job.status !== "work_order") {
      throw conflict(
        job.status === "in_progress"
          ? "This job is under way already."
          : "Make this job a work order before you book it.",
      );
    }
    if (await openBookingOf(tx, job.id)) {
      throw conflict(
        "This job is on the board already. Change that booking instead.",
        undefined,
        "booked_already",
      );
    }
  }
  const [booking] = await tx
    .insert(bookings)
    .values({
      companyId: input.companyId,
      jobId: job?.id ?? null,
      kind: input.kind,
      technicianId: placement.person.id,
      truckId: placement.truck?.id ?? null,
      startsAt: placement.startsAt,
      endsAt: placement.endsAt,
      estimatedGallons: input.estimatedGallons,
      note: input.note,
      createdBy: input.createdBy,
      createdAt: context.now(),
    })
    .returning()
    .catch((error: unknown) => {
      throw taken(placement.person, error);
    });
  if (!booking) throw new Error("The booking was not saved.");
  if (job) {
    await tx
      .update(jobs)
      .set({ queueId: null, holdUntil: null })
      .where(eq(jobs.id, job.id));
    await writeDiary(context, tx, {
      companyId: input.companyId,
      jobId: job.id,
      kind: "status",
      author: input.author,
      text: `Booked for ${whenLabel(placement.startsAt, placement.company.timeZone)} with ${placement.person.name}${placement.truck ? ` (${placement.truck.name})` : ""}.`,
    });
    if (job.contractId) await advanceContract(tx, job, placement);
    for (const step of bookedSteps) await step(context, tx, job, booking);
  }
  return booking;
}

/** A flexible contract counts from the day its visit is booked. */
async function advanceContract(
  tx: Transaction,
  job: Job,
  placement: Placement,
): Promise<void> {
  if (!job.contractId) return;
  const [contract] = await tx
    .select()
    .from(contracts)
    .where(eq(contracts.id, job.contractId));
  if (!contract || contract.booking !== "flexible") return;
  const date = localDate(placement.startsAt, placement.company.timeZone);
  await tx
    .update(contracts)
    .set({ nextVisitOn: nextDueDate(date, contract.frequency) })
    .where(eq(contracts.id, contract.id));
}

/** Tells the technician about a job of theirs, by text, when the setting is on. */
export async function tellTechnician(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    person: Pick<Person, "id" | "mobile">;
    change: "new" | "moved" | "removed";
    job: Pick<Job, "id">;
    place: string;
    address: string;
    startsAt: Date;
  },
): Promise<void> {
  if (!input.company.textTechnicianOnBooking || !input.person.mobile) return;
  await context.messenger.send(tx, {
    companyId: input.company.id,
    company: input.company.name,
    channel: "text",
    to: input.person.mobile,
    userId: input.person.id,
    content: jobForTechnician({
      company: input.company.name,
      change: input.change,
      place: input.place,
      when: whenLabel(input.startsAt, input.company.timeZone),
      address: input.address,
      url: `${context.config.userUrl}/tech/jobs/${input.job.id}`,
    }),
  });
}

/** Tells the customer the time of the visit, by email and text. */
export async function tellCustomerOfVisit(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    job: Job;
    author: Author;
    startsAt: Date;
    person: Person;
    change: "new" | "moved" | "cancelled";
  },
): Promise<Delivery[]> {
  const { company, job } = input;
  const customer = await customerOf(tx, job);
  const location = await requireLocation(tx, company.id, job.locationId);
  const words = {
    company: company.name,
    name: location.contactName ?? customer.billingName ?? customer.name,
    place: location.name,
    when: whenLabel(input.startsAt, company.timeZone),
  };
  return tellCustomer(context, tx, {
    company,
    jobId: job.id,
    author: input.author,
    what:
      input.change === "cancelled"
        ? "Cancellation sent"
        : input.change === "moved"
          ? "New time sent"
          : "Appointment sent",
    content:
      input.change === "cancelled"
        ? visitCancelled(words)
        : visitBooked({
            ...words,
            technician: input.person.name,
            moved: input.change === "moved",
          }),
    emails: [location.contactEmail, customer.documentsEmail],
    mobile: location.contactPhone ?? customer.billingPhone,
  });
}

/** The place words of a job, for the technician's text. */
export async function placeOf(
  executor: Executor,
  job: Pick<Job, "companyId" | "locationId">,
): Promise<{ place: string; address: string }> {
  const location = await requireLocation(
    executor,
    job.companyId,
    job.locationId,
  );
  return {
    place: location.name,
    address: `${location.address}, ${location.city}`,
  };
}

export async function createBooking(
  context: AppContext,
  user: CurrentUser,
  input: BookingInput,
): Promise<{ booking: BookingView; sent: Delivery[]; warning: string | null }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const job = input.jobId
      ? await lockOpenJob(tx, companyId, input.jobId)
      : null;
    if (input.kind === "visit" && !job) {
      throw badRequest("Check the marked fields.", {
        jobId: "Choose the job to book.",
      });
    }
    if (input.kind !== "visit" && job) {
      throw badRequest("Check the marked fields.", {
        kind: "A disposal run or a survey has no job.",
      });
    }
    const placement = await checkPlacement(tx, companyId, {
      ...input,
      durationMinutes: input.durationMinutes ?? job?.durationMinutes ?? 60,
    });
    const booking = await insertBooking(context, tx, {
      companyId,
      job,
      kind: input.kind,
      placement,
      estimatedGallons: input.estimatedGallons ?? job?.estimatedGallons ?? 0,
      note: input.note,
      createdBy: user.id,
      author: user,
    });
    let sent: Delivery[] = [];
    if (job) {
      const where = await placeOf(tx, job);
      await tellTechnician(context, tx, {
        company: placement.company,
        person: placement.person,
        change: "new",
        job,
        ...where,
        startsAt: placement.startsAt,
      });
      sent = await tellCustomerOfVisit(context, tx, {
        company: placement.company,
        job,
        author: user,
        startsAt: placement.startsAt,
        person: placement.person,
        change: "new",
      });
    }
    const [view] = await describeBookings(tx, placement.company, [booking]);
    if (!view) throw new Error("The booking was not saved.");
    return {
      booking: view,
      sent,
      warning: await truckWarning(tx, placement, booking),
    };
  });
}

/** A full truck is a warning, not a refusal: the office knows its day. */
async function truckWarning(
  tx: Transaction,
  placement: Placement,
  booking: Booking,
): Promise<string | null> {
  if (!placement.truck) return null;
  const date = localDate(booking.startsAt, placement.company.timeZone);
  const rows = await bookingsBetween(
    tx,
    placement.company,
    date,
    addDays(date, 1),
    { live: true },
  );
  const planned = plannedGallons(placement.company, rows);
  const onBoard = await gallonsOnBoard(tx, placement.company.id);
  const used =
    (planned.get(`${placement.truck.id}:${date}`) ?? 0) +
    (onBoard.get(placement.truck.id) ?? 0);
  const capacity = capacityOf(placement.truck);
  return used > capacity
    ? `${placement.truck.name} would carry ${used.toLocaleString("en-US")} gal that day, more than its ${capacity.toLocaleString("en-US")}. Plan a disposal run.`
    : null;
}

/* ---------- Changing and cancelling ---------- */

export type BookingChanges = Partial<
  Pick<
    BookingInput,
    "technicianId" | "truckId" | "date" | "time" | "note" | "estimatedGallons"
  > & { durationMinutes: number }
>;

async function lockBooking(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<Booking> {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.companyId, companyId), eq(bookings.id, id)))
    .for("update");
  if (!booking) throw conflict("This booking does not exist.");
  return booking;
}

export async function updateBooking(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: BookingChanges,
): Promise<{ booking: BookingView; sent: Delivery[]; warning: string | null }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const before = await lockBooking(tx, companyId, id);
    if (before.status !== "scheduled") {
      throw conflict(
        before.status === "handed_back"
          ? "This job was handed back. Decide on it from the board."
          : before.status === "done"
            ? "This visit is done."
            : before.status === "cancelled"
              ? "This booking was cancelled."
              : "The technician is already on the way. Call them instead.",
        undefined,
        "booking_fixed",
      );
    }
    const company = await loadCompany(tx, companyId);
    const minutes = Math.round(
      (before.endsAt.getTime() - before.startsAt.getTime()) / 60_000,
    );
    const placement = await checkPlacement(tx, companyId, {
      technicianId: changes.technicianId ?? before.technicianId,
      truckId: changes.truckId === undefined ? before.truckId : changes.truckId,
      date: changes.date ?? localDate(before.startsAt, company.timeZone),
      time: changes.time ?? localTime(before.startsAt, company.timeZone),
      durationMinutes: changes.durationMinutes ?? minutes,
    });
    const [after] = await tx
      .update(bookings)
      .set({
        technicianId: placement.person.id,
        truckId: placement.truck?.id ?? null,
        startsAt: placement.startsAt,
        endsAt: placement.endsAt,
        ...(changes.note !== undefined && { note: changes.note }),
        ...(changes.estimatedGallons !== undefined &&
          changes.estimatedGallons !== null && {
            estimatedGallons: changes.estimatedGallons,
          }),
      })
      .where(eq(bookings.id, id))
      .returning()
      .catch((error: unknown) => {
        throw taken(placement.person, error);
      });
    if (!after) throw new Error("The booking was not saved.");

    let sent: Delivery[] = [];
    const moved = after.startsAt.getTime() !== before.startsAt.getTime();
    const handedOver = after.technicianId !== before.technicianId;
    if (before.jobId && (moved || handedOver)) {
      const job = await lockOpenJob(tx, companyId, before.jobId);
      const where = await placeOf(tx, job);
      await writeDiary(context, tx, {
        companyId,
        jobId: job.id,
        kind: "status",
        author: user,
        text: handedOver
          ? `Given to ${placement.person.name}, ${whenLabel(after.startsAt, company.timeZone)}.`
          : `Moved to ${whenLabel(after.startsAt, company.timeZone)}.`,
      });
      if (handedOver) {
        const previous = (await listStaff(tx, companyId)).find(
          (person) => person.id === before.technicianId,
        );
        if (previous) {
          await tellTechnician(context, tx, {
            company,
            person: previous,
            change: "removed",
            job,
            ...where,
            startsAt: before.startsAt,
          });
        }
      }
      await tellTechnician(context, tx, {
        company,
        person: placement.person,
        change: handedOver ? "new" : "moved",
        job,
        ...where,
        startsAt: after.startsAt,
      });
      if (moved) {
        sent = await tellCustomerOfVisit(context, tx, {
          company,
          job,
          author: user,
          startsAt: after.startsAt,
          person: placement.person,
          change: "moved",
        });
      }
    }
    const [view] = await describeBookings(tx, company, [after]);
    if (!view) throw new Error("The booking was not saved.");
    return {
      booking: view,
      sent,
      warning: await truckWarning(tx, placement, after),
    };
  });
}

export async function cancelBooking(
  context: AppContext,
  user: CurrentUser,
  id: string,
  options: { tellCustomer: boolean },
): Promise<{ sent: Delivery[] }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const booking = await lockBooking(tx, companyId, id);
    if (!OPEN_STATUSES.includes(booking.status)) {
      throw conflict(
        booking.status === "done"
          ? "This visit is done."
          : "This booking was cancelled already.",
      );
    }
    if (booking.status === "on_site") {
      throw conflict("The technician is on site. Finish or close the job.");
    }
    const company = await loadCompany(tx, companyId);
    await tx
      .update(bookings)
      .set({ status: "cancelled" })
      .where(eq(bookings.id, id));
    let sent: Delivery[] = [];
    if (booking.jobId) {
      const job = await lockOpenJob(tx, companyId, booking.jobId);
      await writeDiary(context, tx, {
        companyId,
        jobId: job.id,
        kind: "status",
        author: user,
        text: `Booking for ${whenLabel(booking.startsAt, company.timeZone)} cancelled. The job waits to be scheduled.`,
      });
      const person = (await listStaff(tx, companyId)).find(
        (item) => item.id === booking.technicianId,
      );
      if (person && booking.status !== "handed_back") {
        await tellTechnician(context, tx, {
          company,
          person,
          change: "removed",
          job,
          ...(await placeOf(tx, job)),
          startsAt: booking.startsAt,
        });
      }
      if (options.tellCustomer && person) {
        sent = await tellCustomerOfVisit(context, tx, {
          company,
          job,
          author: user,
          startsAt: booking.startsAt,
          person,
          change: "cancelled",
        });
      }
    }
    return { sent };
  });
}
