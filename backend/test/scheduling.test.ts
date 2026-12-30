import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { companies } from "../src/db/schema/index.ts";
import { addDays, localDate, weekday, zonedMoment } from "../src/lib/dates.ts";
import {
  contractStatus,
  increasedPrice,
  nextDueDate,
  visitDates,
} from "../src/modules/contracts/rules.ts";
import { planContractVisits } from "../src/modules/contracts/service.ts";
import { sendVisitReminders } from "../src/modules/scheduling/reminders.ts";
import { createTestApp, errorOf, tokenOf, type TestUser } from "./helpers.ts";
import { addPrices, addPlace, finishVisit } from "./records.ts";

/*
 * Module 4: trucks, the dispatch board, bookings, the technician's phone,
 * jobs handed back, times offered to customers, queues, closed days and
 * contracts.
 */

const test = await createTestApp({ messagesOn: true });
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type BookingAnswer = {
  booking: Json & {
    status: string;
    date: string;
    time: string;
    technician: string;
    truck: string | null;
    jobId: string;
  };
  sent: { channel: string; to: string }[];
  warning: string | null;
};
type JobAnswer = {
  job: Json & { number: number; status: string; contractId: string | null };
  stage: string | null;
  booking: (Json & { status: string }) | null;
  contract: (Json & { status: string; nextVisitOn: string }) | null;
  queue: { id: string; name: string } | null;
  handBack: { reason: string; technician: string } | null;
  diary: { text: string; author: string }[];
  lines: { unitPriceCents: number }[];
};

const TZ = "America/New_York";
let companyId: string;
let owner: Call;
let office: Call;
let luis: TestUser;
let luisPhone: Call;
let drashya: TestUser;
let drashyaPhone: Call;
let cleaningId: string;
let truck1: string;
let truck2: string;

const bookingOf = (answer: { body: unknown; status: number }) => {
  if (answer.status !== 201 && answer.status !== 200) {
    throw new Error(`Not saved: ${JSON.stringify(answer.body)}`);
  }
  return answer.body as BookingAnswer;
};
const jobOf = (answer: { body: unknown }) => answer.body as JobAnswer;
const today = () => localDate(test.context.now(), TZ);
/**
 * This many working days ahead: Sundays have no suggestions. Every number is
 * another date, also from a Saturday on, so bookings here never clash.
 */
const workday = (ahead: number) => {
  let date = today();
  let left = ahead;
  while (left > 0) {
    date = addDays(date, 1);
    if (weekday(date) !== 7) left -= 1;
  }
  return date;
};
const linkIn = (text: string) => /https?:\/\/\S+/.exec(text)?.[0] ?? "";

/** A work order at a new restaurant with traps of these sizes. */
async function newWorkOrder(gallons = [100], extra = {}) {
  const place = await addPlace(office, gallons, extra);
  const answer = await office("post", "/jobs", {
    locationId: place.locationId,
    templateId: cleaningId,
  });
  expect(answer.status).toBe(201);
  const job = jobOf(answer).job;
  await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
  return { ...place, job };
}

async function book(
  jobId: string,
  more: Record<string, unknown> = {},
): Promise<BookingAnswer> {
  return bookingOf(
    await office("post", "/bookings", {
      jobId,
      technicianId: luis.id,
      truckId: truck1,
      date: workday(1),
      time: "09:00",
      ...more,
    }),
  );
}

beforeAll(async () => {
  const company = await test.createCompany("Scheduling Grease");
  companyId = company.id;
  const ownerUser = await test.createUser(companyId, ["admin"], {
    name: "Mitul",
    email: "mitul@scheduling.test",
  });
  const officeUser = await test.createUser(companyId, ["admin"], {
    name: "Office Person",
    email: "office@scheduling.test",
  });
  luis = await test.createUser(companyId, ["technician"], {
    name: "Luis Ramos",
    mobile: "+12395550103",
  });
  drashya = await test.createUser(companyId, ["technician"], {
    name: "Drashya",
    mobile: "+12395550102",
  });
  owner = await test.as(ownerUser);
  office = await test.as(officeUser);
  luisPhone = await test.as(luis);
  drashyaPhone = await test.as(drashya);
  ({ cleaningId } = await addPrices(owner));
  const one = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [250, 250, 250, 250],
    defaultDriverId: luis.id,
  });
  expect(one.status).toBe(201);
  truck1 = (one.body as Json).id;
  const two = await owner("post", "/trucks", {
    name: "Truck 2",
    tankGallons: [300, 300],
    defaultDriverId: drashya.id,
  });
  truck2 = (two.body as Json).id;
});

describe("trucks", () => {
  it("adds up the tanks and refuses two trucks with one name", async () => {
    expect((await office("get", "/trucks")).body).toMatchObject({
      trucks: [
        { name: "Truck 1", capacityGallons: 1000, defaultDriver: "Luis Ramos" },
        { name: "Truck 2", capacityGallons: 600, onBoardGallons: 0 },
      ],
    });
    const twice = await owner("post", "/trucks", {
      name: "truck 1",
      tankGallons: [100],
    });
    expect(twice.status).toBe(409);
    expect(errorOf(twice).fields).toHaveProperty("name");
    const noTanks = await owner("post", "/trucks", {
      name: "Truck 3",
      tankGallons: [],
    });
    expect(errorOf(noTanks).fields).toHaveProperty("tankGallons");
  });

  it("keeps a truck that still has bookings", async () => {
    const { job } = await newWorkOrder();
    const spare = (
      await owner("post", "/trucks", { name: "Spare", tankGallons: [400] })
    ).body as Json;
    await book(job.id, { truckId: spare.id, time: "16:00" });
    const refused = await owner("patch", `/trucks/${spare.id}`, {
      archived: true,
    });
    expect(refused.status).toBe(409);
    await office("post", `/jobs/${job.id}/cancel`, { reason: null });
  });
});

