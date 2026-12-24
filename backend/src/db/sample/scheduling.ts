import { eq, inArray } from "drizzle-orm";
import { addDays, addMonths, localDate } from "../../lib/dates.ts";
import { nextDueDate } from "../../modules/contracts/rules.ts";
import { priceForCapacity } from "../../modules/pricing/rules.ts";
import type { Transaction } from "../client.ts";
import {
  bookings,
  closedDays,
  contractLines,
  contracts,
  handBacks,
  jobDiary,
  jobLines,
  jobs,
  jobTemplates,
  locations,
  priceListItems,
  queues,
  traps,
  trucks,
  users,
} from "../schema/index.ts";
import { at, day, SAMPLE_JOBS, TIME_ZONE } from "./story.ts";

/*
 * Module 4: the trucks, the bookings of the sample jobs, the job Luis handed
 * back, the contracts of the prototype's contracts page, two queues and the
 * holidays.
 */

type SampleContract = {
  place: string;
  frequency: "every_2_weeks" | "monthly" | "every_2_months" | "every_3_months";
  booking?: "fixed_date";
  technician?: "Luis Ramos" | "Drashya";
  /** Days from today until the renewal. */
  renewsIn: number;
  increase?: number;
  signed?: false;
  cancelNote?: string;
  /** Days the next visit is late, when the customer was missed. */
  late?: number;
};

const SAMPLE_CONTRACTS: SampleContract[] = [
  {
    place: "Bayside Grill",
    frequency: "every_3_months",
    booking: "fixed_date",
    technician: "Luis Ramos",
    renewsIn: 274,
    increase: 4,
  },
  {
    place: "Palm Diner",
    frequency: "monthly",
    booking: "fixed_date",
    technician: "Luis Ramos",
    renewsIn: 40,
    increase: 4,
  },
  { place: "Harbor Tacos", frequency: "monthly", renewsIn: 200, late: 12 },
  {
    place: "Reef Sushi",
    frequency: "every_2_weeks",
    technician: "Drashya",
    renewsIn: 20,
    increase: 4,
  },
  {
    place: "Lakeside Deli",
    frequency: "monthly",
    renewsIn: 150,
    cancelNote: "Closing for the season at the end of the month.",
  },
  {
    place: "Sunrise Cafe",
    frequency: "every_2_months",
    renewsIn: 300,
    signed: false,
  },
  { place: "Tiki Hut", frequency: "monthly", renewsIn: 240 },
  { place: "Mango Bar", frequency: "monthly", renewsIn: 240 },
  { place: "Gulf Pizza", frequency: "monthly", renewsIn: 330, increase: 4 },
  { place: "Coral Cafe", frequency: "monthly", renewsIn: 180 },
  { place: "Marina Cafe", frequency: "every_2_months", renewsIn: 180 },
  { place: "Sunset Bakery", frequency: "every_2_months", renewsIn: 180 },
];

