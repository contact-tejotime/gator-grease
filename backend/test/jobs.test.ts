import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { companies, messages } from "../src/db/schema/index.ts";
import { csvFile } from "../src/lib/csv.ts";
import { stageOf } from "../src/modules/jobs/stage.ts";
import { printable } from "../src/pdf/text.ts";
import {
  estimateProfit,
  priceForCapacity,
  totalsOf,
} from "../src/modules/pricing/rules.ts";
import { createTestApp, errorOf, tokenOf } from "./helpers.ts";
import { addPrices, addPlace } from "./records.ts";

const test = await createTestApp({ messagesOn: true });
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type JobAnswer = {
  job: Json & { number: number; status: string };
  lines: { description: string; unitPriceCents: number }[];
  totalCents: number;
  missingPrice: boolean;
  quote: Json | null;
  diary: { text: string; delivery: string | null; author: string }[];
  profit: Record<string, number>;
};
let companyId: string;
let owner: Call;
let office: Call;
let technician: Call;
let stranger: Call;
let cleaningId: string;
let emergencyId: string;

const jobOf = (answer: { body: unknown }) => answer.body as JobAnswer;

async function newJob(gallons = [50, 50], extra = {}): Promise<JobAnswer> {
  const { locationId } = await addPlace(office, gallons);
  const answer = await office("post", "/jobs", { locationId, ...extra });
  expect(answer.status).toBe(201);
  return jobOf(answer);
}

beforeAll(async () => {
  const company = await test.createCompany();
  companyId = company.id;
  await test.db
    .update(companies)
    .set({ laborCentsPerHour: 2800, fuelCentsPerJob: 900 })
    .where(eq(companies.id, companyId));
  owner = await test.as(await test.createUser(companyId, ["admin"]));
  office = await test.as(
    await test.createUser(companyId, ["admin"], {
      name: "Drashya",
      email: "office@company.test",
    }),
  );
  technician = await test.as(await test.createUser(companyId, ["technician"]));
  ({ cleaningId, emergencyId } = await addPrices(owner));
  const other = await test.createCompany("Other Grease");
  stranger = await test.as(await test.createUser(other.id, ["admin"]));
});

describe("steps of the job card", () => {
  const at = (changes: Partial<Parameters<typeof stageOf>[0]>) =>
    stageOf({
      status: "completed",
      booked: true,
      invoiceSent: false,
      paid: false,
      reportSent: false,
      ...changes,
    });

  it("follows the job from created to report sent", () => {
    expect(at({ status: "quote" })).toBe("created");
    expect(at({ status: "work_order", booked: false })).toBe("work_order");
    expect(at({ status: "work_order" })).toBe("scheduled");
    expect(at({ status: "in_progress" })).toBe("in_progress");
    expect(at({})).toBe("completed");
    expect(at({ invoiceSent: true })).toBe("invoiced");
    expect(at({ invoiceSent: true, paid: true })).toBe("paid");
    expect(at({ paid: true, reportSent: true })).toBe("report_sent");
    expect(at({ status: "cancelled" })).toBeNull();
  });
});

describe("price rules, with the numbers of the design", () => {
  it("picks the price by the size of all traps", () => {
    const prices = [
      { code: "50", capacityFrom: 25, capacityTo: 50 },
      { code: "100", capacityFrom: 51, capacityTo: 100 },
      { code: "Extra", capacityFrom: null, capacityTo: null },
    ];
    expect(priceForCapacity(prices, 100)?.code).toBe("100");
    expect(priceForCapacity(prices, 50)?.code).toBe("50");
    expect(priceForCapacity(prices, 540)).toBeUndefined();
  });

  it("works out the profit of job 17", () => {
    expect(
      estimateProfit(
        { revenueCents: 17000, laborMinutes: 60, gallons: 96 },
        {
          laborCentsPerHour: 2800,
          fuelCentsPerJob: 900,
          disposalCentsPer100Gallons: 1800,
        },
      ),
    ).toMatchObject({
      disposalCents: 1728,
      profitCents: 11572,
      marginPercent: 68,
    });
  });

  it("adds tax to the total, never to a negative one", () => {
    const line = { quantity: 2, unitPriceCents: 9999 };
    expect(totalsOf([line], 650)).toEqual({
      subtotalCents: 19998,
      taxCents: 1300,
      totalCents: 21298,
    });
    expect(totalsOf([{ quantity: 1, unitPriceCents: -500 }], 650)).toEqual({
      subtotalCents: -500,
      taxCents: 0,
      totalCents: -500,
    });
  });
});

