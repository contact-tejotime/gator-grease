import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  bookings,
  contracts,
  disposalReports,
  invoices,
  jobs,
  loadPickups,
  manifests,
  serviceReports,
  truckLoads,
} from "../src/db/schema/index.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import { mondayOf } from "../src/modules/dashboard/periods.ts";
import { createTestApp, errorOf, type TestUser } from "./helpers.ts";
import { addPlace, addPrices, finishVisit } from "./records.ts";

/*
 * Module 9: the dashboard, the sidebar counts and the owner's reports. They
 * only read, so the test makes the records through the API, then moves a
 * few dates in the database to make an invoice late or a load short.
 */

const test = await createTestApp();
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type Place = { customerId: string; locationId: string; name: string };

type Dashboard = {
  today: string;
  period: string;
  range: { from: string; to: string };
  totalsPeriod: string;
  totalsRange: { from: string; to: string };
  jobs: {
    total: number;
    done: number;
    onSite: number;
    onTheWay: number;
    toGo: number;
  };
  unpaid: {
    cents: number;
    count: number;
    overdueCents: number;
    overdueCount: number;
  };
  revenue: { cents: number; jobs: number; averageCents: number | null };
  gallons: { gallons: number; jobs: number; onTrucks: number };
  recurring: { yearlyCents: number; contracts: number };
  road: (Record<string, unknown> & {
    truck: string;
    state: string;
    place: string | null;
    technician: { name: string; initials: string } | null;
  })[];
  owed: {
    invoices: { id: string; label: string; customer: string; state: string }[];
    more: { count: number; cents: number; overdueCount: number };
  };
  week: (Record<string, unknown> & { date: string; when: string })[];
  fullLoadGallons: number;
};
type Item = Record<string, unknown> & { kind: string };

const TZ = "America/New_York";
const today = () => localDate(test.context.now(), TZ);

let companyId: string;
let owner: Call;
let office: Call;
let luis: TestUser;
let luisPhone: Call;
let cleaningId: string;
let truckId: string;
let bayside: Place;
let palm: Place;
let harbor: Place;
let otherOffice: Call;
let otherCleaningId: string;
let quietOwner: Call;

let slot = 0;
/** A booking time today or later, a new hour each time. */
const nextSlot = (days = 0) => ({
  date: addDays(today(), days),
  time: `${String(6 + (slot++ % 12)).padStart(2, "0")}:00`,
});

async function workOrder(place: Place, call = office, category?: string) {
  const made = await call("post", "/jobs", {
    locationId: place.locationId,
    templateId: call === otherOffice ? otherCleaningId : cleaningId,
    ...(category && { category }),
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const job = (made.body as { job: Json & { number: number } }).job;
  await call("post", `/jobs/${job.id}/make-work-order`).expect(204);
  return job;
}

async function book(jobId: string, days = 0) {
  const booked = await office("post", "/bookings", {
    jobId,
    technicianId: luis.id,
    truckId,
    ...nextSlot(days),
  });
  expect(booked.status, JSON.stringify(booked.body)).toBe(201);
}

const read = async <T>(call: Call, path: string): Promise<T> => {
  const answer = await call("get", path);
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as T;
};
const dashboardOf = (call = office, period?: string) =>
  read<Dashboard>(call, `/dashboard${period ? `?period=${period}` : ""}`);
const needsOf = async (call = office) =>
  (await read<{ items: Item[] }>(call, "/dashboard/needs-you")).items;

/** The live invoice of a job. */
async function invoiceOfJob(jobId: string) {
  const job = await read<{ invoice: { id: string } | null }>(
    office,
    `/jobs/${jobId}`,
  );
  if (!job.invoice) throw new Error("The job has no invoice.");
  return (
    await read<{
      invoice: Json & {
        label: string;
        subtotalCents: number;
        taxCents: number;
        totalCents: number;
      };
    }>(office, `/invoices/${job.invoice.id}`)
  ).invoice;
}

/** Jobs made in the first tests, used by the later ones. */
const made = {} as Record<
  "done" | "onSite" | "booked" | "tomorrow",
  Json & { number: number }
>;

beforeAll(async () => {
  const company = await test.createCompany("Dashboard Grease");
  companyId = company.id;
  owner = await test.as(
    await test.createUser(companyId, ["owner"], { name: "Mitul" }),
  );
  office = await test.as(
    await test.createUser(companyId, ["office"], { name: "Drashya" }),
  );
  luis = await test.createUser(companyId, ["technician"], {
    name: "Luis Ramos",
  });
  luisPhone = await test.as(luis);
  await test.createUser(companyId, ["technician"], { name: "Jay" });
  ({ cleaningId } = await addPrices(owner));
  const truck = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [1000],
    defaultDriverId: luis.id,
  });
  truckId = (truck.body as Json).id;
  bayside = await addPlace(office, [100]);
  palm = await addPlace(office, [100]);
  harbor = await addPlace(office, [100]);

  const other = await test.createCompany("Other Dashboard Grease");
  otherOffice = await test.as(
    await test.createUser(other.id, ["office"], { name: "Other Office" }),
  );
  ({ cleaningId: otherCleaningId } = await addPrices(
    await test.as(
      await test.createUser(other.id, ["owner"], { name: "Other Owner" }),
    ),
  ));
  const quiet = await test.createCompany("Quiet Grease");
  quietOwner = await test.as(
    await test.createUser(quiet.id, ["owner"], { name: "Quiet Owner" }),
  );
});

