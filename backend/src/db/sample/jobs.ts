import { eq } from "drizzle-orm";
import {
  extraLines,
  priceForCapacity,
  type PriceItem,
} from "../../modules/pricing/rules.ts";
import type { Transaction } from "../client.ts";
import {
  counters,
  jobDiary,
  jobLines,
  jobs,
  jobTemplates,
  locations,
  priceListItems,
  quotes,
  traps,
  users,
} from "../schema/index.ts";
import { at, EVERY, SAMPLE_JOBS } from "./story.ts";

const band = (code: string, from: number, to: number, dollars: number) => ({
  code,
  description: `${from} to ${to.toLocaleString("en-US")} gallons`,
  unitPriceCents: dollars * 100,
  capacityFrom: from,
  capacityTo: to,
});

/** The price list of the design. There is no price for 401 to 800 gallons. */
const PRICES = [
  band("50", 25, 50, 175),
  band("100", 51, 100, 220),
  band("200", 101, 200, 270),
  band("300", 201, 300, 320),
  band("400", 301, 400, 395),
  band("1000", 801, 1000, 550),
  { code: "$50 Off", description: "Loyalty discount", unitPriceCents: -5000 },
  {
    code: "Extra",
    description: "After hours or emergency, extra charge",
    unitPriceCents: 10_000,
    appliesTo: ["after_hours" as const, "emergency" as const],
  },
];

const INSTRUCTIONS =
  "Complete the service report on site: cleaning, measurements, photos and signatures. Give the customer the signed manifest copy. Log gallons on the truck load.";

export async function addSamplePrices(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const start = Date.now() - 60_000;
  await tx.insert(priceListItems).values(
    PRICES.map((price, position) => ({
      ...price,
      companyId,
      position,
      createdAt: new Date(start + position * 1000),
    })),
  );
  const templates = await tx
    .insert(jobTemplates)
    .values([
      {
        companyId,
        name: "Commercial grease trap cleaning",
        description: "Grease trap cleaning",
        instructions: INSTRUCTIONS,
        createdAt: new Date(start),
      },
      {
        companyId,
        name: "Emergency backup",
        description: "Emergency backup",
        instructions: `The kitchen is backing up: call the site contact before you leave. ${INSTRUCTIONS}`,
        category: "emergency" as const,
        createdAt: new Date(start + 1000),
      },
      {
        companyId,
        name: "Site survey",
        description: "Site survey: trap size, position and access",
        instructions:
          "Measure each trap, take a photo of it, and note the best way in.",
        addsCleaningPrice: false,
        createsManifest: false,
        durationMinutes: 30,
        createdAt: new Date(start + 2000),
      },
    ])
    .returning();
  if (templates.length !== 3) throw new Error("No sample job templates.");
}