describe("a booking on the board", () => {
  it("books a work order, tells the technician and the customer", async () => {
    const { job, name } = await newWorkOrder([100]);
    const before = jobOf(await office("get", `/jobs/${job.id}`));
    expect(before.stage).toBe("work_order");
    expect(before.booking).toBeNull();

    const saved = await book(job.id, { time: "10:30" });
    expect(saved.booking).toMatchObject({
      status: "scheduled",
      time: "10:30",
      technician: "Luis Ramos",
      truck: "Truck 1",
      estimatedGallons: 100,
    });
    expect(saved.warning).toBeNull();
    expect(saved.sent.map((item) => item.channel)).toEqual(["email", "text"]);

    const after = jobOf(await office("get", `/jobs/${job.id}`));
    expect(after.stage).toBe("scheduled");
    expect(after.booking?.status).toBe("scheduled");
    expect(after.diary.map((entry) => entry.text)).toContainEqual(
      expect.stringMatching(
        /^Booked for .* 10:30 AM with Luis Ramos \(Truck 1\)\.$/,
      ),
    );

    await test.deliverMessages();
    const toLuis = test.outbox.texts.find(
      (text) => text.to === luis.mobile && text.text.includes(name),
    );
    expect(toLuis?.text).toContain("New job");
    expect(toLuis?.text).toContain(`/tech/jobs/${job.id}`);
    const toCustomer = test.outbox.emails.find((mail) =>
      mail.subject.startsWith(`Your visit at ${name} is booked`),
    );
    expect(toCustomer?.text).toContain("Luis Ramos will come");
  });

  it("refuses the same technician twice at one time, and the same job twice", async () => {
    const first = await newWorkOrder([50]);
    const second = await newWorkOrder([50]);
    await book(first.job.id, { date: workday(2), time: "13:00" });
    const clash = await office("post", "/bookings", {
      jobId: second.job.id,
      technicianId: luis.id,
      truckId: truck1,
      date: workday(2),
      time: "13:30",
    });
    expect(clash.status).toBe(409);
    expect(errorOf(clash)).toMatchObject({
      code: "time_taken",
      fields: { time: "Luis Ramos has another booking at that time." },
    });
    // Right after the first one is fine.
    await book(second.job.id, { date: workday(2), time: "14:00" });
    const again = await office("post", "/bookings", {
      jobId: first.job.id,
      technicianId: drashya.id,
      date: workday(3),
      time: "09:00",
    });
    expect(errorOf(again).code).toBe("booked_already");
  });

  it("needs a work order, a technician of the company and an open day", async () => {
    const { locationId } = await addPlace(office, [50]);
    const draft = jobOf(
      await office("post", "/jobs", { locationId, templateId: cleaningId }),
    ).job;
    const notReady = await office("post", "/bookings", {
      jobId: draft.id,
      technicianId: luis.id,
      date: workday(1),
      time: "09:00",
    });
    expect(notReady.status).toBe(409);

    const { job } = await newWorkOrder();
    const other = await test.createCompany("Other Grease");
    const outsider = await test.createUser(other.id, ["technician"]);
    const wrongPerson = await office("post", "/bookings", {
      jobId: job.id,
      technicianId: outsider.id,
      date: workday(1),
      time: "09:00",
    });
    expect(errorOf(wrongPerson).fields).toHaveProperty("technicianId");

    const closed = await owner("post", "/closed-days", {
      date: workday(5),
      reason: "Stock take",
    });
    expect(closed.status).toBe(201);
    const onHoliday = await office("post", "/bookings", {
      jobId: job.id,
      technicianId: luis.id,
      date: workday(5),
      time: "09:00",
    });
    expect(errorOf(onHoliday).fields).toEqual({
      date: "The company is closed that day.",
    });
    const days = (await office("get", "/closed-days")).body as {
      days: { id: string; date: string }[];
    };
    const day = days.days.find((item) => item.date === workday(5));
    expect(day).toBeDefined();
    await owner("delete", `/closed-days/${day?.id}`).expect(204);

    // A disposal run has no job; a visit always has one.
    const run = await office("post", "/bookings", {
      kind: "disposal_run",
      technicianId: drashya.id,
      truckId: truck2,
      date: workday(1),
      time: "07:00",
      durationMinutes: 60,
      note: "Fort Myers facility",
    });
    expect(run.status).toBe(201);
    expect(bookingOf(run).booking).toMatchObject({ kind: "disposal_run" });
    const noJob = await office("post", "/bookings", {
      technicianId: drashya.id,
      date: workday(1),
      time: "12:00",
    });
    expect(errorOf(noJob).fields).toHaveProperty("jobId");
  });

  it("warns when the truck would be full, and plans the day", async () => {
    const big = await newWorkOrder([400, 350]);
    const saved = await book(big.job.id, {
      technicianId: drashya.id,
      truckId: truck2,
      date: workday(4),
      time: "09:00",
    });
    expect(saved.warning).toContain("Truck 2 would carry 750 gal");

    const board = (
      await office(
        "get",
        `/dispatch?from=${workday(4)}&to=${addDays(workday(4), 1)}`,
      )
    ).body as {
      bookings: { jobNumber: number | null; technician: string }[];
      staff: { name: string; technician: boolean; truckId: string | null }[];
      trucks: { name: string; plannedGallons: number }[];
      toSchedule: { id: string }[];
      board: { startHour: number; endHour: number };
    };
    expect(board.board).toEqual({ startHour: 7, endHour: 17, slotMinutes: 30 });
    expect(board.bookings).toContainEqual(
      expect.objectContaining({
        jobNumber: big.job.number,
        technician: "Drashya",
      }),
    );
    expect(board.staff).toContainEqual(
      expect.objectContaining({
        name: "Luis Ramos",
        technician: true,
        truckId: truck1,
      }),
    );
    expect(board.staff.map((person) => person.name)).not.toContain(
      "Test Person",
    );
    expect(board.toSchedule.map((row) => row.id)).not.toContain(big.job.id);
  });

  it("suggests the first free slots, truck room included", async () => {
    const { job } = await newWorkOrder([100]);
    const answer = await office("get", `/dispatch/suggestions?jobId=${job.id}`);
    expect(answer.status).toBe(200);
    const { options } = answer.body as {
      options: {
        technician: string;
        date: string;
        time: string;
        reason: string;
      }[];
    };
    expect(options.length).toBeGreaterThan(0);
    expect(options.length).toBeLessThanOrEqual(4);
    for (const option of options) {
      expect(option.date >= today()).toBe(true);
      expect(option.time >= "07:00" && option.time <= "16:00").toBe(true);
      expect(option.reason).toMatch(/Truck \d (has room|would be full)/);
    }
  });

  it("moves a booking and tells everyone, then cancels it", async () => {
    const { job, name } = await newWorkOrder([50]);
    const saved = await book(job.id, { date: workday(6), time: "08:00" });
    const moved = bookingOf(
      await office("patch", `/bookings/${saved.booking.id}`, { time: "11:00" }),
    );
    expect(moved.booking.time).toBe("11:00");
    const givenAway = bookingOf(
      await office("patch", `/bookings/${saved.booking.id}`, {
        technicianId: drashya.id,
        truckId: truck2,
      }),
    );
    expect(givenAway.booking.technician).toBe("Drashya");
    await test.deliverMessages();
    const texts = test.outbox.texts.filter((text) => text.text.includes(name));
    expect(
      texts.some(
        (text) =>
          text.to === luis.mobile &&
          text.text.startsWith("Scheduling Grease: Moved:"),
      ),
    ).toBe(true);
    expect(
      texts.some(
        (text) =>
          text.to === luis.mobile && text.text.includes("Taken off your list"),
      ),
    ).toBe(true);
    expect(
      texts.some(
        (text) => text.to === drashya.mobile && text.text.includes("New job"),
      ),
    ).toBe(true);
    expect(
      test.outbox.emails.some((mail) =>
        mail.subject.startsWith(`Your visit at ${name} has a new time`),
      ),
    ).toBe(true);

    const nothing = await office("patch", `/bookings/${saved.booking.id}`, {});
    expect(nothing.status).toBe(400);

    const cancelled = await office(
      "post",
      `/bookings/${saved.booking.id}/cancel`,
      {},
    );
    expect(cancelled.status).toBe(200);
    const after = jobOf(await office("get", `/jobs/${job.id}`));
    expect(after.stage).toBe("work_order");
    expect(after.booking).toBeNull();
    expect(after.diary.map((entry) => entry.text)).toContainEqual(
      expect.stringMatching(/^Booking for .* cancelled\./),
    );
    await test.deliverMessages();
    expect(
      test.outbox.emails.some(
        (mail) =>
          mail.subject.startsWith(`Your visit at ${name} on`) &&
          mail.subject.endsWith("is cancelled"),
      ),
    ).toBe(true);
    const twice = await office(
      "post",
      `/bookings/${saved.booking.id}/cancel`,
      {},
    );
    expect(twice.status).toBe(409);
    const list = (await office("get", "/jobs?view=to_schedule")).body as {
      jobs: { id: string }[];
    };
    expect(list.jobs.map((row) => row.id)).toContain(job.id);
  });

  it("shows scheduled jobs in their own tab, by technician", async () => {
    const { job } = await newWorkOrder([50]);
    await book(job.id, { date: workday(7), time: "15:00" });
    const mine = (
      await office("get", `/jobs?view=scheduled&technician=${luis.id}`)
    ).body as { jobs: { id: string; technician: string; startsAt: string }[] };
    expect(mine.jobs).toContainEqual(
      expect.objectContaining({ id: job.id, technician: "Luis Ramos" }),
    );
    const theirs = (
      await office("get", `/jobs?view=scheduled&technician=${drashya.id}`)
    ).body as { jobs: { id: string }[] };
    expect(theirs.jobs.map((row) => row.id)).not.toContain(job.id);
  });
});