describe("a company with no records yet", () => {
  it("shows nothing to do and zeros", async () => {
    const board = await dashboardOf(quietOwner);
    expect(board).toMatchObject({
      period: "today",
      range: { from: today(), to: addDays(today(), 1) },
      totalsPeriod: "month",
      jobs: { total: 0, done: 0, onSite: 0, onTheWay: 0, toGo: 0 },
      unpaid: { cents: 0, count: 0, overdueCents: 0, overdueCount: 0 },
      revenue: { cents: 0, jobs: 0, averageCents: null },
      gallons: { gallons: 0, jobs: 0, onTrucks: 0 },
      recurring: { yearlyCents: 0, contracts: 0 },
      road: [],
      owed: { invoices: [], more: { count: 0, cents: 0, overdueCount: 0 } },
      fullLoadGallons: 0,
    });
    // Monday to Saturday; Sunday shows only when something is booked.
    expect(board.week.map((day) => day.date)).toEqual(
      [0, 1, 2, 3, 4, 5].map((days) => addDays(mondayOf(today()), days)),
    );
    expect(await needsOf(quietOwner)).toEqual([]);
    expect(await read(quietOwner, "/nav-counts")).toEqual({
      jobs: 0,
      dispatch: 0,
      loads: 0,
    });
    const revenue = await read<Json>(quietOwner, "/reports/revenue");
    expect(revenue).toMatchObject({
      range: { from: null, to: null },
      totals: { invoices: 0, subtotalCents: 0, averageCents: null },
      customers: [],
    });
  });
});