describe("prices and templates", () => {
  it("are changed by an admin, not by a technician", async () => {
    await technician("post", "/price-list", {
      code: "x",
      description: "x",
      unitPriceCents: 1,
    }).expect(403);
    const overlap = await owner("post", "/price-list", {
      code: "75",
      description: "75 gallons",
      unitPriceCents: 100,
      capacityFrom: 60,
      capacityTo: 80,
    });
    expect(errorOf(overlap).fields?.capacityFrom).toMatch(/Price 100 already/);
    const twice = await owner("post", "/price-list", {
      code: "extra",
      description: "Again",
      unitPriceCents: 100,
    });
    expect(twice.status).toBe(409);
    const half = await owner("post", "/price-list", {
      code: "half",
      description: "Half",
      unitPriceCents: 100,
      capacityFrom: 2000,
    });
    expect(errorOf(half).fields?.capacityTo).toBeDefined();
  });

  it("does not remove a price a template needs", async () => {
    const item = (
      await owner("post", "/price-list", {
        code: "Lid",
        description: "New lid",
        unitPriceCents: 4500,
      })
    ).body as Json;
    const template = (
      await owner("post", "/job-templates", {
        name: "With lid",
        description: "Cleaning with a new lid",
        instructions: null,
        category: "standard",
        addsCleaningPrice: true,
        createsManifest: true,
        durationMinutes: 90,
        lines: [{ priceItemId: item.id, quantity: 2 }],
      })
    ).body as Json;
    const refused = await owner("delete", `/price-list/${item.id}`);
    expect(errorOf(refused).message).toContain("With lid");

    const { lines, totalCents } = await newJob([100], {
      templateId: template.id,
    });
    expect(lines.map((line) => line.description)).toEqual([
      "Trap cleaning, 51 to 100 gallons",
      "New lid",
    ]);
    expect(totalCents).toBe(22000 + 9000);

    await owner("patch", `/job-templates/${template.id}`, { archived: true });
    await owner("delete", `/price-list/${item.id}`).expect(204);
    await stranger("patch", `/job-templates/${cleaningId}`, {
      name: "Mine",
    }).expect(404);
  });

  it("estimates a visit before there is a job", async () => {
    const { locationId } = await addPlace(office, [50, 50]);
    const answer = await office("post", "/pricing/estimate", {
      locationId,
      templateId: emergencyId,
      category: "emergency",
    });
    expect(answer.body).toMatchObject({ totalCents: 32000 });
  });
});

describe("a new job", () => {
  it("starts from the template, with the price for the traps", async () => {
    const created = await newJob([50, 50]);
    expect(created).toMatchObject({
      job: { status: "draft", estimatedGallons: 100, category: "standard" },
      totalCents: 22000,
      missingPrice: false,
      profit: { profitCents: 22000 - 2800 - 900 - 1800 },
    });
    const next = await newJob();
    expect(next.job.number).toBe(created.job.number + 1);
  });

  it("adds and removes the extra charge with the category", async () => {
    const { job } = await newJob([100]);
    const change = async (body: object) =>
      jobOf(await office("patch", `/jobs/${job.id}`, body));
    expect((await change({ category: "after_hours" })).totalCents).toBe(32000);
    expect((await change({ category: "emergency" })).totalCents).toBe(32000);
    expect((await change({ category: "standard" })).totalCents).toBe(22000);
    expect((await change({ templateId: emergencyId })).job).toMatchObject({
      category: "emergency",
      description: "Emergency backup",
    });
    expect((await change({ poNumber: "PO-1" })).job).toMatchObject({
      poNumber: "PO-1",
      category: "emergency",
    });
  });

  it("asks the office for a price the list does not have", async () => {
    const { job, missingPrice, lines } = await newJob([540]);
    expect(missingPrice).toBe(true);
    expect(lines).toMatchObject([
      { description: "Trap cleaning, 540 gallons", unitPriceCents: 0 },
    ]);
    const refused = await office("post", `/jobs/${job.id}/send-quote`, {
      email: null,
      mobile: null,
    });
    expect(errorOf(refused).message).toMatch(/Add a price/);
  });

  it("refuses bad input and archived places", async () => {
    const { locationId } = await addPlace(office, [50]);
    const bad = await office("post", "/jobs", {
      locationId,
      category: "sometimes",
      durationMinutes: 2,
      companyId,
    });
    expect(Object.keys(errorOf(bad).fields ?? {}).sort()).toEqual([
      "category",
      "durationMinutes",
      "form",
    ]);
    await office("patch", `/locations/${locationId}`, { archived: true });
    await office("post", "/jobs", { locationId }).expect(409);
  });

  it("keeps lines the office typed, and notes a new price", async () => {
    const { job } = await newJob([100]);
    await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
    const saved = jobOf(
      await office("put", `/jobs/${job.id}/lines`, {
        lines: [
          { description: "Special price", quantity: 1, unitPriceCents: 17000 },
        ],
      }),
    );
    expect(saved.totalCents).toBe(17000);
    expect(saved.diary[0]).toMatchObject({
      text: "Price changed from $220.00 to $170.00.",
      author: "Drashya",
    });
    const wrong = await office("put", `/jobs/${job.id}/lines`, {
      lines: [
        {
          priceItemId: job.id,
          description: "x",
          quantity: 0,
          unitPriceCents: 1,
        },
      ],
    });
    expect(errorOf(wrong).fields).toHaveProperty(["lines.0.quantity"]);
  });
});

