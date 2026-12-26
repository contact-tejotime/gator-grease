import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import {
  bookings,
  customers,
  jobs,
  locations,
  trucks,
  userRoles,
  users,
} from "../../db/schema/index.ts";
import {
  addMinutes,
  localDate,
  localTime,
  minutesOf,
  zonedMoment,
  type DateString,
} from "../../lib/dates.ts";
import { badRequest, notFound } from "../../lib/errors.ts";
import { STAFF_ROLES } from "../../lib/roles.ts";
import type { Company } from "../company/company.ts";
import type { Job } from "../jobs/service.ts";

/* Pieces every part of scheduling needs. */

export type Truck = typeof trucks.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type BookingStatus = Booking["status"];

/** The technician still has to go, or is there. */
export const LIVE_STATUSES: readonly BookingStatus[] = [
  "scheduled",
  "on_my_way",
  "on_site",
];
/** Live, or waiting for the office: the job is not free for another booking. */
export const OPEN_STATUSES: readonly BookingStatus[] = [
  ...LIVE_STATUSES,
  "handed_back",
];

/** The hours of the dispatch board, on the 24-hour clock. */
export const BOARD = { startHour: 7, endHour: 17, slotMinutes: 30 } as const;

export const capacityOf = (truck: Pick<Truck, "tankGallons">) =>
  truck.tankGallons.reduce((sum, gallons) => sum + gallons, 0);

export async function requireTruck(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Truck> {
  const [truck] = await executor
    .select()
    .from(trucks)
    .where(and(eq(trucks.companyId, companyId), eq(trucks.id, id)));
  if (!truck) throw notFound("This truck does not exist.");
  return truck;
}

export function listTrucks(executor: Executor, companyId: string) {
  return executor
    .select()
    .from(trucks)
    .where(and(eq(trucks.companyId, companyId), isNull(trucks.archivedAt)))
    .orderBy(asc(trucks.name));
}

/**
 * Gallons on each truck right now. Module 6 adds the reader that looks at the
 * open truck load; until then every truck is empty.
 */
export type LoadReader = (
  executor: Executor,
  companyId: string,
) => Promise<Map<string, number>>;
export const loadReaders: LoadReader[] = [];

export async function gallonsOnBoard(
  executor: Executor,
  companyId: string,
): Promise<Map<string, number>> {
  const onBoard = new Map<string, number>();
  for (const read of loadReaders) {
    for (const [truckId, gallons] of await read(executor, companyId)) {
      onBoard.set(truckId, (onBoard.get(truckId) ?? 0) + gallons);
    }
  }
  return onBoard;
}

export type Person = {
  id: string;
  name: string;
  initials: string;
  mobile: string | null;
  email: string;
  /** Is suggested for visits. Anyone else is only booked by hand. */
  inField: boolean;
};

/**
 * Who does visits: technicians, and an admin who is the usual driver of a
 * truck. For queries that join users with their roles.
 */
export const worksInField = sql<boolean>`(${userRoles.role} = 'technician' or exists (
  select 1 from ${trucks}
  where ${trucks.defaultDriverId} = ${users.id} and ${trucks.archivedAt} is null
))`;

/** Active staff of the company, the people who do visits first. */
export async function listStaff(
  executor: Executor,
  companyId: string,
): Promise<Person[]> {
  const rows = await executor
    .select({
      id: users.id,
      name: users.name,
      initials: users.initials,
      mobile: users.mobile,
      email: users.email,
      inField: sql<boolean>`bool_or(${worksInField})`,
    })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.status, "active"),
        inArray(userRoles.role, [...STAFF_ROLES]),
      ),
    )
    .groupBy(users.id)
    .orderBy(asc(users.createdAt));
  return rows.sort((a, b) => Number(b.inField) - Number(a.inField));
}