describe("the dashboard", () => {
  it("counts today's visits by where they stand", async () => {
    made.done = await workOrder(bayside);
    await book(made.done.id);
    await luisPhone("post", `/tech/jobs/${made.done.id}/start`).expect(204);
    await finishVisit(luisPhone, made.done.id, { gallons: 80, today: today() });
    made.onSite = await workOrder(palm);
    await book(made.onSite.id);
    await luisPhone("post", `/tech/jobs/${made.onSite.id}/start`).expect(204);
    made.booked = await workOrder(harbor);
    await book(made.booked.id);

    const invoice = await invoiceOfJob(made.done.id);
    const board = await dashboardOf();
    expect(board.jobs).toEqual({
      total: 3,
      done: 1,
      onSite: 1,
      onTheWay: 0,
      toGo: 1,
    });
    expect(board.revenue).toEqual({
      cents: invoice.subtotalCents,
      jobs: 1,
      averageCents: invoice.subtotalCents,
    });
    expect(board.gallons).toEqual({ gallons: 80, jobs: 1, onTrucks: 80 });
    expect(board.unpaid).toEqual({
      cents: invoice.totalCents,
      count: 1,
      overdueCents: 0,
      overdueCount: 0,
    });
    expect(board.owed.invoices).toEqual([
      expect.objectContaining({
        id: invoice.id,
        label: invoice.label,
        customer: bayside.name,
      }),
    ]);
    expect(board.road).toEqual([
      expect.objectContaining({
        truck: "Truck 1",
        state: "on_site",
        place: palm.name,
        technician: expect.objectContaining({
          name: "Luis Ramos",
        }) as unknown,
        onBoardGallons: 80,
        capacityGallons: 1000,
        done: 1,
        left: 2,
      }),
    ]);
    expect(board.fullLoadGallons).toBe(1000);
    expect(board.week.find((day) => day.date === today())).toMatchObject({
      when: "today",
      visits: 3,
      done: 1,
      toGo: 2,
      collectedGallons: 80,
      plannedGallons: 200,
    });
  });

  it("changes the jobs, revenue and gallons with the period", async () => {
    made.tomorrow = await workOrder(bayside);
    await book(made.tomorrow.id, 1);
    const tomorrow = addDays(today(), 1);
    // On Today the revenue and gallons cover the month.
    const firstOfMonth = `${today().slice(0, 7)}-01`;
    const daily = await dashboardOf(office);
    expect(daily.totalsPeriod).toBe("month");
    expect(daily.totalsRange.from).toBe(firstOfMonth);
    expect(daily.jobs.total).toBe(3);
    for (const period of ["week", "month"]) {
      const board = await dashboardOf(office, period);
      expect(board.period).toBe(period);
      expect(board.totalsPeriod).toBe(period);
      expect(board.totalsRange).toEqual(board.range);
      const { from, to } = board.range;
      expect(from <= today() && today() < to).toBe(true);
      const tomorrowCounts = from <= tomorrow && tomorrow < to;
      expect(board.jobs.total).toBe(tomorrowCounts ? 4 : 3);
      expect(board.gallons.gallons).toBe(80);
    }
    expect((await dashboardOf(office, "week")).range.from).toBe(
      mondayOf(today()),
    );
    expect((await dashboardOf(office, "month")).range.from).toBe(
      `${today().slice(0, 7)}-01`,
    );
    const wrong = await office("get", "/dashboard?period=year");
    expect(wrong.status).toBe(400);
    expect(errorOf(wrong).fields?.period).toBeDefined();
  });

  it("lists each kind of work that waits for the office", async () => {
    expect(await needsOf()).toEqual([]);

    // An invoice five days late, its report held.
    const late = await invoiceOfJob(made.done.id);
    await test.db
      .update(invoices)
      .set({ dueOn: addDays(today(), -5) })
      .where(eq(invoices.id, late.id));
    // The manifest of that visit, ready to send within 9 days.
    await test.db
      .update(manifests)
      .set({ status: "ready_to_send", dueOn: addDays(today(), 9) })
      .where(eq(manifests.jobId, made.done.id));
    // Two jobs to book, one an emergency; a third is held for 3 days.
    const waiting = await workOrder(palm);
    const emergency = await workOrder(harbor, office, "emergency");
    const held = await workOrder(bayside);
    await test.db
      .update(jobs)
      .set({ holdUntil: addDays(today(), 3) })
      .where(eq(jobs.id, held.id));
    // The load was emptied at the facility 4 gallons short.
    const [load] = await test.db
      .select({ id: truckLoads.id })
      .from(truckLoads)
      .innerJoin(loadPickups, eq(loadPickups.loadId, truckLoads.id))
      .where(eq(loadPickups.jobId, made.done.id));
    if (!load) throw new Error("The visit is on no load.");
    await test.db
      .update(truckLoads)
      .set({ status: "disposed" })
      .where(eq(truckLoads.id, load.id));
    await test.db.insert(disposalReports).values({
      companyId,
      loadId: load.id,
      disposedOn: today(),
      gallonsReceived: 76,
      takenBy: luis.id,
      recordedBy: luis.id,
      recordedAt: test.context.now(),
    });
    // A paid invoice whose report did not go out.
    await finishVisit(luisPhone, made.onSite.id, {
      gallons: 80,
      today: today(),
    });
    const paid = await invoiceOfJob(made.onSite.id);
    await office("post", `/invoices/${paid.id}/payments`, {
      amountCents: paid.totalCents,
      method: "check",
      paidOn: today(),
      reference: "1203",
    }).expect(201);
    await test.db
      .update(serviceReports)
      .set({ status: "held", sentAt: null })
      .where(eq(serviceReports.jobId, made.onSite.id));
    // A contract renewing in 20 days.
    const contract = await office("post", "/contracts", {
      locationId: harbor.locationId,
      templateId: cleaningId,
      frequency: "monthly",
      startsOn: today(),
      signedOn: today(),
    });
    expect(contract.status, JSON.stringify(contract.body)).toBe(201);
    const contractId = (contract.body as Json).id;
    await test.db
      .update(contracts)
      .set({ renewsOn: addDays(today(), 20) })
      .where(eq(contracts.id, contractId));
    // Its first visit was planned as a job; with that job cancelled, the
    // visit is due again with no job.
    await test.db
      .update(jobs)
      .set({ status: "cancelled", closedAt: test.context.now() })
      .where(eq(jobs.contractId, contractId));
    // A quote with no answer yet.
    const quoted = await office("post", "/jobs", {
      locationId: palm.locationId,
      templateId: cleaningId,
    });
    const quoteJob = (quoted.body as { job: Json & { number: number } }).job;
    await office("post", `/jobs/${quoteJob.id}/send-quote`, {
      email: "ken@diner.test",
      mobile: null,
    }).expect(200);

    const items = await needsOf();
    expect(items.map((item) => item.kind)).toEqual([
      "invoice_overdue",
      "manifests_to_send",
      "jobs_to_book",
      "load_difference",
      "reports_held",
      "contracts_renewing",
      "quotes_waiting",
    ]);
    const kind = (name: string) => items.find((item) => item.kind === name);
    expect(kind("invoice_overdue")).toMatchObject({
      count: 1,
      cents: late.totalCents,
      invoice: {
        id: late.id,
        label: late.label,
        customer: bayside.name,
        daysOverdue: 5,
        reportsHeld: 1,
      },
    });
    expect(kind("manifests_to_send")).toMatchObject({
      count: 1,
      dueOn: addDays(today(), 9),
      daysLeft: 9,
    });
    expect(kind("jobs_to_book")).toMatchObject({
      count: 2,
      emergencies: 1,
      handedBack: 0,
      dueContracts: 1,
      first: [
        { number: emergency.number, place: harbor.name, emergency: true },
        { number: waiting.number, place: palm.name, emergency: false },
      ],
    });
    expect(kind("load_difference")).toMatchObject({
      count: 1,
      load: {
        id: load.id,
        truck: "Truck 1",
        collectedGallons: 80,
        receivedGallons: 76,
        gapGallons: 4,
      },
    });
    expect(kind("reports_held")).toMatchObject({
      count: 1,
      invoices: 1,
      invoice: { id: paid.id, label: paid.label, customer: palm.name },
    });
    const { yearlyCents: yearly } = await read<{ yearlyCents: number }>(
      office,
      `/contracts/${contractId}`,
    );
    expect(kind("contracts_renewing")).toMatchObject({
      count: 1,
      yearlyCents: yearly,
      renewsOn: addDays(today(), 20),
    });
    expect(kind("quotes_waiting")).toMatchObject({
      count: 1,
      oldest: { jobId: quoteJob.id, number: quoteJob.number, place: palm.name },
    });

    // The money owed and the contracts on the dashboard agree.
    const board = await dashboardOf();
    expect(board.unpaid).toEqual({
      cents: late.totalCents,
      count: 1,
      overdueCents: late.totalCents,
      overdueCount: 1,
    });
    expect(board.recurring).toEqual({ yearlyCents: yearly, contracts: 1 });

    // Releasing the report from the dashboard clears its line.
    await office("post", `/invoices/${paid.id}/release-report`).expect(200);
    expect((await needsOf()).map((item) => item.kind)).not.toContain(
      "reports_held",
    );
  });

  it("counts beside the sidebar links what the pages list", async () => {
    const customer = await test.createUser(companyId, ["customer"], {
      name: "Ken Wu",
      customerId: bayside.customerId,
    });
    const portal = await test.as(customer);
    await portal("post", "/portal/service-requests", {
      locationId: bayside.locationId,
      note: "The kitchen smells of grease.",
    }).expect(201);
    expect(await read(office, "/nav-counts")).toEqual({
      jobs: 1,
      dispatch: 2,
      loads: 1,
    });
    expect(await read(owner, "/nav-counts")).toEqual({
      jobs: 1,
      dispatch: 2,
      loads: 1,
    });
  });

  it("keeps each company to itself", async () => {
    const theirs = await addPlace(otherOffice, [100]);
    await workOrder(theirs, otherOffice);
    const items = await needsOf(otherOffice);
    expect(items).toEqual([
      expect.objectContaining({ kind: "jobs_to_book", count: 1 }),
    ]);
    const board = await dashboardOf(otherOffice);
    expect(board).toMatchObject({
      jobs: { total: 0 },
      unpaid: { count: 0 },
      revenue: { cents: 0 },
      road: [],
    });
    expect(await read(otherOffice, "/nav-counts")).toEqual({
      jobs: 0,
      dispatch: 1,
      loads: 0,
    });
    const report = await read<{ customers: unknown[] }>(
      otherOffice,
      "/reports/revenue",
    );
    expect(report.customers).toEqual([]);
    // Ours still counts only its own two jobs to book.
    expect(
      (await needsOf()).find((item) => item.kind === "jobs_to_book"),
    ).toMatchObject({ count: 2 });
  });
});

