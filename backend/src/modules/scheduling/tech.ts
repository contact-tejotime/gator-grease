import { and, desc, eq, ne } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import {
  bookings,
  handBacks,
  locations,
  truckLoads,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { addDays, timeLabel, zonedMoment } from "../../lib/dates.ts";
import { conflict, notFound } from "../../lib/errors.ts";
import { onMyWay as onMyWayWords } from "../../messages/templates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { requireLocation, trapsOf } from "../customers/service.ts";
import { totalsOf } from "../pricing/rules.ts";
import { setStatus } from "../jobs/actions.ts";
import { writeDiary, type Author } from "../jobs/diary.ts";
import { tellCustomer, type Delivery } from "../jobs/notify.ts";
import {
  customerOf,
  linesOf,
  lockOpenJob,
  requireJob,
  type Job,
} from "../jobs/service.ts";
import { createRecordLink, openRecordLink } from "../links/service.ts";
import { loadLabel } from "../loads/rules.ts";
import { reportProgress } from "../reports/progress.ts";
import { ensureReport } from "../reports/service.ts";
import { bookingsBetween, describeBookings } from "./bookings.ts";
import { LIVE_STATUSES } from "./common.ts";
import { ownBookingOf, REASON_WORDS } from "./handbacks.ts";
import { readTrucks } from "./trucks.ts";

/* The technician's phone: today's list, one job, and the steps on site. */

export async function readToday(context: AppContext, user: CurrentUser) {
  const { db } = context;
  const company = await loadCompany(db, user.companyId);
  const today = todayOf(context, company);
  const rows = await bookingsBetween(db, company, today, addDays(today, 1), {
    technicianId: user.id,
  });
  const list = await describeBookings(
    db,
    company,
    rows.filter((row) => row.status !== "cancelled"),
  );
  const fleet = await readTrucks(db, user.companyId);
  const truckId =
    list.find((item) => item.truckId)?.truckId ??
    fleet.find((truck) => truck.defaultDriverId === user.id)?.id ??
    null;
  const contacts = await db
    .select({
      id: locations.id,
      contactName: locations.contactName,
      contactPhone: locations.contactPhone,
      accessNotes: locations.accessNotes,
    })
    .from(locations)
    .where(eq(locations.companyId, user.companyId));
  const [load] = truckId
    ? await db
        .select({ id: truckLoads.id, number: truckLoads.number })
        .from(truckLoads)
        .where(
          and(eq(truckLoads.truckId, truckId), eq(truckLoads.status, "open")),
        )
    : [];
  return {
    date: today,
    timeZone: company.timeZone,
    technician: { id: user.id, name: user.name },
    truck: fleet.find((truck) => truck.id === truckId) ?? null,
    /** The truck's open load: the disposal run empties it. */
    load: load ? { id: load.id, label: loadLabel(load.number) } : null,
    bookings: list.map((item) => {
      const contact = contacts.find((row) => row.id === item.locationId);
      return {
        ...item,
        contactName: contact?.contactName ?? null,
        contactPhone: contact?.contactPhone ?? null,
        accessNotes: contact?.accessNotes ?? null,
      };
    }),
    nextId:
      list.find((item) => LIVE_STATUSES.includes(item.status))?.id ?? null,
    doneCount: list.filter((item) => item.status === "done").length,
  };
}

/** One job, as the technician sees it. Other technicians' jobs are not there. */
export async function readTechJob(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
) {
  const { db } = context;
  const [booking] = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.jobId, jobId),
        eq(bookings.technicianId, user.id),
        ne(bookings.status, "cancelled"),
      ),
    )
    .orderBy(desc(bookings.createdAt))
    .limit(1);
  if (!booking) throw notFound("This job is not on your list.");
  const company = await loadCompany(db, user.companyId);
  const job = await requireJob(db, user.companyId, jobId);
  const customer = await customerOf(db, job);
  const location = await requireLocation(db, user.companyId, job.locationId);
  const traps = await trapsOf(db, [location.id]);
  const [view] = await describeBookings(db, company, [booking]);
  const [handBack] = await db
    .select({
      reason: handBacks.reason,
      note: handBacks.note,
      at: handBacks.createdAt,
      outcome: handBacks.outcome,
    })
    .from(handBacks)
    .where(eq(handBacks.bookingId, booking.id));
  const lines = company.technicianSeesPrices ? await linesOf(db, jobId) : null;
  const mapsQuery = encodeURIComponent(
    `${location.address}, ${location.city}, ${location.state} ${location.zip ?? ""}`.trim(),
  );
  return {
    job: {
      id: job.id,
      number: job.number,
      status: job.status,
      category: job.category,
      description: job.description,
      instructions: job.instructions,
      frequency: job.frequency,
      durationMinutes: job.durationMinutes,
      estimatedGallons: job.estimatedGallons,
      poNumber: job.poNumber,
    },
    booking: view ?? null,
    customer: { id: customer.id, name: customer.name },
    location: {
      id: location.id,
      name: location.name,
      address: location.address,
      city: location.city,
      state: location.state,
      zip: location.zip,
      latitude: location.latitude,
      longitude: location.longitude,
      contactName: location.contactName,
      contactRole: location.contactRole,
      contactPhone: location.contactPhone,
      managerName: location.managerName,
      managerPhone: location.managerPhone,
      accessNotes: location.accessNotes,
      businessHours: location.businessHours,
      mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`,
    },
    traps: traps.map((trap) => ({
      id: trap.id,
      number: trap.number,
      kind: trap.kind,
      capacityGallons: trap.capacityGallons,
      capacityEstimated: trap.capacityEstimated,
      position: trap.position,
      photoFileId: trap.photoFileId,
    })),
    prices: lines
      ? { lines, ...totalsOf(lines, job.taxRateBasisPoints) }
      : null,
    handBack: handBack
      ? { ...handBack, reasonLabel: REASON_WORDS[handBack.reason] }
      : null,
    report: await reportProgress(db, jobId),
    timeZone: company.timeZone,
  };
}

/** "On my way", with the time the technician expects to arrive. */
export async function sayOnMyWay(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: { arrivesAt: string },
): Promise<{ arrivesAt: Date; url: string; sent: Delivery[] }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const booking = await ownBookingOf(tx, user, jobId, [
      "scheduled",
      "on_my_way",
    ]);
    const job = await lockOpenJob(tx, companyId, jobId);
    const company = await loadCompany(tx, companyId);
    const arrivesAt = zonedMoment(
      todayOf(context, company),
      input.arrivesAt,
      company.timeZone,
    );
    await tx
      .update(bookings)
      .set({
        status: "on_my_way",
        onMyWayAt: booking.onMyWayAt ?? context.now(),
        arrivesAt,
      })
      .where(eq(bookings.id, booking.id));
    const customer = await customerOf(tx, job);
    const location = await requireLocation(tx, companyId, job.locationId);
    const url = await createRecordLink(context, tx, {
      companyId,
      purpose: "visit",
      recordId: booking.id,
    });
    const arrives = timeLabel(arrivesAt, company.timeZone);
    await writeDiary(context, tx, {
      companyId,
      jobId,
      kind: "status",
      author: user,
      text: `On the way. Arrives about ${arrives}.`,
    });
    const sent = await tellCustomer(context, tx, {
      company,
      jobId,
      author: user,
      what: "On my way sent",
      content: onMyWayWords({
        company: company.name,
        name: location.contactName ?? customer.billingName ?? customer.name,
        place: location.name,
        technician: user.name,
        arrives,
        url,
      }),
      emails: [location.contactEmail],
      mobile: location.contactPhone ?? customer.billingPhone,
    });
    return { arrivesAt, url, sent };
  });
}

/**
 * What else happens when a job starts, in the same transaction: module 7
 * makes the draft invoice.
 */
export type StartStep = (
  context: AppContext,
  tx: Transaction,
  input: { job: Job; author: Author },
) => Promise<void>;
export const startSteps: StartStep[] = [];

/** The technician is on site: the job is under way. */
export async function startVisit(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<void> {
  const { companyId } = user;
  await context.db.transaction(async (tx) => {
    const booking = await ownBookingOf(tx, user, jobId, [
      "scheduled",
      "on_my_way",
      "on_site",
    ]);
    if (booking.status === "on_site") return;
    const job = await lockOpenJob(tx, companyId, jobId);
    if (job.status !== "work_order") {
      throw conflict("This job is under way or finished already.");
    }
    await tx
      .update(bookings)
      .set({ status: "on_site", startedAt: context.now() })
      .where(eq(bookings.id, booking.id));
    await setStatus(context, tx, job, "in_progress", user, "Started on site.");
    await ensureReport(context, tx, job, user.id);
    for (const step of startSteps)
      await step(context, tx, { job, author: user });
  });
}

/** The arrival page the customer opens from the "on my way" message. */
export async function readVisit(context: AppContext, token: string) {
  const { companyId, recordId } = await openRecordLink(context, "visit", token);
  const { db } = context;
  const [booking] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.companyId, companyId), eq(bookings.id, recordId)));
  if (!booking?.jobId) throw notFound("This visit does not exist.");
  const company = await loadCompany(db, companyId);
  const job = await requireJob(db, companyId, booking.jobId);
  const location = await requireLocation(db, companyId, job.locationId);
  const [person] = await db
    .select({ name: users.name, mobile: users.mobile })
    .from(users)
    .where(eq(users.id, booking.technicianId));
  return {
    company: {
      name: company.name,
      phone: company.phone,
      timeZone: company.timeZone,
    },
    place: `${location.name}, ${location.address}, ${location.city}`,
    description: job.description,
    technician: {
      name: person?.name ?? "Technician",
      phone: person?.mobile ?? null,
    },
    status: booking.status,
    startsAt: booking.startsAt,
    arrivesAt: booking.arrivesAt,
    startedAt: booking.startedAt,
    finishedAt: booking.finishedAt,
    /** The arrival time is shown while the technician is on the way. */
    live: booking.status === "on_my_way",
  };
}