describe("the technician's phone", () => {
  it("shows today's visits, and only the technician's own jobs", async () => {
    const { job, name } = await newWorkOrder([100], {
      accessNotes: "Gate code 4411",
    });
    await book(job.id, { date: today(), time: "16:30" });
    const mine = (await luisPhone("get", "/tech/today")).body as {
      date: string;
      bookings: { jobId: string; accessNotes: string | null }[];
      truck: { name: string } | null;
    };
    expect(mine.date).toBe(today());
    expect(mine.bookings).toContainEqual(
      expect.objectContaining({ jobId: job.id, accessNotes: "Gate code 4411" }),
    );
    expect(mine.truck?.name).toBe("Truck 1");

    const card = await luisPhone("get", `/tech/jobs/${job.id}`);
    expect(card.status).toBe(200);
    expect(card.body).toMatchObject({
      job: { number: job.number },
      location: { name, accessNotes: "Gate code 4411" },
      prices: null,
      booking: { status: "scheduled" },
    });
    expect(
      (card.body as { location: { mapsUrl: string } }).location.mapsUrl,
    ).toContain("google.com/maps");

    await drashyaPhone("get", `/tech/jobs/${job.id}`).expect(404);
    await drashyaPhone("post", `/tech/jobs/${job.id}/start`).expect(404);
    await office("get", `/tech/jobs/${job.id}`).expect(403);

    // An admin may let technicians see the price.
    await owner("patch", "/company", { technicianSeesPrices: true });
    const withPrice = (await luisPhone("get", `/tech/jobs/${job.id}`)).body as {
      prices: { totalCents: number } | null;
    };
    expect(withPrice.prices?.totalCents).toBe(22000);
    await owner("patch", "/company", { technicianSeesPrices: false });
  });

  it("says on my way with an arrival time the customer can open", async () => {
    const { job, name } = await newWorkOrder([50]);
    await book(job.id, { date: today(), time: "13:00" });
    const going = await luisPhone("post", `/tech/jobs/${job.id}/on-my-way`, {
      arrivesAt: "13:10",
    });
    expect(going.status).toBe(200);
    const { url } = going.body as { url: string };
    expect(url).toContain("/track/");

    await test.deliverMessages();
    const text = test.outbox.texts.find(
      (item) => item.text.includes(name) && item.text.includes("on the way"),
    );
    expect(text?.text).toContain("1:10 PM");
    expect(linkIn(text?.text ?? "")).toBe(url);

    const page = await test.guest("user")(
      "get",
      `/public/visits/${tokenOf(url)}`,
    );
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({
      status: "on_my_way",
      live: true,
      technician: { name: "Luis Ramos", phone: "+12395550103" },
    });
    expect((page.body as { place: string }).place).toContain(name);
    await test
      .guest("user")("get", "/public/visits/not-a-real-token-at-all")
      .expect(404);

    await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.job.status).toBe("in_progress");
    expect(card.stage).toBe("in_progress");
    expect(card.booking?.status).toBe("on_site");
    // Module 7 writes the draft invoice right after it.
    expect(card.diary.slice(0, 2).map((entry) => entry.text)).toEqual([
      expect.stringMatching(/^Draft invoice INV-\d{4} made: /),
      "Started on site.",
    ]);
    // The arrival page stops being live once the technician is there.
    const later = await test.guest("user")(
      "get",
      `/public/visits/${tokenOf(url)}`,
    );
    expect(later.body).toMatchObject({ status: "on_site", live: false });
    // Starting twice changes nothing.
    await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
    const list = (await office("get", "/jobs?view=in_progress")).body as {
      jobs: { id: string }[];
    };
    expect(list.jobs.map((row) => row.id)).toContain(job.id);
  });

  it("hands a job back and the office gives it to someone else", async () => {
    const { job, name } = await newWorkOrder([100]);
    const saved = await book(job.id, { date: today(), time: "15:00" });
    const refused = await luisPhone("post", `/tech/jobs/${job.id}/hand-back`, {
      reason: "because",
    });
    expect(errorOf(refused).fields).toHaveProperty("reason");
    await luisPhone("post", `/tech/jobs/${job.id}/hand-back`, {
      reason: "equipment_problem",
      note: "Pump hose repair. Free from 2:30 PM.",
    }).expect(204);

    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.stage).toBe("work_order");
    expect(card.booking?.status).toBe("handed_back");
    expect(card.handBack).toMatchObject({
      reason: "equipment_problem",
      technician: "Luis Ramos",
    });
    expect(card.diary[0]?.text).toBe(
      "Handed back: equipment problem. Pump hose repair. Free from 2:30 PM.",
    );
    await test.deliverMessages();
    const notices = test.outbox.emails.filter((mail) =>
      mail.subject.startsWith(`Luis Ramos cannot do job ${job.number}`),
    );
    expect(notices.map((mail) => mail.to).sort()).toEqual([
      "mitul@scheduling.test",
      "office@scheduling.test",
    ]);
    expect(notices[0]?.text).toContain(`/dispatch/handed-back/${job.id}`);

    const board = (await office("get", "/dispatch")).body as {
      handedBack: { jobId: string; reason: string }[];
      toSchedule: { id: string }[];
    };
    expect(board.handedBack).toContainEqual(
      expect.objectContaining({ jobId: job.id, reason: "equipment_problem" }),
    );
    // Nothing else can touch the old booking now.
    const stuck = await office("patch", `/bookings/${saved.booking.id}`, {
      time: "16:00",
    });
    expect(errorOf(stuck).code).toBe("booking_fixed");

    const decision = await office("get", `/hand-backs/${job.id}`);
    expect(decision.status).toBe(200);
    expect(decision.body).toMatchObject({
      job: { number: job.number, location: name },
      handBack: { reasonLabel: "Equipment problem" },
    });
    const choices = decision.body as {
      options: unknown[];
      staff: { name: string }[];
    };
    expect(choices.options.length).toBeGreaterThan(0);
    // Anyone on the staff can take it: technicians first, then admins.
    expect(choices.staff.map((person) => person.name)).toEqual([
      "Luis Ramos",
      "Drashya",
      "Mitul",
      "Office Person",
    ]);

    const given = bookingOf(
      await office("post", `/hand-backs/${job.id}/reassign`, {
        technicianId: drashya.id,
        truckId: truck2,
        date: workday(1),
        time: "14:30",
      }),
    );
    expect(given.booking).toMatchObject({
      technician: "Drashya",
      status: "scheduled",
      time: "14:30",
    });
    const after = jobOf(await office("get", `/jobs/${job.id}`));
    expect(after.stage).toBe("scheduled");
    expect(after.handBack).toBeNull();
    await office("get", `/hand-backs/${job.id}`).expect(404);
    await test.deliverMessages();
    expect(
      test.outbox.texts.some(
        (text) =>
          text.to === drashya.mobile &&
          text.text.includes(name) &&
          text.text.includes("New job"),
      ),
    ).toBe(true);
    // Luis no longer sees it; Drashya does.
    await luisPhone("get", `/tech/jobs/${job.id}`).expect(404);
    expect((await drashyaPhone("get", `/tech/jobs/${job.id}`)).status).toBe(
      200,
    );
  });

  it("can also be given the same technician at a new time", async () => {
    const { job } = await newWorkOrder([50]);
    await book(job.id, { date: today(), time: "14:00" });
    await luisPhone("post", `/tech/jobs/${job.id}/hand-back`, {
      reason: "running_late",
    }).expect(204);
    const moved = bookingOf(
      await office("post", `/hand-backs/${job.id}/reschedule`, {
        date: workday(1),
        time: "13:00",
      }),
    );
    expect(moved.booking).toMatchObject({
      technician: "Luis Ramos",
      time: "13:00",
    });
    const again = await office("post", `/hand-backs/${job.id}/reschedule`, {
      date: workday(2),
      time: "16:00",
    });
    expect(again.status).toBe(409);
  });
});