describe("a quote, from sent to accepted", () => {
  it("goes by email and text, is read, asked about and accepted", async () => {
    const { job } = await newJob([100], { frequency: "monthly" });
    const sent = await office("post", `/jobs/${job.id}/send-quote`, {
      email: "lin@oceanwok.test",
      mobile: "239-555-0164",
    });
    expect(sent.status).toBe(200);
    const { url } = sent.body as { url: string };
    expect(url).toMatch(/^http:\/\/users\.test\/quote\//);
    await test.deliverMessages();
    const mail = test.outbox.emails.at(-1);
    expect(mail).toMatchObject({ to: "lin@oceanwok.test" });
    expect(mail?.text).toContain(url);
    expect(mail?.attachments?.[0]?.content.subarray(0, 5).toString()).toBe(
      "%PDF-",
    );
    expect(test.outbox.texts.at(-1)?.text).toContain(url);

    const visitor = test.guest("user");
    const page = `/public/quotes/${tokenOf(url)}`;
    const read = await visitor("get", page);
    expect(read.body).toMatchObject({
      state: "open",
      totalCents: 22000,
      frequency: "monthly",
    });
    // Nothing the customer must not see.
    expect(JSON.stringify(read.body)).not.toMatch(/profit|diary|labor|notes/i);

    const pdf = await visitor("get", `${page}/pdf`);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");

    await visitor("post", `${page}/question`, {
      text: "Can you come before 9?",
    }).expect(204);
    await visitor("post", `${page}/accept`, { name: "L" }).expect(400);
    await visitor("post", `${page}/accept`, { name: "Lin Chen" }).expect(204);
    // Tapping twice is fine, and does not change the name.
    await visitor("post", `${page}/accept`, { name: "Someone" }).expect(204);
    await visitor("patch", `${page}/preferred-time`, {
      preferredTime: "mornings",
    }).expect(204);

    const after = jobOf(await office("get", `/jobs/${job.id}`));
    expect(after.job).toMatchObject({
      status: "work_order",
      source: "quote",
      preferredTime: "mornings",
    });
    expect(after.quote).toMatchObject({
      acceptedName: "Lin Chen",
      signedFileId: expect.any(String) as string,
    });
    const texts = after.diary.map((entry) => entry.text).join("\n");
    expect(texts).toContain("Accepted the quote online.");
    expect(texts).toContain("Asked about the quote: Can you come before 9?");

    await test.deliverMessages();
    const subjects = test.outbox.emails
      .filter((email) => email.to === "office@company.test")
      .map((email) => email.subject);
    expect(subjects).toEqual([
      expect.stringContaining("asked") as string,
      expect.stringContaining("accepted") as string,
    ]);
  });

  it("closes when the job is cancelled, and when the link is old", async () => {
    const { job } = await newJob([100]);
    await office("post", `/jobs/${job.id}/quote-link`).expect(409);
    await office("post", `/jobs/${job.id}/send-quote`, {
      email: null,
      mobile: null,
    }).expect(200);
    const link = await office("post", `/jobs/${job.id}/quote-link`);
    const token = tokenOf((link.body as { url: string }).url);
    await office("post", `/jobs/${job.id}/cancel`).expect(204);
    const visitor = test.guest("user");
    expect(
      (await visitor("get", `/public/quotes/${token}`)).body,
    ).toMatchObject({ state: "closed" });
    const late = await visitor("post", `/public/quotes/${token}/accept`, {
      name: "Lin Chen",
    });
    expect(errorOf(late).code).toBe("quote_closed");
    await visitor("get", `/public/quotes/${"x".repeat(43)}`).expect(404);

    // A closed job does not change anymore.
    const refused = await office("patch", `/jobs/${job.id}`, { poNumber: "1" });
    expect(errorOf(refused).code).toBe("job_closed");

    test.moveClock(91 * 24 * 60 * 60 * 1000);
    await visitor("get", `/public/quotes/${token}`).expect(404);
    test.moveClock(-91 * 24 * 60 * 60 * 1000);
  });
});

describe("the job card", () => {
  it("keeps notes, messages and documents in the diary", async () => {
    const { job } = await newJob();
    await office("post", `/jobs/${job.id}/diary`, { text: "Called Ken." });
    await office("post", `/jobs/${job.id}/diary`, { text: " " }).expect(400);
    const message = await office("post", `/jobs/${job.id}/message`, {
      channel: "text",
      to: "site",
      text: "We come at 9.",
    });
    expect(message.body).toMatchObject({ sent: [{ channel: "text" }] });
    const nobody = await office("post", `/jobs/${job.id}/message`, {
      channel: "email",
      to: "site",
      text: "Hello",
    });
    expect(errorOf(nobody).fields?.to).toMatch(/no email/);
    await office("post", `/jobs/${job.id}/documents`)
      .set("content-type", "application/pdf")
      .set("x-file-name", "order.pdf")
      .send(Buffer.from("%PDF-1.7 test"))
      .expect(201);
    const { entries } = (await office("get", `/jobs/${job.id}/diary`)).body as {
      entries: Record<string, unknown>[];
    };
    expect(entries.map((entry) => entry.kind)).toEqual([
      "file",
      "message",
      "note",
      "status",
    ]);
    expect(entries[0]).toMatchObject({ fileName: "order.pdf" });
    expect(entries[1]).toMatchObject({ delivery: "queued" });
  });

  it("ends with a reason", async () => {
    const { job } = await newJob();
    await office("post", `/jobs/${job.id}/unsuccessful`, {}).expect(400);
    await office("post", `/jobs/${job.id}/unsuccessful`, {
      reason: "The kitchen was closed",
    }).expect(204);
    expect(jobOf(await office("get", `/jobs/${job.id}`)).job).toMatchObject({
      status: "unsuccessful",
      closedReason: "The kitchen was closed",
    });
  });

  it("is closed to other companies", async () => {
    const { job } = await newJob();
    for (const [method, url, body] of [
      ["get", `/jobs/${job.id}`],
      ["patch", `/jobs/${job.id}`, { poNumber: "1" }],
      ["put", `/jobs/${job.id}/lines`, { lines: [] }],
      ["post", `/jobs/${job.id}/make-work-order`],
      ["post", `/jobs/${job.id}/cancel`, {}],
      ["post", `/jobs/${job.id}/quote-link`],
      ["post", `/jobs/${job.id}/diary`, { text: "Hi" }],
      ["get", `/jobs/${job.id}/diary`],
      [
        "post",
        `/jobs/${job.id}/send-quote`,
        { email: "spy@example.com", mobile: null },
      ],
    ] as const) {
      const answer = await stranger(method, url, body);
      expect([url, answer.status]).toEqual([url, 404]);
    }
    const list = await stranger("get", "/jobs?period=all");
    expect(list.body).toMatchObject({ jobs: [], total: 0 });
  });
});

describe("the jobs list", () => {
  it("counts per tab, filters, searches and exports", async () => {
    const { job, ...rest } = await newJob([50, 50]);
    expect(rest.totalCents).toBe(22000);
    const read = async (query: string) =>
      (await office("get", `/jobs?${query}`)).body as {
        jobs: { number: number; totalCents: number }[];
        counts: Record<string, number>;
      };
    const drafts = await read("view=drafts");
    expect(drafts.jobs[0]).toMatchObject({
      number: job.number,
      totalCents: 22000,
    });
    expect(drafts.counts.drafts).toBeGreaterThan(0);
    expect((await read(`q=${job.number}`)).jobs).toHaveLength(1);
    expect((await read("county=Monroe")).jobs).toHaveLength(0);
    await office("get", "/jobs?view=everything").expect(400);

    const found = await office("get", `/search?q=job ${job.number}`);
    expect(found.body).toMatchObject({
      results: [{ kind: "job", id: job.id }],
    });

    const file = await office("get", "/jobs/export.csv?view=drafts");
    expect(file.headers["content-disposition"]).toContain("jobs.csv");
    expect(file.text).toContain(`\r\n${job.number},`);
  });

  it("drops closed work after the period, never open work", async () => {
    const open = await newJob();
    const closed = await newJob();
    await office("post", `/jobs/${closed.job.id}/cancel`, {});
    test.moveClock(40 * 24 * 60 * 60 * 1000);
    const later = await test.as(await test.createUser(companyId, ["admin"]));
    const numbers = async (query: string) => {
      const all: number[] = [];
      for (let page = 1; page < 5; page++) {
        const { jobs } = (await later("get", `/jobs?${query}&page=${page}`))
          .body as { jobs: { number: number }[] };
        all.push(...jobs.map((item) => item.number));
      }
      return all;
    };
    expect(await numbers("period=30")).toContain(open.job.number);
    expect(await numbers("period=30")).not.toContain(closed.job.number);
    expect(await numbers("period=90")).toContain(closed.job.number);
    test.moveClock(-40 * 24 * 60 * 60 * 1000);
  });

  it("keeps a view for the person who saved it", async () => {
    const saved = await office("post", "/saved-views", {
      page: "jobs",
      name: "Lee quotes",
      query: "view=quotes&county=Lee",
    });
    const { id } = saved.body as Json;
    const own = await office("get", "/saved-views?page=jobs");
    expect(own.body).toMatchObject({ views: [{ id, name: "Lee quotes" }] });
    expect((await owner("get", "/saved-views?page=jobs")).body).toEqual({
      views: [],
    });
    await owner("delete", `/saved-views/${id}`).expect(404);
    await office("delete", `/saved-views/${id}`).expect(204);
  });
});

describe("company details", () => {
  it("are changed by an admin, not by a technician", async () => {
    await technician("patch", "/company", { name: "X" }).expect(403);
    const bad = await owner("patch", "/company", { taxRateBasisPoints: 9000 });
    expect(bad.status).toBe(400);
    const saved = await owner("patch", "/company", {
      phone: "239-555-0100",
      taxRateBasisPoints: 650,
    });
    expect(saved.body).toMatchObject({ taxRateBasisPoints: 650 });
    // New jobs get the tax, and the total says so.
    expect((await newJob([100])).totalCents).toBe(23430);
    await owner("patch", "/company", { taxRateBasisPoints: 0 });
    const logo = await owner("put", "/company/logo")
      .set("content-type", "image/webp")
      .send(Buffer.from("RIFF0000WEBPVP8 "));
    expect(errorOf(logo).code).toBe("wrong_file_type");
  });
});

describe("files the office opens elsewhere", () => {
  it("keep formulas of a customer name from running in Excel", () => {
    expect(
      csvFile(
        ["Name", "Total"],
        [
          ["=1+1", -5],
          ['a "b", c', null],
        ],
      ),
    ).toBe('\uFEFFName,Total\r\n\'=1+1,-5\r\n"a ""b"", c",\r\n');
  });

  it("print names the PDF font does not know", () => {
    expect(printable("Nguyễn Đức, Café €5 – 寿司")).toBe(
      "Nguyen Duc, Café €5 – ??",
    );
  });

  it("keep every message with its job", async () => {
    const rows = await test.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.companyId, companyId),
          eq(messages.template, "quote_ready"),
        ),
      );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => !/\/quote\/\w/.test(row.body))).toBe(true);
  });
});
