import { and, eq, inArray } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  bookings,
  customers,
  handBacks,
  jobs,
  locations,
  userRoles,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { whenLabel, type DateString } from "../../lib/dates.ts";
import { conflict, notFound } from "../../lib/errors.ts";
import { handBackNotice } from "../../messages/templates.ts";
import { loadCompany, type Company } from "../company/company.ts";
import { writeDiary } from "../jobs/diary.ts";
import type { Delivery } from "../jobs/notify.ts";
import { lockOpenJob, requireJob } from "../jobs/service.ts";
import {
  describeBookings,
  insertBooking,
  placeOf,
  suggestTimes,
  tellCustomerOfVisit,
  tellTechnician,
  type BookingView,
} from "./bookings.ts";
import {
  listStaff,
  requireStaff,
  requireTruck,
  windowOf,
  type Booking,
} from "./common.ts";
import { readTrucks } from "./trucks.ts";

/* "Cannot do this job": the technician gives it back, the office decides. */

export type HandBackReason = (typeof handBacks.$inferSelect)["reason"];

export const REASON_WORDS: Record<HandBackReason, string> = {
  truck_full: "Truck is full",
  running_late: "Running late",
  no_site_access: "No access to the site",
  equipment_problem: "Equipment problem",
  not_available: "Not available",
  other: "Other",
};

/** The technician's own live booking of a job. */
export async function ownBookingOf(
  executor: Executor,
  user: CurrentUser,
  jobId: string,
  statuses: readonly Booking["status"][],
): Promise<Booking> {
  const [booking] = await executor
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.jobId, jobId),
        eq(bookings.technicianId, user.id),
        inArray(bookings.status, statuses),
      ),
    )
    .for("update");
  if (!booking) throw notFound("This job is not on your list.");
  return booking;
}

/** Emails everyone in the office. The owner is in the office too. */
async function tellOffice(
  context: AppContext,
  tx: Executor,
  company: Company,
  content: ReturnType<typeof handBackNotice>,
): Promise<void> {
  const people = await tx
    .select({ id: users.id, email: users.email })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(users.companyId, company.id),
        eq(users.status, "active"),
        inArray(userRoles.role, ["owner", "office"]),
      ),
    )
    .groupBy(users.id);
  for (const person of people) {
    await context.messenger.send(tx, {
      companyId: company.id,
      company: company.name,
      channel: "email",
      to: person.email,
      userId: person.id,
      content,
    });
  }
}

export async function handBackJob(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: { reason: HandBackReason; note: string | null },
): Promise<void> {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const booking = await ownBookingOf(tx, user, jobId, [
      "scheduled",
      "on_my_way",
    ]);
    const job = await lockOpenJob(tx, companyId, jobId);
    const company = await loadCompany(tx, companyId);
    await tx
      .update(bookings)
      .set({ status: "handed_back" })
      .where(eq(bookings.id, booking.id));
    await tx.insert(handBacks).values({
      companyId,
      bookingId: booking.id,
      jobId,
      technicianId: user.id,
      reason: input.reason,
      note: input.note,
      createdAt: context.now(),
    });
    const where = await placeOf(tx, job);
    await writeDiary(context, tx, {
      companyId,
      jobId,
      kind: "status",
      author: user,
      text: `Handed back: ${REASON_WORDS[input.reason].toLowerCase()}.${input.note ? ` ${input.note}` : ""}`,
    });
    await tellOffice(
      context,
      tx,
      company,
      handBackNotice({
        company: company.name,
        technician: user.name,
        number: job.number,
        place: where.place,
        when: whenLabel(booking.startsAt, company.timeZone),
        reason: REASON_WORDS[input.reason].toLowerCase(),
        note: input.note,
        url: `${context.config.adminUrl}/dispatch/handed-back/${jobId}`,
      }),
    );
  });
}

