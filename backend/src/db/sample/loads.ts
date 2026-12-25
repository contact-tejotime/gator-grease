import { and, asc, eq, sql } from "drizzle-orm";
import { addDays, dateLabel } from "../../lib/dates.ts";
import { loadCompany } from "../../modules/company/company.ts";
import { ensureFloridaRule } from "../../modules/loads/facility.ts";
import { recordPickup } from "../../modules/loads/loads.ts";
import { printedOf } from "../../modules/loads/manifests.ts";
import { loadLabel, manifestLabel } from "../../modules/loads/rules.ts";
import type { Storage } from "../../storage/storage.ts";
import type { Transaction } from "../client.ts";
import {
  authorities,
  bookings,
  companies,
  counters,
  disposalFacilities,
  disposalReports,
  files,
  jobDiary,
  jobs,
  manifests,
  serviceReports,
  trucks,
  truckLoads,
  users,
} from "../schema/index.ts";
import { signaturePicture, ticketPhoto } from "./pictures.ts";
import { at, day, SAMPLE_JOBS } from "./story.ts";

/*
 * Module 6: the facility, the Florida rule and the loads of the prototype's
 * Office 10. Truck 1 emptied L-0039 and L-0040 and is collecting on L-0042;
 * Drashya emptied Truck 2's L-0041 this morning, 4 gallons short, so the
 * office still has to close it. M-1024 has 11 days left to send.
 */

type Disposal = {
  /** Disposed after the pickups of this day. */
  day: number;
  truck: "Truck 1" | "Truck 2";
  received: (collected: number) => number;
  ticket: string;
  /** Closed by the office, days after the disposal. */
  closedAfter?: number;
  /** Manifests of these jobs stay to send; the others were sent. */
  unsent: number[];
};

const DISPOSALS: Disposal[] = [
  {
    day: -60,
    truck: "Truck 1",
    received: (collected) => collected,
    ticket: "T-55702",
    closedAfter: 1,
    unsent: [],
  },
  {
    day: -19,
    truck: "Truck 1",
    received: (collected) => collected,
    ticket: "T-55790",
    closedAfter: 1,
    unsent: [12],
  },
  {
    day: 0,
    truck: "Truck 2",
    received: (collected) => collected - 4,
    ticket: "T-55871",
    unsent: [8, 13],
  },
];