describe("an admin in the field", () => {
  // Their own company: the days of the other one fill up with bookings.
  let desk: Call;
  let mitul: TestUser;
  let hector: TestUser;
  let templateId: string;

  beforeAll(async () => {
    const company = await test.createCompany("Field Grease");
    mitul = await test.createUser(company.id, ["admin"], { name: "Mitul" });
    hector = await test.createUser(company.id, ["technician"], {
      name: "Hector",
    });
    desk = await test.as(mitul);
    ({ cleaningId: templateId } = await addPrices(desk));
  });

  const workOrder = async () => {
    const { locationId } = await addPlace(desk, [100]);
    const { id } = jobOf(
      await desk("post", "/jobs", { locationId, templateId }),
    ).job;
    await desk("post", `/jobs/${id}/make-work-order`).expect(204);
    return id;
  };
  const give = async (jobId: string, person: TestUser, date: string) =>
    bookingOf(
      await desk("post", "/bookings", {
        jobId,
        technicianId: person.id,
        truckId: null,
        date,
        time: "15:00",
      }),
    ).booking;

  it("is suggested only as the usual driver of a truck", async () => {
    const jobId = await workOrder();
    const seen = async () => {
      const read = async <T>(path: string) =>
        (await desk("get", path)).body as T;
      const { options } = await read<{ options: { technician: string }[] }>(
        `/dispatch/suggestions?jobId=${jobId}`,
      );
      const { staff } = await read<{
        staff: { name: string; technician: boolean }[];
      }>("/dispatch");
      const { technicians } = await read<{ technicians: { name: string }[] }>(
        "/reports/technicians",
      );
      return {
        suggested: [...new Set(options.map((item) => item.technician))].sort(),
        board: staff.map((person) => [person.name, person.technician]),
        report: technicians.map((person) => person.name),
      };
    };

    // The technician comes first, though the admin was here before.
    const byHandOnly = {
      suggested: ["Hector"],
      board: [
        ["Hector", true],
        ["Mitul", false],
      ],
      report: ["Hector"],
    };
    expect(await seen()).toEqual(byHandOnly);

    const truck = await desk("post", "/trucks", {
      name: "Truck of Mitul",
      tankGallons: [500],
      defaultDriverId: mitul.id,
    });
    expect(truck.status).toBe(201);
    expect(await seen()).toEqual({
      suggested: ["Hector", "Mitul"],
      board: [
        ["Mitul", true],
        ["Hector", true],
      ],
      report: ["Hector", "Mitul"],
    });

    await desk("patch", `/trucks/${(truck.body as Json).id}`, {
      archived: true,
    }).expect(200);
    expect(await seen()).toEqual(byHandOnly);

    // Without a truck they can still be chosen.
    const booking = await give(jobId, mitul, workday(1));
    expect(booking.technician).toBe("Mitul");
  });

  it("does the jobs given to them, and sees no others", async () => {
    const phone = await test.as(mitul, "user");
    const own = await workOrder();
    const other = await workOrder();
    await give(own, mitul, today());
    await give(other, hector, today());

    const list = (await phone("get", "/tech/today")).body as {
      bookings: { jobId: string }[];
    };
    expect(list.bookings.map((item) => item.jobId)).toEqual([own]);
    await phone("get", `/tech/jobs/${other}`).expect(404);
    await phone("post", `/tech/jobs/${other}/start`).expect(404);

    await phone("post", `/tech/jobs/${own}/start`).expect(204);
    await finishVisit(phone, own, { gallons: 80, today: today() });
    expect(jobOf(await desk("get", `/jobs/${own}`)).job.status).toBe(
      "completed",
    );
  });
});