export async function addSampleScheduling(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const people = await tx
    .select()
    .from(users)
    .where(eq(users.companyId, companyId));
  const find = <T>(item: T | undefined, what: string): T => {
    if (!item) throw new Error(`The sample data has no ${what}.`);
    return item;
  };
  const person = (name: string) =>
    find(
      people.find((item) => item.name === name),
      name,
    );
  const luis = person("Luis Ramos");
  const drashya = person("Drashya");
  const mitul = person("Mitul");
  const start = Date.now() - 60_000;

  /* ---------- Trucks ---------- */
  const fleet = await tx
    .insert(trucks)
    .values([
      {
        companyId,
        name: "Truck 1",
        tankGallons: [250, 250, 250, 250],
        defaultDriverId: luis.id,
        createdAt: new Date(start),
      },
      {
        companyId,
        name: "Truck 2",
        tankGallons: [300, 300],
        defaultDriverId: drashya.id,
        createdAt: new Date(start + 1000),
      },
    ])
    .returning();
  const truckOf = (technicianId: string) =>
    fleet.find((truck) => truck.defaultDriverId === technicianId) ?? null;

  /* ---------- Bookings of the sample jobs ---------- */
  const allJobs = await tx
    .select()
    .from(jobs)
    .where(eq(jobs.companyId, companyId));
  const diary: (typeof jobDiary.$inferInsert)[] = [];
  for (const sample of SAMPLE_JOBS) {
    if (!sample.technician) continue;
    const job = find(
      allJobs.find((item) => item.number === sample.number),
      `job ${sample.number}`,
    );
    const technician = person(sample.technician);
    const startsAt = at(sample.day, sample.time);
    const endsAt = new Date(startsAt.getTime() + sample.minutes * 60_000);
    const status =
      sample.status === "completed"
        ? "done"
        : sample.status === "in_progress"
          ? "on_site"
          : sample.number === 20
            ? "handed_back"
            : "scheduled";
    const [booking] = await tx
      .insert(bookings)
      .values({
        companyId,
        jobId: job.id,
        kind: "visit",
        technicianId: technician.id,
        truckId: truckOf(technician.id)?.id ?? null,
        startsAt,
        endsAt,
        status,
        estimatedGallons: job.estimatedGallons,
        onMyWayAt:
          status === "done" || status === "on_site"
            ? new Date(startsAt.getTime() - 25 * 60_000)
            : null,
        arrivesAt:
          status === "done" || status === "on_site"
            ? new Date(startsAt.getTime() + 5 * 60_000)
            : null,
        startedAt: status === "done" || status === "on_site" ? startsAt : null,
        finishedAt: status === "done" ? endsAt : null,
        reminderSentAt:
          sample.day <= 0 && status !== "handed_back"
            ? at(sample.day - 1, "09:00")
            : null,
        createdBy: drashya.id,
        createdAt: job.createdAt,
      })
      .returning();
    if (!booking) throw new Error(`Booking ${sample.number} was not saved.`);
    diary.push({
      companyId,
      jobId: job.id,
      createdAt: new Date(job.createdAt.getTime() + 60_000),
      kind: "status",
      author: drashya.name,
      authorId: drashya.id,
      text: `Booked with ${technician.name}.`,
    });
    if (status === "handed_back") {
      const handedAt = at(0, "12:05");
      await tx.insert(handBacks).values({
        companyId,
        bookingId: booking.id,
        jobId: job.id,
        technicianId: technician.id,
        reason: "equipment_problem",
        note: "Pump hose repair. Free from 2:30 PM.",
        createdAt: handedAt,
      });
      diary.push({
        companyId,
        jobId: job.id,
        createdAt: handedAt,
        kind: "status",
        author: technician.name,
        authorId: technician.id,
        text: "Handed back: equipment problem. Pump hose repair. Free from 2:30 PM.",
      });
    }
    if (status === "on_site") {
      diary.push({
        companyId,
        jobId: job.id,
        createdAt: startsAt,
        kind: "status",
        author: technician.name,
        authorId: technician.id,
        text: "Started on site.",
      });
    }
  }
  // Drashya empties Truck 2 first thing; Mitul looks at a new restaurant.
  await tx.insert(bookings).values([
    {
      companyId,
      kind: "disposal_run",
      technicianId: drashya.id,
      truckId: truckOf(drashya.id)?.id ?? null,
      startsAt: at(0, "08:30"),
      endsAt: at(0, "10:00"),
      status: "done",
      note: "Disposal run: Fort Myers facility",
      createdBy: drashya.id,
      createdAt: at(-1, "16:00"),
    },
    {
      companyId,
      kind: "survey",
      technicianId: mitul.id,
      truckId: null,
      startsAt: at(0, "14:00"),
      endsAt: at(0, "15:00"),
      status: "scheduled",
      note: "Site survey: new taqueria on Cleveland Ave",
      createdBy: mitul.id,
      createdAt: at(-1, "16:05"),
    },
  ]);
  if (diary.length > 0) await tx.insert(jobDiary).values(diary);

  /* ---------- Contracts ---------- */
  const [places, prices, templates, allTraps] = await Promise.all([
    tx.select().from(locations).where(eq(locations.companyId, companyId)),
    tx
      .select()
      .from(priceListItems)
      .where(eq(priceListItems.companyId, companyId)),
    tx.select().from(jobTemplates).where(eq(jobTemplates.companyId, companyId)),
    tx.select().from(traps).where(eq(traps.companyId, companyId)),
  ]);
  const cleaning = find(
    templates.find((item) => item.name.startsWith("Commercial")),
    "cleaning template",
  );
  const today = localDate(new Date(), TIME_ZONE);
  for (const [index, sample] of SAMPLE_CONTRACTS.entries()) {
    const place = find(
      places.find((item) => item.name === sample.place),
      sample.place,
    );
    const capacity = allTraps
      .filter((trap) => trap.locationId === place.id)
      .reduce((sum, trap) => sum + trap.capacityGallons, 0);
    const price = find(priceForCapacity(prices, capacity), "price");
    const own = SAMPLE_JOBS.filter(
      (job) => job.place === sample.place && job.source === "contract",
    );
    const first = own[0];
    const last = own.at(-1);
    const startsOn = first ? day(first.day) : day(-30);
    // The next visit counts from the last one that is planned or done.
    let nextVisitOn = sample.late
      ? day(-sample.late)
      : last
        ? nextDueDate(day(last.day), sample.frequency)
        : nextDueDate(today, sample.frequency);
    if (!sample.late && nextVisitOn < today) {
      nextVisitOn = nextDueDate(nextVisitOn, sample.frequency);
    }
    const technician = sample.technician ? person(sample.technician) : null;
    const [contract] = await tx
      .insert(contracts)
      .values({
        companyId,
        customerId: place.customerId,
        locationId: place.id,
        templateId: cleaning.id,
        frequency: sample.frequency,
        booking: sample.booking ?? "flexible",
        startsOn,
        nextVisitOn,
        renewsOn: day(sample.renewsIn),
        yearlyIncreasePercent: sample.increase ?? 0,
        signedOn: sample.signed === false ? null : startsOn,
        visitTime: first?.time ?? "09:00",
        durationMinutes: first?.minutes ?? 60,
        technicianId: technician?.id ?? null,
        cancelRequestedAt: sample.cancelNote ? at(-3, "11:20") : null,
        cancelNote: sample.cancelNote ?? null,
        notes:
          sample.signed === false
            ? "From quote 4, accepted online. Waiting for the signed agreement."
            : null,
        createdBy: mitul.id,
        createdAt: new Date(start + 2000 + index * 1000),
      })
      .returning();
    if (!contract) throw new Error(`${sample.place} contract was not saved.`);
    const discount =
      sample.place === "Palm Diner"
        ? prices.find((item) => item.unitPriceCents < 0)
        : undefined;
    await tx.insert(contractLines).values([
      {
        companyId,
        contractId: contract.id,
        priceItemId: price.id,
        description: `Trap cleaning, ${price.description}`,
        quantity: 1,
        unitPriceCents: price.unitPriceCents,
        position: 0,
      },
      ...(discount
        ? [
            {
              companyId,
              contractId: contract.id,
              priceItemId: discount.id,
              description: discount.description,
              quantity: 1,
              unitPriceCents: discount.unitPriceCents,
              position: 1,
            },
          ]
        : []),
    ]);
    const ownIds = allJobs
      .filter((job) => own.some((item) => item.number === job.number))
      .map((job) => job.id);
    if (ownIds.length > 0) {
      await tx
        .update(jobs)
        .set({ contractId: contract.id })
        .where(inArray(jobs.id, ownIds));
    }
    // The accepted repeat quote of Ocean Wok is a contract too, not signed.
  }
  const oceanWok = allJobs.find((job) => job.number === 18);
  const oceanPlace = places.find((item) => item.name === "Ocean Wok");
  if (oceanWok && oceanPlace) {
    const lines = await tx
      .select()
      .from(jobLines)
      .where(eq(jobLines.jobId, oceanWok.id));
    const [contract] = await tx
      .insert(contracts)
      .values({
        companyId,
        customerId: oceanPlace.customerId,
        locationId: oceanPlace.id,
        templateId: cleaning.id,
        frequency: "monthly",
        booking: "flexible",
        startsOn: day(-2),
        nextVisitOn: day(-2),
        renewsOn: addMonths(day(-2), 12),
        yearlyIncreasePercent: 0,
        visitTime: "09:00",
        durationMinutes: oceanWok.durationMinutes,
        notes: "From quote 18, accepted online.",
        createdAt: at(-2, "15:40"),
      })
      .returning();
    if (contract) {
      await tx.insert(contractLines).values(
        lines.map((line, position) => ({
          companyId,
          contractId: contract.id,
          priceItemId: line.priceItemId,
          description: line.description,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          position,
        })),
      );
      await tx
        .update(jobs)
        .set({ contractId: contract.id })
        .where(eq(jobs.id, oceanWok.id));
    }
  }

  /* ---------- Queues and closed days ---------- */
  const [waiting] = await tx
    .insert(queues)
    .values([
      {
        companyId,
        name: "Waiting for the customer",
        position: 0,
        createdAt: new Date(start),
      },
      {
        companyId,
        name: "Parts on order",
        position: 1,
        createdAt: new Date(start + 1000),
      },
    ])
    .returning();
  // The Tiki Hut emergency waits for the kitchen to call back.
  const tiki = allJobs.find((job) => job.number === 19);
  if (tiki && waiting) {
    await tx
      .update(jobs)
      .set({ queueId: waiting.id, holdUntil: addDays(today, 1) })
      .where(eq(jobs.id, tiki.id));
  }
  const year = Number(today.slice(0, 4));
  const holidays = [
    { date: `${year}-12-25`, reason: "Christmas Day" },
    { date: `${year + 1}-01-01`, reason: "New Year's Day" },
    { date: `${year + 1}-07-04`, reason: "Independence Day" },
  ].filter((holiday) => holiday.date >= today);
  if (holidays.length > 0) {
    await tx
      .insert(closedDays)
      .values(holidays.map((holiday) => ({ ...holiday, companyId })));
  }
}