export async function addSampleLoads(
  tx: Transaction,
  companyId: string,
  storage: Storage,
) {
  // The state form asks for these. Placeholders until the client sends them.
  await tx
    .update(companies)
    .set({
      city: sql`coalesce(${companies.city}, '[CITY]')`,
      zip: sql`coalesce(${companies.zip}, '[ZIP]')`,
      county: sql`coalesce(${companies.county}, '[COUNTY]')`,
      contactName: sql`coalesce(${companies.contactName}, '[CONTACT NAME]')`,
      // The contact email stays empty: a placeholder there is not an email,
      // and the company form would refuse to save until it is retyped.
    })
    .where(eq(companies.id, companyId));
  const company = await loadCompany(tx, companyId);
  const [facility] = await tx
    .insert(disposalFacilities)
    .values({
      companyId,
      name: "[FACILITY NAME]",
      address: "[FACILITY ADDRESS]",
      city: "Fort Myers",
      state: "FL",
      zip: "[ZIP]",
      county: "Lee",
      phone: "[PHONE]",
      contactName: "[CONTACT NAME]",
      permitNumber: "[PERMIT NUMBER]",
      certified: true,
    })
    .returning();
  if (!facility) throw new Error("The facility was not saved.");
  await ensureFloridaRule(tx, companyId);
  // Lehigh Acres is not a city, so its manifests have no city copy.
  await tx
    .insert(authorities)
    .values([
      { companyId, kind: "city", name: "Lehigh Acres", manifestEmail: null },
      {
        companyId,
        kind: "city",
        name: "Fort Myers Beach",
        manifestEmail: "manifests@fortmyersbeach-city.example",
      },
    ])
    .onConflictDoNothing();

  const staff = await tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.companyId, companyId));
  const person = (name: string) => {
    const found = staff.find((item) => item.name === name);
    if (!found) throw new Error(`${name} is missing.`);
    return found;
  };
  const drashya = person("Drashya");
  const allJobs = await tx
    .select()
    .from(jobs)
    .where(eq(jobs.companyId, companyId));
  const visits = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.companyId, companyId), eq(bookings.kind, "visit")));
  const reports = await tx
    .select()
    .from(serviceReports)
    .where(eq(serviceReports.companyId, companyId));

  // The numbers of the prototype: L-0039 first, M-1024 for Lakeside Deli.
  await tx
    .insert(counters)
    .values([
      { companyId, name: "load", nextNumber: 39 },
      { companyId, name: "manifest", nextNumber: 1013 },
    ])
    .onConflictDoNothing();

  const written: string[] = [];
  const picture = async (data: Buffer, name: string, when: Date) => {
    const { path, sizeBytes } = await storage.put(data, {
      companyId,
      extension: "png",
    });
    written.push(path);
    const [file] = await tx
      .insert(files)
      .values({
        companyId,
        path,
        originalName: name,
        contentType: "image/png",
        sizeBytes,
        uploadedBy: null,
        createdAt: when,
      })
      .returning();
    if (!file) throw new Error(`${name} was not saved.`);
    return file.id;
  };

  try {
    const completed = SAMPLE_JOBS.filter(
      (sample) => sample.status === "completed",
    ).sort((a, b) => a.day - b.day || a.number - b.number);
    let next = 0;
    for (const disposal of [...DISPOSALS, null]) {
      // Every visit before this disposal goes on its truck first.
      while (next < completed.length) {
        const sample = completed[next];
        if (!sample || (disposal && sample.day > disposal.day)) break;
        next += 1;
        const job = allJobs.find((item) => item.number === sample.number);
        const booking = visits.find((item) => item.jobId === job?.id);
        const report = reports.find((item) => item.jobId === job?.id);
        if (!job || !booking || !report?.totalGallons) continue;
        const finished = booking.finishedAt ?? at(sample.day, sample.time);
        await recordPickup({ now: () => finished }, tx, {
          company,
          job,
          booking,
          report,
          gallons: report.totalGallons,
          author: person(sample.technician ?? "Luis Ramos"),
        });
      }
      if (disposal) await dispose(disposal);
    }
  } catch (error) {
    await Promise.all(written.map((path) => storage.delete(path)));
    throw error;
  }

  async function dispose(disposal: Disposal) {
    const [load] = await tx
      .select({ load: truckLoads })
      .from(truckLoads)
      .innerJoin(trucks, eq(trucks.id, truckLoads.truckId))
      .where(
        and(
          eq(truckLoads.companyId, companyId),
          eq(truckLoads.status, "open"),
          eq(trucks.name, disposal.truck),
        ),
      );
    if (!load) throw new Error(`${disposal.truck} has no open load.`);
    const { id, number } = load.load;
    const papers = await tx
      .select()
      .from(manifests)
      .where(eq(manifests.loadId, id))
      .orderBy(asc(manifests.number));
    const collected =
      (
        await tx.execute<{ total: number }>(
          sql`select coalesce(sum(gallons), 0)::int as total from load_pickups where load_id = ${id}`,
        )
      ).rows[0]?.total ?? 0;
    const driver = person(
      disposal.truck === "Truck 2" ? "Drashya" : "Luis Ramos",
    );
    const disposedOn = day(disposal.day);
    const when = at(disposal.day, disposal.day === 0 ? "09:40" : "15:30");
    await tx.insert(disposalReports).values({
      companyId,
      loadId: id,
      facilityId: facility?.id,
      disposedOn,
      takenBy: driver.id,
      operatorName: "Dale Moore",
      gallonsReceived: disposal.received(collected),
      ticketNumber: disposal.ticket,
      ticketPhotoFileId: await picture(
        ticketPhoto(number),
        `Ticket ${loadLabel(number)}.png`,
        when,
      ),
      haulerName: driver.name,
      haulerSignatureFileId: await picture(
        signaturePicture(number),
        `hauler signature ${loadLabel(number)}.png`,
        when,
      ),
      haulerSignedAt: when,
      operatorSignatureFileId: await picture(
        signaturePicture(number + 7),
        `operator signature ${loadLabel(number)}.png`,
        when,
      ),
      operatorSignedAt: when,
      recordedBy: driver.id,
      recordedAt: when,
      createdAt: when,
    });
    const closedAt =
      disposal.closedAfter === undefined
        ? null
        : at(disposal.day + disposal.closedAfter, "10:00");
    await tx
      .update(truckLoads)
      .set(
        closedAt
          ? { status: "closed", closedAt, closedBy: drashya.id }
          : { status: "disposed" },
      )
      .where(eq(truckLoads.id, id));

    const dueOn = addDays(disposedOn, 30);
    const diary: (typeof jobDiary.$inferInsert)[] = [];
    for (const paper of papers) {
      const job = allJobs.find((item) => item.id === paper.jobId);
      const unsent = disposal.unsent.includes(job?.number ?? 0);
      await tx
        .update(manifests)
        .set({ status: "ready_to_send", dueOn })
        .where(eq(manifests.id, paper.id));
      diary.push({
        companyId,
        jobId: paper.jobId,
        createdAt: when,
        kind: "status",
        author: driver.name,
        authorId: driver.id,
        text: `Load ${loadLabel(number)} emptied at ${facility?.name} on ${dateLabel(disposedOn)}. Manifest ${manifestLabel(paper.number)} is ready.`,
      });
      if (unsent) continue;
      const sentAt = at(disposal.day + 4, "11:00");
      const printed = await printedOf(tx, company, {
        ...paper,
        status: "ready_to_send",
        dueOn,
      });
      await tx
        .update(manifests)
        .set({
          status: "sent",
          printed,
          sentToRestaurantAt: sentAt,
          sentToCountyAt: sentAt,
          sentToCityAt: sentAt,
          sentBy: drashya.id,
          sentHow: "email",
        })
        .where(eq(manifests.id, paper.id));
      diary.push({
        companyId,
        jobId: paper.jobId,
        createdAt: sentAt,
        kind: "status",
        author: drashya.name,
        authorId: drashya.id,
        text: `Manifest ${manifestLabel(paper.number)} sent to the restaurant, the county and the city.`,
      });
    }
    if (diary.length > 0) await tx.insert(jobDiary).values(diary);
  }
}