describe("times offered to the customer", () => {
  it("lets the customer choose one from a private link", async () => {
    const { job, name } = await newWorkOrder([100]);
    const offered = await office("post", `/jobs/${job.id}/time-offers`, {
      options: [
        {
          technicianId: luis.id,
          truckId: truck1,
          date: workday(8),
          time: "09:00",
        },
        {
          technicianId: drashya.id,
          truckId: truck2,
          date: workday(8),
          time: "13:00",
        },
      ],
    });
    expect(offered.status).toBe(200);
    const { url } = offered.body as { url: string };
    expect(url).toContain("/times/");
    await test.deliverMessages();
    const mail = test.outbox.emails.find((item) =>
      item.subject.startsWith(`Choose a time for your visit at ${name}`),
    );
    expect(mail?.text).toContain(url);

    const visitor = test.guest("user");
    const page = await visitor("get", `/public/times/${tokenOf(url)}`);
    expect(page.status).toBe(200);
    const shown = page.body as {
      state: string;
      options: { id: string; technician: string; label: string }[];
    };
    expect(shown.state).toBe("open");
    expect(shown.options.map((option) => option.technician)).toEqual([
      "Luis Ramos",
      "Drashya",
    ]);
    expect(shown.options[1]?.label).toContain("1:00 PM");

    const second = shown.options[1];
    if (!second) throw new Error("no option");
    await visitor("post", `/public/times/${tokenOf(url)}/choose`, {
      offerId: second.id,
    }).expect(204);
    // Tapping twice is fine; another time is not.
    await visitor("post", `/public/times/${tokenOf(url)}/choose`, {
      offerId: second.id,
    }).expect(204);
    const other = await visitor(
      "post",
      `/public/times/${tokenOf(url)}/choose`,
      {
        offerId: shown.options[0]?.id,
      },
    );
    expect(other.status).toBe(409);

    const after = await visitor("get", `/public/times/${tokenOf(url)}`);
    expect(after.body).toMatchObject({
      state: "chosen",
      chosen: { technician: "Drashya" },
      options: [],
    });
    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.stage).toBe("scheduled");
    expect(card.booking).toMatchObject({
      technician: "Drashya",
      time: "13:00",
    });
    expect(card.diary.map((entry) => entry.text)).toContainEqual(
      expect.stringMatching(/^Chose .* 1:00 PM from the offered times\.$/),
    );
    expect(
      card.diary.find((entry) => entry.text.startsWith("Chose"))?.author,
    ).toBe("Lin Chen");
  });

  it("needs a work order that is not booked yet", async () => {
    const { job } = await newWorkOrder([50]);
    await book(job.id, { date: workday(9), time: "09:00" });
    const refused = await office("post", `/jobs/${job.id}/time-offers`, {
      options: [{ technicianId: luis.id, date: workday(9), time: "11:00" }],
    });
    expect(refused.status).toBe(409);
    const none = await office("post", `/jobs/${job.id}/time-offers`, {
      options: [],
    });
    expect(errorOf(none).fields).toHaveProperty("options");
  });
});

describe("queues", () => {
  it("puts a job on hold in a named queue, until a date", async () => {
    const made = await owner("post", "/queues", {
      name: "Waiting for the customer",
    });
    expect(made.status).toBe(201);
    const queue = made.body as Json;
    await luisPhone("post", "/queues", { name: "No" }).expect(403);
    const twice = await owner("post", "/queues", {
      name: "waiting for the customer",
    });
    expect(twice.status).toBe(409);

    const { job } = await newWorkOrder([50]);
    await office("patch", `/jobs/${job.id}/queue`, {
      queueId: queue.id,
      holdUntil: workday(3),
    }).expect(204);
    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.queue).toEqual({
      id: queue.id,
      name: "Waiting for the customer",
    });
    expect(card.diary[0]?.text).toBe(
      `Put in the queue "Waiting for the customer" until ${workday(3)}.`,
    );
    const board = (await office("get", "/dispatch")).body as {
      toSchedule: {
        id: string;
        queue: string | null;
        holdUntil: string | null;
      }[];
    };
    expect(board.toSchedule).toContainEqual(
      expect.objectContaining({
        id: job.id,
        queue: "Waiting for the customer",
        holdUntil: workday(3),
      }),
    );
    // Booking the job takes it out of the queue.
    await book(job.id, { date: workday(3), time: "10:00" });
    expect(jobOf(await office("get", `/jobs/${job.id}`)).queue).toBeNull();

    const wrong = await office("patch", `/jobs/${job.id}/queue`, {
      queueId: job.id,
    });
    expect(errorOf(wrong).fields).toHaveProperty("queueId");
    const gone = await owner("patch", `/queues/${queue.id}`, {
      archived: true,
    });
    expect(gone.status).toBe(200);
    expect((await office("get", "/queues")).body).toEqual({ queues: [] });
  });
});