/** The decision page: what happened, and the times that are free. */
export async function readHandBack(
  context: AppContext,
  companyId: string,
  jobId: string,
) {
  const { db } = context;
  const job = await requireJob(db, companyId, jobId);
  const company = await loadCompany(db, companyId);
  const [row] = await db
    .select({
      id: handBacks.id,
      bookingId: handBacks.bookingId,
      technicianId: handBacks.technicianId,
      technician: users.name,
      reason: handBacks.reason,
      note: handBacks.note,
      at: handBacks.createdAt,
      outcome: handBacks.outcome,
      decidedAt: handBacks.decidedAt,
    })
    .from(handBacks)
    .innerJoin(users, eq(users.id, handBacks.technicianId))
    .innerJoin(bookings, eq(bookings.id, handBacks.bookingId))
    .where(and(eq(handBacks.jobId, jobId), eq(bookings.status, "handed_back")));
  if (!row) throw notFound("This job is not waiting for a decision.");
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, row.bookingId));
  const [place] = await db
    .select({
      customer: customers.name,
      location: locations.name,
      address: locations.address,
      city: locations.city,
    })
    .from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(eq(jobs.id, jobId));
  const [views, staff, fleet, suggestions] = await Promise.all([
    booking ? describeBookings(db, company, [booking]) : [],
    listStaff(db, companyId),
    readTrucks(db, companyId),
    suggestTimes(context, companyId, jobId),
  ]);
  return {
    job: {
      id: job.id,
      number: job.number,
      category: job.category,
      description: job.description,
      durationMinutes: job.durationMinutes,
      estimatedGallons: job.estimatedGallons,
      ...place,
    },
    booking: views[0] ?? null,
    handBack: {
      ...row,
      reasonLabel: REASON_WORDS[row.reason],
    },
    options: suggestions.options,
    staff: staff
      .filter((person) => person.roles.includes("technician"))
      .map((person) => ({
        id: person.id,
        name: person.name,
        truckId:
          fleet.find((truck) => truck.defaultDriverId === person.id)?.id ??
          null,
      })),
    trucks: fleet,
    timeZone: company.timeZone,
  };
}

export type HandBackDecision =
  | { outcome: "rescheduled"; date: DateString; time: string }
  | {
      outcome: "reassigned";
      technicianId: string;
      truckId: string | null;
      date: DateString;
      time: string;
    };

/** Gives the job another time, or another technician. */
export async function decideHandBack(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  decision: HandBackDecision,
): Promise<{ booking: BookingView; sent: Delivery[] }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, companyId, jobId);
    const [old] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.jobId, jobId), eq(bookings.status, "handed_back")))
      .for("update");
    if (!old) throw conflict("This job is not waiting for a decision.");
    const company = await loadCompany(tx, companyId);
    const technicianId =
      decision.outcome === "reassigned"
        ? decision.technicianId
        : old.technicianId;
    const truckId =
      decision.outcome === "reassigned" ? decision.truckId : old.truckId;
    const person = await requireStaff(tx, companyId, technicianId);
    const truck = truckId ? await requireTruck(tx, companyId, truckId) : null;
    const minutes = Math.round(
      (old.endsAt.getTime() - old.startsAt.getTime()) / 60_000,
    );
    const placement = {
      company,
      person,
      truck,
      ...windowOf(company, decision.date, decision.time, minutes),
    };
    await tx
      .update(bookings)
      .set({ status: "cancelled" })
      .where(eq(bookings.id, old.id));
    const fresh = await insertBooking(context, tx, {
      companyId,
      job,
      kind: "visit",
      placement,
      estimatedGallons: old.estimatedGallons,
      note: old.note,
      createdBy: user.id,
      author: user,
    });
    await tx
      .update(handBacks)
      .set({
        outcome: decision.outcome,
        decidedBy: user.id,
        decidedAt: context.now(),
      })
      .where(eq(handBacks.bookingId, old.id));
    const where = await placeOf(tx, job);
    await tellTechnician(context, tx, {
      company,
      person,
      change: decision.outcome === "reassigned" ? "new" : "moved",
      job,
      ...where,
      startsAt: fresh.startsAt,
    });
    const sent = await tellCustomerOfVisit(context, tx, {
      company,
      job,
      author: user,
      startsAt: fresh.startsAt,
      person,
      change: "moved",
    });
    const [view] = await describeBookings(tx, company, [fresh]);
    if (!view) throw new Error("The booking was not saved.");
    return { booking: view, sent };
  });
}