const csvOf = async (path: string) => {
  const answer = await office("get", path).buffer(true);
  expect(answer.status, answer.text).toBe(200);
  expect(answer.headers["content-type"]).toBe("text/csv; charset=utf-8");
  return {
    disposition: answer.headers["content-disposition"] as string,
    lines: answer.text
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\r\n"),
  };
};

describe("the reports", () => {
  it("adds up the revenue of each customer, and writes it as CSV", async () => {
    const day = today();
    const first = await invoiceOfJob(made.done.id);
    const second = await invoiceOfJob(made.onSite.id);
    const report = await read<Json & { totals: Json; customers: Json[] }>(
      office,
      `/reports/revenue?from=${day}&to=${day}`,
    );
    expect(report.range).toEqual({ from: day, to: day });
    expect(report.totals).toEqual({
      invoices: 2,
      jobs: 2,
      subtotalCents: first.subtotalCents + second.subtotalCents,
      taxCents: first.taxCents + second.taxCents,
      totalCents: first.totalCents + second.totalCents,
      paidCents: second.totalCents,
      owedCents: first.totalCents,
      averageCents: Math.round(
        (first.subtotalCents + second.subtotalCents) / 2,
      ),
    });
    expect(report.customers.map((row) => row.customer).sort()).toEqual(
      [bayside.name, palm.name].sort(),
    );
    expect(report.chart).toEqual([
      {
        from: day,
        to: addDays(day, 1),
        size: "day",
        cents: first.subtotalCents + second.subtotalCents,
        jobs: 2,
      },
    ]);

    const file = await csvOf(`/reports/revenue.csv?from=${day}&to=${day}`);
    expect(file.disposition).toBe(
      `attachment; filename=revenue-by-customer-${day}-to-${day}.csv`,
    );
    expect(file.lines[0]).toBe(
      "Customer,Invoices,Jobs,Before tax,Tax,Total,Paid,Owed",
    );
    const dollars = (cents: number) => String(cents / 100);
    expect(file.lines).toContain(
      [
        palm.name,
        1,
        1,
        dollars(second.subtotalCents),
        dollars(second.taxCents),
        dollars(second.totalCents),
        dollars(second.totalCents),
        "0",
      ].join(","),
    );

    // An invoice sent 40 days ago leaves this day, and stays in "all".
    await test.db
      .update(invoices)
      .set({ issuedOn: addDays(day, -40) })
      .where(eq(invoices.id, first.id));
    const now = await read<{ customers: Json[] }>(
      office,
      `/reports/revenue?from=${day}&to=${day}`,
    );
    expect(now.customers.map((row) => row.customer)).toEqual([palm.name]);
    const all = await read<{ totals: Json; chart: Json[] }>(
      office,
      "/reports/revenue",
    );
    expect(all.totals).toMatchObject({ invoices: 2 });
    expect(all.chart[0]).toMatchObject({
      from: addDays(day, -40),
      size: "week",
    });
    expect(
      all.chart.reduce((sum, column) => sum + Number(column.cents), 0),
    ).toBe(first.subtotalCents + second.subtotalCents);
  });

  it("checks the days asked for", async () => {
    const day = today();
    const backwards = await office(
      "get",
      `/reports/gallons?from=${day}&to=${addDays(day, -1)}`,
    );
    expect(backwards.status).toBe(400);
    expect(errorOf(backwards).fields?.to).toBe(
      "Choose a last day on or after the first.",
    );
    for (const from of ["2026-13-01", "yesterday", "1999-12-31"]) {
      const wrong = await office("get", `/reports/technicians?from=${from}`);
      expect(wrong.status).toBe(400);
      expect(errorOf(wrong).fields?.from).toBeDefined();
    }
    expect(
      (await office("get", `/reports/receivables.csv?to=2100-01-01`)).status,
    ).toBe(400);
  });

  it("sums the gallons collected and disposed", async () => {
    const day = today();
    const report = await read<{
      totals: Json;
      loads: Json[];
      chart: Json[];
    }>(office, `/reports/gallons?from=${day}&to=${day}`);
    expect(report.totals).toEqual({
      collectedGallons: 160,
      jobs: 2,
      averageGallons: 80,
      loads: 1,
      disposedGallons: 76,
      gapGallons: 4,
      // The second visit went on a new load: the first was emptied.
      onTrucksGallons: 80,
    });
    expect(report.loads).toEqual([
      expect.objectContaining({
        truck: "Truck 1",
        disposedOn: day,
        jobs: 1,
        collectedGallons: 80,
        receivedGallons: 76,
        gapGallons: 4,
        status: "disposed",
      }),
    ]);
    expect(report.chart).toEqual([
      expect.objectContaining({ from: day, gallons: 160, jobs: 2 }),
    ]);
    const file = await csvOf(`/reports/gallons.csv?from=${day}&to=${day}`);
    expect(file.disposition).toContain(
      `gallons-and-disposal-${day}-to-${day}.csv`,
    );
    expect(file.lines[0]).toBe(
      "Load,Truck,Disposed on,Ticket,Jobs,Collected gallons,Received gallons,Difference,Status",
    );
    expect(file.lines[1]).toMatch(
      new RegExp(`^L-\\d+,Truck 1,${day},,1,80,76,4,To close$`),
    );
  });

  it("counts each technician's visits and hours", async () => {
    const day = today();
    // Luis spent 45 minutes at the first restaurant.
    await test.db
      .update(bookings)
      .set({ startedAt: sql`${bookings.finishedAt} - interval '45 minutes'` })
      .where(
        and(eq(bookings.jobId, made.done.id), eq(bookings.status, "done")),
      );
    const report = await read<{ totals: Json; technicians: Json[] }>(
      office,
      `/reports/technicians?from=${day}&to=${day}`,
    );
    expect(report.technicians).toEqual([
      expect.objectContaining({
        name: "Luis Ramos",
        visits: 2,
        onSiteMinutes: 45,
        // Three visits of an hour booked today; tomorrow's is not counted.
        bookedMinutes: 180,
        gallons: 160,
        handedBack: 0,
        disposalRuns: 1,
      }),
      expect.objectContaining({
        name: "Jay",
        visits: 0,
        onSiteMinutes: 0,
        bookedMinutes: 0,
        gallons: 0,
      }),
    ]);
    expect(report.totals).toMatchObject({ visits: 2, gallons: 160 });
    const file = await csvOf(`/reports/technicians.csv?from=${day}&to=${day}`);
    expect(file.lines).toEqual([
      "Technician,Visits done,Hours on site,Hours booked,Gallons,Handed back,Disposal runs",
      "Luis Ramos,2,0.75,3,160,0,1",
      "Jay,0,0,0,0,0,0",
    ]);
  });

  it("ages the invoices still unpaid", async () => {
    const late = await invoiceOfJob(made.done.id);
    const report = await read<{
      totals: Json;
      aging: Json[];
      invoices: Json[];
    }>(office, "/reports/receivables");
    expect(report.totals).toEqual({
      cents: late.totalCents,
      count: 1,
      overdueCents: late.totalCents,
      overdueCount: 1,
    });
    expect(report.aging).toEqual([
      { age: "not_due", cents: 0, count: 0 },
      { age: "1_30", cents: late.totalCents, count: 1 },
      { age: "31_60", cents: 0, count: 0 },
      { age: "61_90", cents: 0, count: 0 },
      { age: "over_90", cents: 0, count: 0 },
    ]);
    expect(report.invoices).toEqual([
      expect.objectContaining({
        id: late.id,
        customer: bayside.name,
        daysLate: 5,
        age: "1_30",
        balanceCents: late.totalCents,
      }),
    ]);
    // It was sent 40 days ago, so this month's invoices leave it out.
    const recent = await read<{ invoices: Json[] }>(
      office,
      `/reports/receivables?from=${today()}`,
    );
    expect(recent.invoices).toEqual([]);
    const file = await csvOf("/reports/receivables.csv");
    expect(file.disposition).toBe("attachment; filename=unpaid-invoices.csv");
    expect(file.lines[1]).toBe(
      [
        late.label,
        bayside.name,
        bayside.name,
        addDays(today(), -40),
        addDays(today(), -5),
        5,
        "1 to 30 days late",
        late.totalCents / 100,
        0,
        late.totalCents / 100,
      ].join(","),
    );
  });
});