/** The jobs of the prototype, 17 to 19 among them, and the ones before. */
export async function addSampleJobs(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const own = <T extends { companyId: string }>(rows: T[]) => rows;
  const [places, prices, templates, people, allTraps] = [
    own(
      await tx
        .select()
        .from(locations)
        .where(eq(locations.companyId, companyId)),
    ),
    own(
      await tx
        .select()
        .from(priceListItems)
        .where(eq(priceListItems.companyId, companyId)),
    ),
    own(
      await tx
        .select()
        .from(jobTemplates)
        .where(eq(jobTemplates.companyId, companyId)),
    ),
    own(await tx.select().from(users).where(eq(users.companyId, companyId))),
    own(await tx.select().from(traps).where(eq(traps.companyId, companyId))),
  ];
  const find = <T>(item: T | undefined, what: string): T => {
    if (!item) throw new Error(`The sample data has no ${what}.`);
    return item;
  };
  const cleaning = find(
    templates.find((item) => item.name.startsWith("Commercial")),
    "cleaning template",
  );
  const emergency = find(
    templates.find((item) => item.category === "emergency"),
    "emergency template",
  );
  const office = find(
    people.find((person) => person.name === "Drashya"),
    "Drashya",
  );
  const asLine = (item: PriceItem, description = item.description) => ({
    priceItemId: item.id,
    description,
    quantity: 1,
    unitPriceCents: item.unitPriceCents,
  });

  for (const sample of SAMPLE_JOBS) {
    const place = find(
      places.find((item) => item.name === sample.place),
      sample.place,
    );
    const capacity = allTraps
      .filter((trap) => trap.locationId === place.id)
      .reduce((sum, trap) => sum + trap.capacityGallons, 0);
    const price = find(priceForCapacity(prices, capacity), "price");
    const template = sample.category === "emergency" ? emergency : cleaning;
    const quoted = sample.source === "quote";
    const created =
      sample.number === 19
        ? at(0, "07:40")
        : quoted
          ? at(sample.number === 18 ? -2 : -1, "14:05")
          : at(sample.day - 2, "15:40");
    const end = new Date(
      at(sample.day, sample.time).getTime() + sample.minutes * 60_000,
    );
    const [job] = await tx
      .insert(jobs)
      .values({
        companyId,
        createdAt: created,
        number: sample.number,
        customerId: place.customerId,
        locationId: place.id,
        templateId: template.id,
        source: sample.source,
        category: sample.category ?? "standard",
        status: sample.status,
        description:
          sample.description ??
          (sample.frequency ? EVERY[sample.frequency] : cleaning.description),
        instructions: template.instructions,
        frequency: quoted ? sample.frequency : null,
        poNumber: sample.place === "Palm Diner" ? "PO-2291" : null,
        preferredTime: sample.number === 18 ? "mornings" : null,
        durationMinutes: sample.minutes,
        estimatedGallons: sample.gallons,
        closedAt: sample.status === "completed" ? end : null,
        createdBy: sample.source === "contract" ? null : office.id,
      })
      .returning();
    if (!job) throw new Error(`Job ${sample.number} was not saved.`);

    const discount = prices.find((item) => item.unitPriceCents < 0);
    const lines = [
      asLine(price, `Trap cleaning, ${price.description}`),
      ...(sample.discount && discount ? [asLine(discount)] : []),
      ...extraLines(prices, job.category),
    ];
    await tx.insert(jobLines).values(
      lines.map((line, position) => ({
        ...line,
        companyId,
        jobId: job.id,
        position,
      })),
    );

    const note = (moment: Date, author: string, text: string) => ({
      companyId,
      jobId: job.id,
      createdAt: moment,
      kind: "status" as const,
      author,
      authorId: author === office.name ? office.id : null,
      text,
    });
    const diary = [
      note(
        created,
        sample.source === "contract" ? "System" : office.name,
        sample.source === "contract"
          ? "Created from the contract as a work order."
          : "Job created.",
      ),
    ];
    if (quoted) {
      const sentAt = new Date(created.getTime() + 10 * 60_000);
      const accepted = sample.number === 18 ? at(-2, "15:40") : null;
      await tx.insert(quotes).values({
        companyId,
        jobId: job.id,
        createdAt: sentAt,
        sentAt,
        sentBy: office.id,
        acceptedAt: accepted,
        acceptedName: accepted ? "Lin Chen" : null,
      });
      diary.push(note(sentAt, office.name, "Quote made."));
      if (accepted) {
        diary.push(
          note(
            accepted,
            "Lin Chen",
            "Accepted the quote online. The job is a work order now.",
          ),
        );
      }
    }
    if (sample.status === "completed") {
      diary.push(note(end, sample.technician ?? "System", "Job completed."));
    }
    await tx.insert(jobDiary).values(diary);
  }

  await tx
    .insert(counters)
    .values({
      companyId,
      name: "job",
      nextNumber: SAMPLE_JOBS.length + 1,
    })
    .onConflictDoUpdate({
      target: [counters.companyId, counters.name],
      set: { nextNumber: SAMPLE_JOBS.length + 1 },
    });
}