/** A member of staff who can be given a booking. */
export async function requireStaff(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Person> {
  const person = (await listStaff(executor, companyId)).find(
    (item) => item.id === id,
  );
  if (!person) {
    throw badRequest("Check the marked fields.", {
      technicianId: "Choose a member of staff.",
    });
  }
  return person;
}

/** The booking of a job that is live or waiting for the office. */
export async function openBookingOf(
  executor: Executor,
  jobId: string,
): Promise<Booking | null> {
  const [booking] = await executor
    .select()
    .from(bookings)
    .where(
      and(eq(bookings.jobId, jobId), inArray(bookings.status, OPEN_STATUSES)),
    );
  return booking ?? null;
}

export async function requireBooking(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Booking> {
  const [booking] = await executor
    .select()
    .from(bookings)
    .where(and(eq(bookings.companyId, companyId), eq(bookings.id, id)));
  if (!booking) throw notFound("This booking does not exist.");
  return booking;
}

/** The start and end of a visit on a date, at a time where the company is. */
export function windowOf(
  company: Pick<Company, "timeZone">,
  date: DateString,
  time: string,
  durationMinutes: number,
): { startsAt: Date; endsAt: Date } {
  const startsAt = zonedMoment(date, time, company.timeZone);
  return { startsAt, endsAt: addMinutes(startsAt, durationMinutes) };
}

/** Minutes a time lies after the board starts: "08:30" is 90. */
export const boardOffset = (time: string) =>
  minutesOf(time) - BOARD.startHour * 60;

/* ---------- Bookings as the pages show them ---------- */

export type BookingView = {
  id: string;
  kind: Booking["kind"];
  status: Booking["status"];
  jobId: string | null;
  jobNumber: number | null;
  jobStatus: string | null;
  category: Job["category"] | null;
  description: string | null;
  customerId: string | null;
  customer: string | null;
  locationId: string | null;
  location: string | null;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  technicianId: string;
  technician: string;
  truckId: string | null;
  truck: string | null;
  startsAt: Date;
  endsAt: Date;
  /** The calendar date and clock time where the company is. */
  date: DateString;
  time: string;
  durationMinutes: number;
  estimatedGallons: number;
  arrivesAt: Date | null;
  onMyWayAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  note: string | null;
};

export async function describeBookings(
  executor: Executor,
  company: Company,
  rows: Booking[],
): Promise<BookingView[]> {
  if (rows.length === 0) return [];
  const jobIds = rows.flatMap((row) => (row.jobId ? [row.jobId] : []));
  const [jobRows, people, fleet] = await Promise.all([
    jobIds.length > 0
      ? executor
          .select({
            id: jobs.id,
            number: jobs.number,
            status: jobs.status,
            category: jobs.category,
            description: jobs.description,
            customerId: jobs.customerId,
            customer: customers.name,
            locationId: jobs.locationId,
            location: locations.name,
            address: locations.address,
            city: locations.city,
            latitude: locations.latitude,
            longitude: locations.longitude,
          })
          .from(jobs)
          .innerJoin(customers, eq(customers.id, jobs.customerId))
          .innerJoin(locations, eq(locations.id, jobs.locationId))
          .where(inArray(jobs.id, jobIds))
      : [],
    executor
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.companyId, company.id)),
    executor
      .select({ id: trucks.id, name: trucks.name })
      .from(trucks)
      .where(eq(trucks.companyId, company.id)),
  ]);
  return rows.map((row) => {
    const job = jobRows.find((item) => item.id === row.jobId);
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      jobId: row.jobId,
      jobNumber: job?.number ?? null,
      jobStatus: job?.status ?? null,
      category: job?.category ?? null,
      description: job?.description ?? null,
      customerId: job?.customerId ?? null,
      customer: job?.customer ?? null,
      locationId: job?.locationId ?? null,
      location: job?.location ?? null,
      address: job?.address ?? null,
      city: job?.city ?? null,
      latitude: job?.latitude ?? null,
      longitude: job?.longitude ?? null,
      technicianId: row.technicianId,
      technician:
        people.find((person) => person.id === row.technicianId)?.name ?? "",
      truckId: row.truckId,
      truck: fleet.find((truck) => truck.id === row.truckId)?.name ?? null,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      date: localDate(row.startsAt, company.timeZone),
      time: localTime(row.startsAt, company.timeZone),
      durationMinutes: Math.round(
        (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000,
      ),
      estimatedGallons: row.estimatedGallons,
      arrivesAt: row.arrivesAt,
      onMyWayAt: row.onMyWayAt,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      note: row.note,
    };
  });
}

/** The booking of a job as the job card shows it. */
export async function bookingOfJob(
  executor: Executor,
  company: Company,
  jobId: string,
): Promise<BookingView | null> {
  const booking = await openBookingOf(executor, jobId);
  if (!booking) return null;
  const [view] = await describeBookings(executor, company, [booking]);
  return view ?? null;
}