describe("contracts", () => {
  it("works out the dates and the status without a database", () => {
    expect(nextDueDate("2026-12-23", "every_3_months")).toBe("2027-03-23");
    expect(nextDueDate("2026-11-30", "every_3_months")).toBe("2027-02-28");
    expect(nextDueDate("2026-12-23", "every_2_weeks")).toBe("2027-01-06");
    expect(visitDates("2026-12-23", "monthly", { count: 3 })).toEqual([
      "2026-12-23",
      "2027-01-23",
      "2027-02-23",
    ]);
    expect(increasedPrice(39500, 4)).toBe(41080);
    const base = {
      signedOn: "2026-01-01",
      nextVisitOn: "2027-01-10",
      renewsOn: "2027-06-01",
      endedAt: null,
      cancelRequestedAt: null,
    };
    expect(contractStatus(base, "2026-12-23", false)).toBe("active");
    expect(
      contractStatus({ ...base, signedOn: null }, "2026-12-23", false),
    ).toBe("not_signed");
    expect(
      contractStatus(
        { ...base, nextVisitOn: "2026-12-11" },
        "2026-12-23",
        false,
      ),
    ).toBe("missed_service");
    expect(
      contractStatus(
        { ...base, nextVisitOn: "2026-12-11" },
        "2026-12-23",
        true,
      ),
    ).toBe("active");
    expect(
      contractStatus({ ...base, renewsOn: "2027-02-01" }, "2026-12-23", false),
    ).toBe("renewal_due");
    expect(
      contractStatus(
        { ...base, cancelRequestedAt: new Date() },
        "2026-12-23",
        false,
      ),
    ).toBe("cancel_requested");
    expect(
      contractStatus({ ...base, endedAt: new Date() }, "2026-12-23", false),
    ).toBe("ended");
  });

  it("makes a flexible contract with the price of the trap, and its first visit", async () => {
    const place = await addPlace(office, [400]);
    const preview = await office("post", "/contracts/preview", {
      startsOn: today(),
      frequency: "every_3_months",
    });
    expect((preview.body as { dates: string[] }).dates).toHaveLength(6);
    expect(preview.body).toMatchObject({
      visitsPerYear: 4,
      renewsOn: addDays(today(), 0).replace(/^\d{4}/, (y) =>
        String(Number(y) + 1),
      ),
    });

    const made = await office("post", "/contracts", {
      locationId: place.locationId,
      templateId: cleaningId,
      frequency: "every_3_months",
      startsOn: today(),
      yearlyIncreasePercent: 4,
      signedOn: today(),
    });
    expect(made.status).toBe(201);
    const contract = made.body as Json & {
      priceCents: number;
      yearlyCents: number;
      status: string;
      visits: { number: number; status: string }[];
      nextPriceCents: number;
      upcoming: string[];
    };
    expect(contract).toMatchObject({
      priceCents: 39500,
      yearlyCents: 158000,
      nextPriceCents: 41080,
      status: "active",
      frequencyLabel: "Every 3 months",
    });
    // The first visit is due today: a work order is waiting on the board.
    expect(contract.visits).toHaveLength(1);
    expect(contract.visits[0]?.status).toBe("work_order");
    const board = (await office("get", "/dispatch")).body as {
      toSchedule: { contractId: string | null; source: string }[];
    };
    expect(board.toSchedule).toContainEqual(
      expect.objectContaining({ contractId: contract.id, source: "contract" }),
    );
    const list = (await office("get", "/contracts")).body as {
      contracts: { id: string; customer: string }[];
      totals: { active: number; yearlyCents: number };
    };
    expect(list.contracts.map((row) => row.id)).toContain(contract.id);
    expect(list.totals.yearlyCents).toBeGreaterThanOrEqual(158000);
    // Due list: the visit has its job, so it is not due twice.
    const due = (await office("get", "/contracts/due")).body as {
      cities: { visits: { contractId: string }[] }[];
    };
    expect(
      due.cities.flatMap((city) =>
        city.visits.map((visit) => visit.contractId),
      ),
    ).not.toContain(contract.id);
  });

  it("books fixed dates by itself, five weeks ahead", async () => {
    const place = await addPlace(office, [100]);
    const made = await office("post", "/contracts", {
      locationId: place.locationId,
      frequency: "every_2_weeks",
      booking: "fixed_date",
      startsOn: workday(10),
      technicianId: luis.id,
      visitTime: "08:00",
      signedOn: today(),
    });
    expect(made.status).toBe(201);
    const contract = made.body as Json & {
      id: string;
      visits: { startsAt: string | null; bookingStatus: string | null }[];
      nextVisitOn: string;
      status: string;
    };
    // Visits at day 10 and day 24 fall within 35 days; the next is beyond.
    expect(contract.visits.length).toBeGreaterThanOrEqual(2);
    expect(
      contract.visits.every((visit) => visit.bookingStatus === "scheduled"),
    ).toBe(true);
    expect(contract.nextVisitOn > addDays(today(), 35)).toBe(true);
    expect(contract.status).toBe("active");
    const first = contract.visits.at(-1);
    expect(first?.startsAt).toBe(
      zonedMoment(workday(10), "08:00", TZ).toISOString(),
    );
    // Running the daily job again makes nothing new. It plans every company,
    // so other test files may give it work: look at this contract only.
    await planContractVisits(test.context);
    const again = (await office("get", `/contracts/${contract.id}`))
      .body as typeof contract;
    expect(again.visits).toHaveLength(contract.visits.length);
    expect(again.nextVisitOn).toBe(contract.nextVisitOn);
  });

  it("comes out of an accepted repeat quote, not signed yet", async () => {
    const { locationId, name } = await addPlace(office, [100]);
    const job = jobOf(
      await office("post", "/jobs", {
        locationId,
        templateId: cleaningId,
        frequency: "monthly",
        preferredTime: "mornings",
      }),
    ).job;
    const sent = await office("post", `/jobs/${job.id}/send-quote`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    const { url } = sent.body as { url: string };
    await test
      .guest("user")("post", `/public/quotes/${tokenOf(url)}/accept`)
      .expect(204);
    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.job.contractId).not.toBeNull();
    expect(card.contract).toMatchObject({
      status: "not_signed",
      frequency: "monthly",
      nextVisitOn: today(),
    });
    expect(card.diary.map((entry) => entry.text)).toContain(
      "A contract, every month, was made from this quote. It is not signed yet.",
    );
    const list = (await office("get", "/contracts?view=not_signed")).body as {
      contracts: { id: string; location: string; priceCents: number }[];
    };
    expect(list.contracts).toContainEqual(
      expect.objectContaining({
        id: card.job.contractId,
        location: name,
        priceCents: 22000,
      }),
    );
    // Booking the visit fixes the day, the time and the technician.
    await book(job.id, { date: workday(2), time: "09:00" });
    const after = (await office("get", `/contracts/${card.job.contractId}`))
      .body as { nextVisitOn: string };
    expect(after).toMatchObject({
      booking: "fixed_date",
      visitTime: "09:00",
      technicianId: luis.id,
    });
    expect(after.nextVisitOn > addDays(today(), 35)).toBe(true);
    // The signed paper makes it active.
    const signed = await office(
      "put",
      `/contracts/${card.job.contractId}/agreement`,
    )
      .set("content-type", "application/pdf")
      .set("x-file-name", "agreement.pdf")
      .send(Buffer.from("%PDF-1.4 signed"));
    expect(signed.status).toBe(200);
    expect(signed.body).toMatchObject({
      status: "active",
      signedOn: today(),
      agreement: { name: "agreement.pdf" },
    });
  });

  describe("a work order that repeats", () => {
    type Visits = Json & {
      nextVisitOn: string;
      booking: string;
      visits: { id: string; startsAt: string | null }[];
    };
    const contractOf = async (id: unknown) =>
      (await office("get", `/contracts/${String(id)}`)).body as Visits;
    const technician = (name: string) =>
      test.createUser(companyId, ["technician"], { name });
    /** A weekly work order at a new place, or at this one. */
    async function weekly(locationId?: string) {
      const place = locationId ?? (await addPlace(office, [100])).locationId;
      const made = await office("post", "/jobs", {
        locationId: place,
        templateId: cleaningId,
        frequency: "weekly",
      });
      const { id } = jobOf(made).job;
      await office("post", `/jobs/${id}/make-work-order`).expect(204);
      const { job } = jobOf(await office("get", `/jobs/${id}`));
      return { locationId: place, job };
    }
    const weeksFrom = (first: string, time = "07:00") => {
      const days = visitDates(addDays(first, 7), "weekly", {
        count: 9,
        until: addDays(today(), 35),
      });
      return [first, ...days].map((day) =>
        zonedMoment(day, time, TZ).toISOString(),
      );
    };

    it("gets a contract, and its first booking books the next weeks", async () => {
      const person = await technician("Weekly One");
      const { job } = await weekly();
      expect(job.contractId).not.toBeNull();
      expect(await contractOf(job.contractId)).toMatchObject({
        booking: "flexible",
        frequency: "weekly",
        status: "not_signed",
        priceCents: 22000,
      });
      const first = workday(3);
      await book(job.id, {
        technicianId: person.id,
        date: first,
        time: "07:00",
      });
      const contract = await contractOf(job.contractId);
      expect(contract).toMatchObject({
        booking: "fixed_date",
        visitTime: "07:00",
        technicianId: person.id,
      });
      const starts = contract.visits.map((visit) => visit.startsAt).sort();
      expect(starts).toEqual(weeksFrom(first));
      expect(starts.length).toBeGreaterThanOrEqual(5);
      // The daily job makes none of them again.
      await planContractVisits(test.context);
      const again = await contractOf(job.contractId);
      expect(again.visits).toHaveLength(contract.visits.length);
    });

    it("leaves a week to schedule when the technician is busy", async () => {
      const person = await technician("Weekly Two");
      const first = workday(3);
      const busy = await newWorkOrder([50]);
      await book(busy.job.id, {
        technicianId: person.id,
        date: addDays(first, 7),
        time: "07:00",
      });
      const { job } = await weekly();
      await book(job.id, {
        technicianId: person.id,
        date: first,
        time: "07:00",
      });
      const { visits } = await contractOf(job.contractId);
      const all = weeksFrom(first);
      expect(visits).toHaveLength(all.length);
      expect(visits.filter((visit) => !visit.startsAt)).toHaveLength(1);
      expect(visits.flatMap((visit) => visit.startsAt ?? []).sort()).toEqual(
        all.filter((_, index) => index !== 1),
      );
    });

    it("also starts when a booked job is changed to every week", async () => {
      const person = await technician("Weekly Three");
      const { job } = await newWorkOrder([100]);
      const first = workday(3);
      await book(job.id, {
        technicianId: person.id,
        date: first,
        time: "07:00",
      });
      await office("patch", `/jobs/${job.id}`, { poNumber: "7" }).expect(200);
      expect(
        jobOf(await office("get", `/jobs/${job.id}`)).job.contractId,
      ).toBeNull();
      await office("patch", `/jobs/${job.id}`, {
        frequency: "weekly",
      }).expect(200);
      const changed = jobOf(await office("get", `/jobs/${job.id}`)).job;
      const contract = await contractOf(changed.contractId);
      expect(contract.visits.map((visit) => visit.startsAt).sort()).toEqual(
        weeksFrom(first),
      );
    });

    it("joins the contract a place has, and leaves its booking alone", async () => {
      const { locationId } = await addPlace(office, [100]);
      const made = (
        await office("post", "/contracts", {
          locationId,
          templateId: cleaningId,
          frequency: "weekly",
          startsOn: workday(20),
        })
      ).body as Visits;
      const { job } = await weekly(locationId);
      expect(job.contractId).toBe(made.id);
      const person = await technician("Weekly Four");
      await book(job.id, { technicianId: person.id, date: workday(3) });
      const contract = await contractOf(made.id);
      expect(contract.booking).toBe("flexible");
      expect(contract.nextVisitOn).toBe(addDays(workday(3), 7));
    });
  });

  it("renews with the increase, takes a cancellation request, and ends", async () => {
    const place = await addPlace(office, [50]);
    const made = (
      await office("post", "/contracts", {
        locationId: place.locationId,
        frequency: "monthly",
        startsOn: addDays(today(), -300),
        renewsOn: addDays(today(), 20),
        yearlyIncreasePercent: 4,
        signedOn: addDays(today(), -300),
        lines: [
          { description: "Agreed price", quantity: 1, unitPriceCents: 17000 },
        ],
      })
    ).body as Json & { status: string; renewsOn: string; priceCents: number };
    expect(made.status).toBe("renewal_due");
    expect(made.priceCents).toBe(17000);
    const renewed = (await office("post", `/contracts/${made.id}/renew`, {}))
      .body as {
      renewsOn: string;
      priceCents: number;
      status: string;
      hasOpenJob: boolean;
    };
    expect(renewed.renewsOn).toBe(
      `${Number(made.renewsOn.slice(0, 4)) + 1}${made.renewsOn.slice(4)}`,
    );
    expect(renewed.priceCents).toBe(17680);
    // The visit that was due long ago has its work order, so it is not missed.
    expect(renewed.status).toBe("active");
    expect(renewed.hasOpenJob).toBe(true);

    const asked = (
      await office("post", `/contracts/${made.id}/cancel-request`, {
        note: "Closing for the season.",
      })
    ).body as { status: string; cancelNote: string };
    expect(asked).toMatchObject({
      status: "cancel_requested",
      cancelNote: "Closing for the season.",
    });
    const counts = (await office("get", "/contracts")).body as {
      counts: Record<string, number>;
    };
    expect(counts.counts.cancel_requested).toBeGreaterThanOrEqual(1);

    const ended = (
      await office("post", `/contracts/${made.id}/end`, {
        reason: "Customer closed.",
      })
    ).body as { status: string; visits: { status: string }[] };
    expect(ended.status).toBe("ended");
    expect(ended.visits.every((visit) => visit.status === "cancelled")).toBe(
      true,
    );
    await office("post", `/contracts/${made.id}/renew`, {}).expect(409);
    const all = (await office("get", "/contracts")).body as {
      contracts: { id: string }[];
    };
    expect(all.contracts.map((row) => row.id)).not.toContain(made.id);
    const gone = (await office("get", "/contracts?view=ended")).body as {
      contracts: { id: string }[];
    };
    expect(gone.contracts.map((row) => row.id)).toContain(made.id);
  });

  it("counts the visits of a month and the customers on contract", async () => {
    const month = today().slice(0, 7);
    const load = (await office("get", `/contracts/month-load?month=${month}`))
      .body as {
      total: number;
      days: { date: string; count: number }[];
      byCity: { city: string; count: number }[];
    };
    expect(load.total).toBeGreaterThan(0);
    expect(load.days.every((day) => day.date.startsWith(month))).toBe(true);
    await office("get", "/contracts/month-load?month=2026-13").expect(400);

    const customers = (await office("get", "/customers?view=on_contract"))
      .body as {
      customers: {
        contractCount: number;
        yearlyCents: number;
        nextServiceOn: string | null;
      }[];
      counts: Record<string, number>;
      totals: { onContract: number };
    };
    expect(customers.customers.length).toBeGreaterThan(0);
    expect(
      customers.customers.filter(
        (row) => !(row.contractCount > 0 && row.yearlyCents > 0),
      ),
    ).toEqual([]);
    expect(customers.counts.no_contract).toBeGreaterThan(0);
    const overdue = (await office("get", "/customers?view=overdue")).body as {
      customers: { overdue: boolean }[];
    };
    expect(overdue.customers.every((row) => row.overdue)).toBe(true);
    const sorted = (
      await office("get", "/customers?sort=next_service&frequency=monthly")
    ).body as {
      customers: { nextServiceOn: string | null }[];
    };
    const dates = sorted.customers.map((row) => row.nextServiceOn ?? "9999");
    expect(dates).toEqual([...dates].sort());
  });

  it("stays inside the company", async () => {
    const other = await test.createCompany("Other Grease Two");
    const otherOwner = await test.as(
      await test.createUser(other.id, ["admin"]),
    );
    const list = (await office("get", "/contracts")).body as {
      contracts: { id: string }[];
    };
    const first = list.contracts[0];
    if (!first) throw new Error("no contract");
    await otherOwner("get", `/contracts/${first.id}`).expect(404);
    await otherOwner("post", `/contracts/${first.id}/renew`, {}).expect(404);
    const { job } = await newWorkOrder([50]);
    await otherOwner("post", "/bookings", {
      jobId: job.id,
      technicianId: luis.id,
      date: workday(1),
      time: "09:00",
    }).expect(404);
    await otherOwner("get", `/hand-backs/${job.id}`).expect(404);
    await otherOwner("get", `/dispatch/suggestions?jobId=${job.id}`).expect(
      404,
    );
  });
});

