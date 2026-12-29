import { and, asc, eq, gte, lt, ne } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  bookings,
  closedDays,
  jobs,
  locations,
  users,
} from "../../db/schema/index.ts";
import {
  addDays,
  localDate,
  startOfDay,
  type DateString,
} from "../../lib/dates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { summarizeContracts } from "../contracts/summary.ts";
import { listToSchedule } from "../scheduling/bookings.ts";
import {
  gallonsByDay,
  gallonsOnTrucks,
  invoicesIssued,
  revenueOf,
  sumGallons,
  trucksNow,
  unpaidInvoices,
  type TruckNow,
} from "./figures.ts";
import {
  mondayOf,
  periodRange,
  type DayRange,
  type Period,
} from "./periods.ts";

/*
 * Office 1. The five totals, the trucks on the road, who owes money, and the
 * week. The period changes the jobs, revenue and gallons; the money owed and
 * the contracts are always as they stand today. On Today the revenue and
 * gallons cover the month, as in the design: one day of them says little.
 */

type DayBooking = Awaited<ReturnType<typeof bookingsBetween>>[number];

/** Bookings that are not cancelled, with the restaurant of each visit. */
function bookingsBetween(
  executor: Executor,
  companyId: string,
  timeZone: string,
  range: DayRange,
) {
  return executor
    .select({
      id: bookings.id,
      kind: bookings.kind,
      status: bookings.status,
      technicianId: bookings.technicianId,
      truckId: bookings.truckId,
      startsAt: bookings.startsAt,
      arrivesAt: bookings.arrivesAt,
      startedAt: bookings.startedAt,
      finishedAt: bookings.finishedAt,
      estimatedGallons: bookings.estimatedGallons,
      place: locations.name,
    })
    .from(bookings)
    .leftJoin(jobs, eq(jobs.id, bookings.jobId))
    .leftJoin(locations, eq(locations.id, jobs.locationId))
    .where(
      and(
        eq(bookings.companyId, companyId),
        ne(bookings.status, "cancelled"),
        gte(bookings.startsAt, startOfDay(range.from, timeZone)),
        lt(bookings.startsAt, startOfDay(range.to, timeZone)),
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

/** Visits by where they stand: done, on site, on the way, still to go. */
function countVisits(rows: readonly DayBooking[]) {
  const visits = rows.filter((row) => row.kind === "visit");
  const count = (status: DayBooking["status"]) =>
    visits.filter((row) => row.status === status).length;
  return {
    total: visits.length,
    done: count("done"),
    onSite: count("on_site"),
    onTheWay: count("on_my_way"),
    toGo: count("scheduled") + count("handed_back"),
  };
}

type Person = { id: string; name: string; initials: string };

/** Where each truck is today, and who drives it. */
function roadOf(
  fleet: readonly TruckNow[],
  today: readonly DayBooking[],
  staff: ReadonlyMap<string, Person>,
) {
  return fleet.map((truck) => {
    const own = today.filter((row) => row.truckId === truck.id);
    const current =
      own.find((row) => row.status === "on_site") ??
      own.find((row) => row.status === "on_my_way");
    const next = own.find((row) => row.status === "scheduled");
    const done = own.filter((row) => row.status === "done");
    const shown = current ?? next ?? done.at(-1);
    const driverId = shown?.technicianId ?? truck.defaultDriverId;
    const state = current
      ? current.status === "on_site"
        ? "on_site"
        : "on_the_way"
      : next
        ? done.length > 0
          ? "between_visits"
          : "not_started"
        : done.length > 0
          ? "done"
          : "no_visits";
    const placeOf = (row: DayBooking | undefined) =>
      !row
        ? null
        : row.kind === "disposal_run"
          ? "the disposal facility"
          : (row.place ?? null);
    const visit = current ?? next;
    return {
      truckId: truck.id,
      truck: truck.name,
      capacityGallons: truck.capacityGallons,
      onBoardGallons: truck.onBoardGallons,
      technician: driverId ? (staff.get(driverId) ?? null) : null,
      state,
      place: placeOf(visit),
      /** Since when on site, when expected, or when the next visit starts. */
      at: current
        ? current.status === "on_site"
          ? (current.startedAt ?? current.startsAt)
          : (current.arrivesAt ?? current.startsAt)
        : (next?.startsAt ?? null),
      done: done.length,
      left: own.filter((row) =>
        ["scheduled", "on_my_way", "on_site"].includes(row.status),
      ).length,
    };
  });
}

/** One tile of the week: its visits, gallons, disposal runs and closed day. */
function weekOf(input: {
  week: DayRange;
  today: DateString;
  timeZone: string;
  rows: readonly DayBooking[];
  collected: ReadonlyMap<DateString, number>;
  closed: ReadonlyMap<DateString, string>;
  trucks: ReadonlyMap<string, string>;
  emergenciesToBook: number;
}) {
  const days = [];
  for (
    let date = input.week.from;
    date < input.week.to;
    date = addDays(date, 1)
  ) {
    const own = input.rows.filter(
      (row) => localDate(row.startsAt, input.timeZone) === date,
    );
    const visits = countVisits(own);
    const isSunday = date === addDays(input.week.from, 6);
    if (isSunday && own.length === 0) continue;
    days.push({
      date,
      when:
        date < input.today ? "past" : date === input.today ? "today" : "future",
      closedReason: input.closed.get(date) ?? null,
      visits: visits.total,
      done: visits.done,
      toGo: visits.total - visits.done,
      collectedGallons: input.collected.get(date) ?? 0,
      /** Estimates of the visits still to do. */
      plannedGallons: own
        .filter(
          (row) =>
            row.kind === "visit" &&
            ["scheduled", "on_my_way", "on_site", "handed_back"].includes(
              row.status,
            ),
        )
        .reduce((sum, row) => sum + row.estimatedGallons, 0),
      disposalRuns: own
        .filter((row) => row.kind === "disposal_run")
        .map((row) =>
          row.truckId ? (input.trucks.get(row.truckId) ?? null) : null,
        ),
      emergenciesToBook: date === input.today ? input.emergenciesToBook : 0,
    });
  }
  return days;
}

export async function readDashboard(
  context: AppContext,
  companyId: string,
  period: Period,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const { timeZone } = company;
  const today = todayOf(context, company);
  const range = periodRange(period, today);
  const totalsPeriod: Period = period === "today" ? "month" : period;
  const totalsRange = periodRange(totalsPeriod, today);
  const weekFrom = mondayOf(today);
  const week = { from: weekFrom, to: addDays(weekFrom, 7) };
  const union = (a: DayRange, b: DayRange): DayRange => ({
    from: a.from < b.from ? a.from : b.from,
    to: a.to > b.to ? a.to : b.to,
  });
  const span = union(range, week);
  const [rows, issued, gallons, onTrucks, unpaid, contracts, fleet, people] =
    await Promise.all([
      bookingsBetween(db, companyId, timeZone, span),
      invoicesIssued(db, companyId, totalsRange),
      gallonsByDay(db, companyId, timeZone, union(totalsRange, week)),
      gallonsOnTrucks(db, companyId),
      unpaidInvoices(db, companyId, today),
      summarizeContracts(db, companyId, today),
      trucksNow(db, companyId),
      db
        .select({ id: users.id, name: users.name, initials: users.initials })
        .from(users)
        .where(eq(users.companyId, companyId)),
    ]);
  const [closed, waiting] = await Promise.all([
    db
      .select({ date: closedDays.date, reason: closedDays.reason })
      .from(closedDays)
      .where(
        and(
          eq(closedDays.companyId, companyId),
          gte(closedDays.date, week.from),
          lt(closedDays.date, week.to),
        ),
      ),
    listToSchedule(db, companyId),
  ]);
  const staff = new Map(people.map((person) => [person.id, person]));
  const inRange = (date: DateString, of: DayRange) =>
    date >= of.from && date < of.to;
  const periodRows = rows.filter((row) =>
    inRange(localDate(row.startsAt, timeZone), range),
  );
  const todayRows = rows.filter(
    (row) => localDate(row.startsAt, timeZone) === today,
  );
  const overdue = unpaid.filter((row) => row.state === "overdue");
  const open = contracts.filter((row) => row.status !== "ended");
  const owedFirst = unpaid.slice(0, 3);
  const owedRest = unpaid.slice(3);
  return {
    today,
    timeZone,
    period,
    range,
    /** The days the revenue and gallons cover. */
    totalsPeriod,
    totalsRange,
    jobs: countVisits(periodRows),
    unpaid: {
      cents: unpaid.reduce((sum, row) => sum + row.balanceCents, 0),
      count: unpaid.length,
      overdueCents: overdue.reduce((sum, row) => sum + row.balanceCents, 0),
      overdueCount: overdue.length,
    },
    revenue: revenueOf(issued),
    gallons: {
      ...sumGallons(gallons.filter((day) => inRange(day.date, totalsRange))),
      onTrucks,
    },
    recurring: {
      yearlyCents: open.reduce((sum, row) => sum + row.yearlyCents, 0),
      contracts: open.length,
    },
    road: roadOf(fleet, todayRows, staff),
    owed: {
      invoices: owedFirst.map((row) => ({
        id: row.id,
        label: row.label,
        customer: row.customer,
        place: row.place,
        state: row.state,
        stateText: row.stateText,
        onItsWay: row.onItsWay,
        balanceCents: row.balanceCents,
      })),
      more: {
        count: owedRest.length,
        cents: owedRest.reduce((sum, row) => sum + row.balanceCents, 0),
        overdueCount: owedRest.filter((row) => row.state === "overdue").length,
      },
    },
    week: weekOf({
      week,
      today,
      timeZone,
      rows,
      collected: new Map(gallons.map((day) => [day.date, day.gallons])),
      closed: new Map(closed.map((day) => [day.date, day.reason])),
      trucks: new Map(fleet.map((truck) => [truck.id, truck.name])),
      emergenciesToBook: waiting.filter(
        (job) =>
          job.category === "emergency" &&
          (!job.holdUntil || job.holdUntil <= today),
      ).length,
    }),
    /** One full load of every truck: the scale of the week's bars. */
    fullLoadGallons: fleet.reduce(
      (sum, truck) => sum + truck.capacityGallons,
      0,
    ),
  };
}