describe("reminders the day before", () => {
  it("go out at 9 where the company is, once", async () => {
    const { job, name } = await newWorkOrder([50]);
    const visitDay = workday(12);
    await book(job.id, { date: visitDay, time: "10:00" });
    // Nothing yet: it is not the day before.
    expect(await sendVisitReminders(test.context)).toBe(0);

    const eve = zonedMoment(addDays(visitDay, -1), "09:20", TZ);
    const wait = eve.getTime() - test.context.now().getTime();
    test.moveClock(wait);
    expect(await sendVisitReminders(test.context)).toBe(1);
    expect(await sendVisitReminders(test.context)).toBe(0);
    await test.deliverMessages();
    const mail = test.outbox.emails.find((item) =>
      item.subject.startsWith(`Reminder: Luis Ramos comes to ${name}`),
    );
    expect(mail?.text).toContain("10:00 AM");
    const card = jobOf(await office("get", `/jobs/${job.id}`));
    expect(card.diary[0]?.text).toMatch(/^Reminder sent by (email|text) to /);

    // A company that switched reminders off gets none.
    await test.db
      .update(companies)
      .set({ remindCustomers: false })
      .where(eq(companies.id, companyId));
    const { job: quiet } = await newWorkOrder([50]);
    await book(quiet.id, {
      date: addDays(visitDay, 1),
      time: "10:00",
      technicianId: drashya.id,
      truckId: truck2,
    });
    test.moveClock(24 * 60 * 60 * 1000);
    expect(await sendVisitReminders(test.context)).toBe(0);
    test.moveClock(-wait - 24 * 60 * 60 * 1000);
    await test.db
      .update(companies)
      .set({ remindCustomers: true })
      .where(eq(companies.id, companyId));
  });
});
