import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { companies } from "../src/db/schema/index.ts";
import { signaturePicture, ticketPhoto } from "../src/db/sample/pictures.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import {
  dueOnOf,
  invoiceLabel,
  paymentStateOf,
  paymentWords,
  termsWords,
} from "../src/modules/invoices/rules.ts";
import { sendHeldInvoices } from "../src/modules/invoices/service.ts";
import { createRecordLink } from "../src/modules/links/service.ts";
import { SYSTEM_KEYS } from "../src/modules/reports/questions.ts";
import { createTestApp, errorOf, type TestUser } from "./helpers.ts";
import { addPlace, addPrices } from "./records.ts";

/*
 * Module 7: the draft invoice starts with the visit and goes out when it is
 * completed; "Take payment" holds it for the payment on site; the office
 * records payments; a zero balance releases the service report, once.
 */

const test = await createTestApp({ messagesOn: true });
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type Summary = Json & {
  label: string;
  status: string;
  state: string;
  stateText: string;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  issuedOn: string | null;
  dueOn: string | null;
  heldUntil: string | null;
};
type InvoiceAnswer = {
  invoice: Summary & {
    combined: boolean;
    locationId: string | null;
    customerId: string;
  };
  jobs: (Json & { number: number; report: string })[];
  lines: {
    jobId: string | null;
    description: string;
    quantity: number;
    unitPriceCents: number;
  }[];
  payments: (Json & {
    amountCents: number;
    method: string;
    channel: string;
    takenBy: string | null;
  })[];
  recipients: { emails: string[]; mobile: string | null };
};
type JobAnswer = {
  job: Json & { number: number; status: string };
  stage: string | null;
  invoice: Summary | null;
  report: { status: string } | null;
  totalCents: number;
  diary: { text: string }[];
};
type PublicAnswer = {
  label: string;
  state: string;
  balanceCents: number;
  paidCents: number;
  totalCents: number;
  paymentInstructions: string | null;
  jobs: (Json & { report: string })[];
  payments: { method: string; amountCents: number }[];
};

const TZ = "America/New_York";
const INSTRUCTIONS =
  "Pay by check to Invoice Grease, or call us to pay by card.";
let owner: Call;
let office: Call;
let luis: TestUser;
let luisPhone: Call;
let drashyaPhone: Call;
let otherOffice: Call;
let otherPhone: Call;
let cleaningId: string;
let truck: string;
let companyId: string;

const ink = signaturePicture(2);
const photo = ticketPhoto(2);
const today = () => localDate(test.context.now(), TZ);
let slot = 0;
const nextSlot = () => {
  const index = slot++;
  return {
    date: addDays(today(), Math.floor(index / 12)),
    time: `${String(6 + (index % 12)).padStart(2, "0")}:00`,
  };
};

type Place = { customerId: string; locationId: string; name: string };

/** A job for Luis, started on site: its draft invoice exists. */
async function startedJob(place?: Place) {
  const where =
    place ??
    (await addPlace(office, [100], {
      zip: "33971",
      contactEmail: "ken@diner.test",
    }));
  const made = await office("post", "/jobs", {
    locationId: where.locationId,
    templateId: cleaningId,
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const job = (made.body as { job: Json & { number: number } }).job;
  await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
  const booked = await office("post", "/bookings", {
    jobId: job.id,
    technicianId: luis.id,
    truckId: truck,
    ...nextSlot(),
  });
  expect(booked.status, JSON.stringify(booked.body)).toBe(201);
  await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
  return { ...where, job };
}

/** Luis fills in the report, both sign, and he completes the job. */
async function finish(jobId: string, takePayment?: boolean) {
  const report = (await luisPhone("get", `/tech/jobs/${jobId}/report`))
    .body as {
    questions: (Json & { key: string; type: string; choices: string[] })[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === SYSTEM_KEYS.trap1Gallons) value = 80;
    else if (question.key === SYSTEM_KEYS.otherTrapsGallons) value = null;
    else if (question.key === SYSTEM_KEYS.trapCondition) value = "Good.";
    else if (question.key === SYSTEM_KEYS.customerName) value = "Ken Wu";
    else if (question.key === SYSTEM_KEYS.serviceResult) value = "Completed";
    else if (question.type === "date") value = today();
    else if (question.type === "text") value = "Luis Ramos";
    else if (question.type === "long_text") value = "All good.";
    else if (question.type === "number") value = 4;
    else if (question.type === "multiple_choice") value = question.choices;
    else if (question.type === "single_choice") value = question.choices[0];
    else if (question.type === "photo") {
      await luisPhone(
        "post",
        `/tech/jobs/${jobId}/photos?questionId=${question.id}`,
      )
        .set("content-type", "image/png")
        .send(photo)
        .expect(201);
    }
    if (value === null) continue;
    await luisPhone(
      "put",
      `/tech/jobs/${jobId}/report/answers/${question.id}`,
      {
        value,
      },
    ).expect(200);
  }
  for (const stage of ["before", "after"]) {
    await luisPhone("put", `/tech/jobs/${jobId}/damage-notes/${stage}`, {
      damageSeen: false,
    }).expect(200);
  }
  for (const [role, name] of [
    ["hauler", "Luis Ramos"],
    ["customer", "Ken Wu"],
  ] as const) {
    await luisPhone(
      "put",
      `/tech/jobs/${jobId}/signatures/${role}?name=${encodeURIComponent(name)}`,
    )
      .set("content-type", "image/png")
      .send(ink)
      .expect(200);
  }
  const done = await luisPhone("post", `/tech/jobs/${jobId}/complete`, {
    openForBusiness: true,
    ...(takePayment !== undefined && { takePayment }),
  });
  expect(done.status, JSON.stringify(done.body)).toBe(200);
  return done.body as {
    invoice: { label: string; state: string; held: boolean; words: string };
  };
}

const jobOf = async (id: string) => {
  const answer = await office("get", `/jobs/${id}`);
  expect(answer.status).toBe(200);
  return answer.body as JobAnswer;
};
const invoiceOf = async (id: string, call = office) => {
  const answer = await call("get", `/invoices/${id}`);
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as InvoiceAnswer;
};
const invoiceIdOf = async (jobId: string) => {
  const { invoice } = await jobOf(jobId);
  if (!invoice) throw new Error("The job has no invoice.");
  return invoice.id;
};

/** Delivers what waits, and returns what went out since the last call. */
let seenEmails = 0;
let seenTexts = 0;
async function sentNow() {
  await test.deliverMessages();
  const emails = test.outbox.emails.slice(seenEmails);
  const texts = test.outbox.texts.slice(seenTexts);
  seenEmails = test.outbox.emails.length;
  seenTexts = test.outbox.texts.length;
  return { emails, texts };
}
const linkTokenOf = (text: string) => {
  const match = /\/pay\/([\w-]+)/.exec(text);
  if (!match?.[1]) throw new Error(`No invoice link in: ${text}`);
  return match[1];
};
const visitor = test.guest("user");
const isPdf = (body: unknown) =>
  Buffer.isBuffer(body) && body.subarray(0, 5).toString() === "%PDF-";
const binary = (call: ReturnType<typeof visitor>) =>
  call.buffer(true).parse((response, done) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("end", () => done(null, Buffer.concat(chunks)));
  });

beforeAll(async () => {
  const company = await test.createCompany("Invoice Grease");
  companyId = company.id;
  owner = await test.as(
    await test.createUser(company.id, ["admin"], { name: "Mitul" }),
  );
  office = await test.as(
    await test.createUser(company.id, ["admin"], { name: "Office Person" }),
  );
  luis = await test.createUser(company.id, ["technician"], {
    name: "Luis Ramos",
  });
  luisPhone = await test.as(luis);
  drashyaPhone = await test.as(
    await test.createUser(company.id, ["technician"], { name: "Drashya" }),
  );
  ({ cleaningId } = await addPrices(owner));
  const made = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [1000],
    defaultDriverId: luis.id,
  });
  truck = (made.body as Json).id;
  await owner("patch", "/company", {
    paymentInstructions: INSTRUCTIONS,
  }).expect(200);

  const other = await test.createCompany("Other Invoice Grease");
  otherOffice = await test.as(
    await test.createUser(other.id, ["admin"], { name: "Other Office" }),
  );
  otherPhone = await test.as(
    await test.createUser(other.id, ["technician"], { name: "Other Tech" }),
  );
});

describe("invoice rules", () => {
  it("numbers, terms and due dates", () => {
    expect(invoiceLabel(116)).toBe("INV-0116");
    expect(dueOnOf("2026-12-23", 7)).toBe("2026-12-30");
    expect(dueOnOf("2026-12-23", null)).toBe("2026-12-23");
    expect(termsWords(null)).toBe("Due on receipt");
    expect(termsWords(7)).toBe("7 days");
    expect(termsWords(1)).toBe("1 day");
  });

  it("works out where the money stands", () => {
    const sent = { status: "sent" as const, totalCents: 39_500 };
    const state = (paid: number, dueOn: string) =>
      paymentStateOf({ ...sent, dueOn }, paid, "2026-12-23");
    expect(state(0, "2026-12-30")).toBe("due");
    expect(state(0, "2026-12-21")).toBe("overdue");
    expect(state(10_000, "2026-12-30")).toBe("part_paid");
    expect(state(39_500, "2026-12-01")).toBe("paid");
    expect(
      paymentStateOf(
        { ...sent, status: "draft", dueOn: null },
        0,
        "2026-12-23",
      ),
    ).toBe("draft");
    const words = (value: ReturnType<typeof state>, dueOn: string, more = {}) =>
      paymentWords(
        value,
        { dueOn, balanceCents: 29_500, lastMethod: "cash", ...more },
        "2026-12-23",
      );
    expect(words("due", "2026-12-30")).toBe("Due in 7 days");
    expect(words("due", "2026-12-24")).toBe("Due in 1 day");
    expect(words("due", "2026-12-23")).toBe("Due today");
    expect(words("overdue", "2026-12-21")).toBe("2 days overdue");
    expect(words("part_paid", "2026-12-30")).toBe("Part paid, $295.00 due");
    expect(words("paid", "2026-12-30")).toBe("Paid in cash");
    expect(words("paid", "2026-12-30", { lastMethod: "check" })).toBe(
      "Paid by check",
    );
  });
});

describe("the invoice follows the visit", () => {
  let jobId: string;
  let invoiceId: string;
  let token: string;
  let total: number;

  it("makes a draft invoice when the visit starts", async () => {
    const { job } = await startedJob();
    jobId = job.id;
    const record = await jobOf(jobId);
    expect(record.invoice).toMatchObject({ status: "draft", state: "draft" });
    expect(record.invoice?.label).toMatch(/^INV-\d{4}$/);
    expect(record.invoice?.totalCents).toBe(record.totalCents);
    expect(record.diary.map((entry) => entry.text)).toContainEqual(
      expect.stringMatching(/^Draft invoice INV-\d{4} made: \$/),
    );
    invoiceId = record.invoice?.id ?? "";
    const drafts = (await office("get", "/invoices?view=draft")).body as {
      invoices: Summary[];
    };
    expect(drafts.invoices.map((item) => item.id)).toContain(invoiceId);
  });

  it("follows the job's prices while it is a draft", async () => {
    const before = await invoiceOf(invoiceId);
    const lines = before.lines.map(
      ({ description, quantity, unitPriceCents }) => ({
        description,
        quantity,
        unitPriceCents,
      }),
    );
    await office("put", `/jobs/${jobId}/lines`, {
      lines: [
        ...lines,
        { description: "Extra hose run", quantity: 1, unitPriceCents: 2_500 },
      ],
    }).expect(200);
    const after = await invoiceOf(invoiceId);
    expect(after.lines.at(-1)).toMatchObject({
      jobId,
      description: "Extra hose run",
      unitPriceCents: 2_500,
    });
    expect(after.invoice.totalCents).toBe(before.invoice.totalCents + 2_500);
    total = after.invoice.totalCents;
  });

  it("sends the invoice when the visit is completed", async () => {
    await sentNow();
    const done = await finish(jobId);
    expect(done.invoice).toMatchObject({ state: "due", held: false });
    expect(done.invoice.words).not.toContain("$");
    const { invoice, recipients } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({
      status: "sent",
      state: "due",
      stateText: "Due in 7 days",
      issuedOn: today(),
      dueOn: addDays(today(), 7),
      balanceCents: total,
    });
    expect(recipients).toMatchObject({
      emails: ["lin@oceanwok.test"],
      mobile: "+12395550164",
    });
    const { emails, texts } = await sentNow();
    const email = emails.find((item) => item.subject.startsWith("Invoice"));
    expect(email?.to).toBe("lin@oceanwok.test");
    expect(email?.subject).toBe(`Invoice ${invoice.label} from Invoice Grease`);
    expect(email?.attachments?.map((item) => item.filename)).toEqual([
      `Invoice ${invoice.label}.pdf`,
    ]);
    expect(email?.text).toContain(
      "released to you as soon as the invoice is paid",
    );
    const text = texts.find((item) => item.to === "+12395550164");
    expect(text?.text).toContain(`invoice ${invoice.label}`);
    token = linkTokenOf(text?.text ?? "");
    const record = await jobOf(jobId);
    expect(record.stage).toBe("invoiced");
    expect(record.report?.status).toBe("held");
  });

  it("shows the invoice on the customer's link, the report held", async () => {
    const answer = await visitor("get", `/public/invoices/${token}`);
    expect(answer.status).toBe(200);
    const view = answer.body as PublicAnswer;
    expect(view).toMatchObject({
      state: "due",
      balanceCents: total,
      paymentInstructions: INSTRUCTIONS,
    });
    expect(view.jobs[0]?.report).toBe("held");
    const report = await visitor(
      "get",
      `/public/invoices/${token}/report?jobId=${jobId}`,
    );
    expect(report.status).toBe(404);
    const pdf = await binary(visitor("get", `/public/invoices/${token}/pdf`));
    expect(pdf.status).toBe(200);
    expect(isPdf(pdf.body)).toBe(true);
    expect(
      (await visitor("get", `/public/invoices/${"x".repeat(40)}`)).status,
    ).toBe(404);
  });

  it("never shows a sample placeholder to the customer", async () => {
    const [before] = await test.db
      .select({ phone: companies.phone, email: companies.email })
      .from(companies)
      .where(eq(companies.id, companyId));
    await test.db
      .update(companies)
      .set({ phone: "[PHONE]", email: "[EMAIL]" })
      .where(eq(companies.id, companyId));
    try {
      const view = (await visitor("get", `/public/invoices/${token}`)).body as {
        company: { phone: string | null; email: string | null };
      };
      expect(view.company).toMatchObject({ phone: null, email: null });
    } finally {
      await test.db
        .update(companies)
        .set({ phone: before?.phone ?? null, email: before?.email ?? null })
        .where(eq(companies.id, companyId));
    }
  });

  it("has no online payment unless demo payments are on", async () => {
    const view = (await visitor("get", `/public/invoices/${token}`)).body as {
      demoPayments: boolean;
    };
    expect(view.demoPayments).toBe(false);
    const answer = await visitor("post", `/public/invoices/${token}/pay`);
    expect(answer.status).toBe(404);
    expect((await invoiceOf(invoiceId)).invoice.paidCents).toBe(0);
  });

  it("checks a payment before it is recorded", async () => {
    const pay = (body: object) =>
      office("post", `/invoices/${invoiceId}/payments`, {
        method: "check",
        paidOn: today(),
        reference: "1001",
        note: null,
        ...body,
      });
    const tooMuch = await pay({ amountCents: total + 1 });
    expect(tooMuch.status).toBe(400);
    expect(errorOf(tooMuch).fields?.amountCents).toContain("The balance is");
    const later = await pay({ amountCents: 100, paidOn: addDays(today(), 1) });
    expect(errorOf(later).fields?.paidOn).toBe(
      "The payment cannot be in the future.",
    );
    expect((await pay({ amountCents: 0 })).status).toBe(400);
    expect((await pay({ amountCents: 100, method: "bitcoin" })).status).toBe(
      400,
    );
    expect((await pay({ amountCents: 100, extra: true })).status).toBe(400);
  });

  it("records a part payment and keeps the report held", async () => {
    const answer = await office("post", `/invoices/${invoiceId}/payments`, {
      amountCents: 5_000,
      method: "check",
      paidOn: today(),
      reference: "1001",
      note: null,
    });
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    const { invoice } = answer.body as InvoiceAnswer;
    expect(invoice).toMatchObject({
      state: "part_paid",
      paidCents: 5_000,
      balanceCents: total - 5_000,
    });
    expect(invoice.stateText).toMatch(/^Part paid, \$[\d,.]+ due$/);
    expect((await jobOf(jobId)).report?.status).toBe("held");
  });

  it("releases the report once when the balance reaches zero", async () => {
    await sentNow();
    const answer = await office("post", `/invoices/${invoiceId}/payments`, {
      amountCents: total - 5_000,
      method: "bank_transfer",
      paidOn: today(),
      reference: null,
      note: "Wire from Coastal",
    });
    expect(answer.status).toBe(201);
    const { invoice, payments } = answer.body as InvoiceAnswer;
    expect(invoice).toMatchObject({
      state: "paid",
      stateText: "Paid by bank transfer",
      balanceCents: 0,
    });
    expect(payments.map((item) => item.channel)).toEqual(["office", "office"]);
    const record = await jobOf(jobId);
    expect(record.stage).toBe("report_sent");
    expect(record.report?.status).toBe("sent");
    expect(record.diary.map((entry) => entry.text)).toContain(
      "Invoice paid in full: service report released to the customer.",
    );
    const { emails } = await sentNow();
    const receipt = emails.find((item) =>
      item.subject.startsWith("Payment received"),
    );
    expect(receipt?.attachments?.map((item) => item.filename)).toEqual([
      `Service report, job ${record.job.number}.pdf`,
    ]);

    const view = (await visitor("get", `/public/invoices/${token}`))
      .body as PublicAnswer;
    expect(view).toMatchObject({ state: "paid", paymentInstructions: null });
    expect(view.jobs[0]?.report).toBe("ready");
    const report = await binary(
      visitor("get", `/public/invoices/${token}/report?jobId=${jobId}`),
    );
    expect(report.status).toBe(200);
    expect(isPdf(report.body)).toBe(true);
  });

  it("refuses what makes no sense on a paid invoice", async () => {
    const again = await office("post", `/invoices/${invoiceId}/payments`, {
      amountCents: 100,
      method: "cash",
      paidOn: today(),
      reference: null,
      note: null,
    });
    expect(again.status).toBe(409);
    expect(errorOf(again).code).toBe("already_paid");
    const voided = await office("post", `/invoices/${invoiceId}/void`, {
      reason: "Wrong price",
    });
    expect(errorOf(voided).code).toBe("has_payments");
    const reminded = await office("post", `/invoices/${invoiceId}/remind`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    expect(errorOf(reminded).code).toBe("already_paid");
    const changed = await office("patch", `/invoices/${invoiceId}`, {
      note: "Thanks",
    });
    expect(errorOf(changed).code).toBe("invoice_sent");
    const resent = await office("post", `/invoices/${invoiceId}/send`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    expect(errorOf(resent).code).toBe("already_paid");
  });

  it("sends the report again when the office asks", async () => {
    await sentNow();
    const answer = await office(
      "post",
      `/invoices/${invoiceId}/release-report`,
    );
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ released: 0 });
    const { emails } = await sentNow();
    expect(emails.map((item) => item.subject)).toContain(
      `Your service report, invoice ${(await invoiceOf(invoiceId)).invoice.label}`,
    );
  });
});

describe("Take payment on site", () => {
  it("holds the invoice while Luis takes a cash payment in full", async () => {
    const { job } = await startedJob();
    await sentNow();
    const done = await finish(job.id, true);
    expect(done.invoice).toMatchObject({ state: "draft", held: true });
    expect(done.invoice.words).toBe(
      `Invoice ${done.invoice.label} waits for the payment.`,
    );
    expect((await sentNow()).emails).toEqual([]);

    const screen = await luisPhone("get", `/tech/jobs/${job.id}/payment`);
    expect(screen.status).toBe(200);
    const view = screen.body as {
      invoice: { balanceCents: number; heldUntil: string | null };
      blocked: string | null;
      methods: string[];
      sendsTo: string[];
    };
    expect(view.blocked).toBeNull();
    expect(view.methods).toEqual(["cash", "check", "card"]);
    expect(view.invoice.heldUntil).not.toBeNull();
    expect(view.sendsTo).toContain("lin@oceanwok.test");

    expect(
      (await drashyaPhone("get", `/tech/jobs/${job.id}/payment`)).status,
    ).toBe(404);
    expect(
      (await otherPhone("get", `/tech/jobs/${job.id}/payment`)).status,
    ).toBe(404);
    const noNumber = await luisPhone("post", `/tech/jobs/${job.id}/payment`, {
      method: "check",
      amountCents: view.invoice.balanceCents,
      reference: null,
    });
    expect(errorOf(noNumber).fields?.reference).toBe("Type the check number.");

    const paid = await luisPhone("post", `/tech/jobs/${job.id}/payment`, {
      method: "cash",
      amountCents: view.invoice.balanceCents,
      reference: null,
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    expect(paid.body).toMatchObject({ balanceCents: 0, invoiceSent: [] });
    const invoiceId = await invoiceIdOf(job.id);
    const { invoice, payments } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({
      status: "sent",
      state: "paid",
      stateText: "Paid in cash",
      heldUntil: null,
    });
    expect(payments[0]).toMatchObject({
      channel: "on_site",
      method: "cash",
      takenBy: "Luis Ramos",
    });
    expect((await jobOf(job.id)).report?.status).toBe("sent");
    const { emails } = await sentNow();
    expect(emails.map((item) => item.subject)).toEqual([
      `Payment received, invoice ${invoice.label}`,
    ]);

    const twice = await luisPhone("post", `/tech/jobs/${job.id}/payment`, {
      method: "cash",
      amountCents: 100,
      reference: null,
    });
    expect(errorOf(twice).code).toBe("cannot_take");
  });

  it("sends the invoice for the rest after a part payment", async () => {
    const { job } = await startedJob();
    await finish(job.id, true);
    await sentNow();
    const answer = await luisPhone("post", `/tech/jobs/${job.id}/payment`, {
      method: "card",
      amountCents: 1_000,
      reference: "Approval 4411",
    });
    expect(answer.status).toBe(200);
    const result = answer.body as {
      balanceCents: number;
      invoiceSent: { channel: string }[];
    };
    expect(result.balanceCents).toBeGreaterThan(0);
    expect(result.invoiceSent.map((item) => item.channel)).toEqual([
      "email",
      "text",
    ]);
    const { invoice } = await invoiceOf(await invoiceIdOf(job.id));
    expect(invoice).toMatchObject({ state: "part_paid", paidCents: 1_000 });
    expect((await jobOf(job.id)).report?.status).toBe("held");
  });

  it("sends the invoice when Luis skips the payment", async () => {
    const { job } = await startedJob();
    await finish(job.id, true);
    const skipped = await luisPhone(
      "post",
      `/tech/jobs/${job.id}/payment/skip`,
    );
    expect(skipped.status).toBe(200);
    expect(
      (skipped.body as { invoiceSent: unknown[] }).invoiceSent.length,
    ).toBe(2);
    const { invoice } = await invoiceOf(await invoiceIdOf(job.id));
    expect(invoice).toMatchObject({ status: "sent", heldUntil: null });
    const again = await luisPhone("post", `/tech/jobs/${job.id}/payment/skip`);
    expect(again.body).toEqual({ invoiceSent: [] });
  });

  it("sends a held invoice by itself after 30 minutes", async () => {
    const { job } = await startedJob();
    await finish(job.id, true);
    const invoiceId = await invoiceIdOf(job.id);
    expect(await sendHeldInvoices(test.context)).toBe(0);
    test.moveClock(31 * 60_000);
    expect(await sendHeldInvoices(test.context)).toBeGreaterThanOrEqual(1);
    const { invoice } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ status: "sent", heldUntil: null });
    expect(
      (await jobOf(job.id)).diary.map((entry) => entry.text),
    ).toContainEqual(expect.stringMatching(/^Invoice INV-\d{4} sent by email/));
  });

  it("takes payments on site only on the day of the visit", async () => {
    const { job } = await startedJob();
    await finish(job.id, true);
    test.moveClock(24 * 60 * 60_000);
    try {
      const late = await luisPhone("get", `/tech/jobs/${job.id}/payment`);
      expect(errorOf(late).code).toBe("not_today");
    } finally {
      test.moveClock(-24 * 60 * 60_000);
    }
  });

  it("refuses a job that is not finished", async () => {
    const { job } = await startedJob();
    expect(
      (await luisPhone("get", `/tech/jobs/${job.id}/payment`)).status,
    ).toBe(404);
    await finish(job.id);
  });
});

describe("the office's invoices", () => {
  let unpaidJob: string;
  let unpaidInvoice: string;

  it("lists invoices with their totals", async () => {
    const { job } = await startedJob();
    await finish(job.id);
    unpaidJob = job.id;
    unpaidInvoice = await invoiceIdOf(job.id);
    const answer = await office("get", "/invoices?view=all");
    expect(answer.status).toBe(200);
    const list = answer.body as {
      totals: { awaitingCents: number; reportsReleased: number };
      counts: Record<string, number>;
      invoices: (Summary & { jobs: { report: string }[] })[];
    };
    const open = list.invoices.filter((item) =>
      ["due", "part_paid", "overdue"].includes(item.state),
    );
    expect(list.totals.awaitingCents).toBe(
      open.reduce((sum, item) => sum + item.balanceCents, 0),
    );
    expect(list.totals.reportsReleased).toBeGreaterThanOrEqual(2);
    expect(list.counts.paid).toBeGreaterThanOrEqual(2);
    const unpaid = (await office("get", "/invoices")).body as {
      invoices: Summary[];
    };
    expect(unpaid.invoices.every((item) => item.state !== "paid")).toBe(true);
    const search = (await office("get", `/invoices?view=all&q=INV-`)).body as {
      invoices: Summary[];
    };
    expect(search.invoices.length).toBe(list.invoices.length);
    expect((await office("get", "/invoices?view=lost")).status).toBe(400);
  });

  it("sends a reminder for an unpaid invoice", async () => {
    await sentNow();
    const noAddress = await office(
      "post",
      `/invoices/${unpaidInvoice}/remind`,
      {
        email: null,
        mobile: null,
      },
    );
    expect(errorOf(noAddress).fields?.email).toBe(
      "Add an email or a mobile number.",
    );
    const answer = await office("post", `/invoices/${unpaidInvoice}/remind`, {
      email: "boss@diner.test",
      mobile: null,
    });
    expect(answer.status).toBe(200);
    const { emails } = await sentNow();
    expect(emails.map((item) => [item.to, item.subject])).toEqual([
      [
        "boss@diner.test",
        `Reminder: invoice ${(await invoiceOf(unpaidInvoice)).invoice.label} from Invoice Grease`,
      ],
    ]);
  });

  it("voids an unpaid invoice and invoices the job again", async () => {
    expect(
      (await office("post", `/invoices/${unpaidInvoice}/void`, { reason: " " }))
        .status,
    ).toBe(400);
    const voided = await office("post", `/invoices/${unpaidInvoice}/void`, {
      reason: "Wrong trap size",
    });
    expect(voided.status).toBe(200);
    expect((voided.body as InvoiceAnswer).invoice.state).toBe("void");
    expect((await jobOf(unpaidJob)).invoice).toBeNull();
    const ready = (await office("get", "/invoices/ready")).body as {
      jobs: Json[];
    };
    expect(ready.jobs.map((item) => item.id)).toContain(unpaidJob);
    const sendVoid = await office("post", `/invoices/${unpaidInvoice}/send`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    expect(errorOf(sendVoid).code).toBe("invoice_void");

    const { customerId } = (await invoiceOf(unpaidInvoice)).invoice;
    const made = await office("post", "/invoices", {
      customerId,
      jobIds: [unpaidJob],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const newId = (made.body as { invoice: { id: string } }).invoice.id;
    const draft = await invoiceOf(newId);
    expect(draft.invoice.status).toBe("draft");
    expect(draft.jobs.map((item) => item.id)).toEqual([unpaidJob]);

    const changed = await office("patch", `/invoices/${newId}`, {
      lines: [
        {
          jobId: unpaidJob,
          description: "Grease trap cleaning, 100 gallons",
          quantity: 1,
          unitPriceCents: 15_000,
        },
        {
          jobId: null,
          description: "Goodwill discount",
          quantity: 1,
          unitPriceCents: -2_000,
        },
      ],
      note: "Price agreed on the phone.",
    });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect((changed.body as InvoiceAnswer).invoice.totalCents).toBe(13_000);
    const wrongJob = await office("patch", `/invoices/${newId}`, {
      lines: [
        {
          jobId: "00000000-0000-4000-8000-000000000000",
          description: "Somebody else's",
          quantity: 1,
          unitPriceCents: 100,
        },
      ],
    });
    expect(errorOf(wrongJob).fields?.["lines.0.jobId"]).toBe(
      "This job is not on the invoice.",
    );
    const below = await office("patch", `/invoices/${newId}`, {
      lines: [
        { jobId: null, description: "Refund", quantity: 1, unitPriceCents: -1 },
      ],
    });
    expect(errorOf(below).fields?.lines).toBe(
      "The total cannot be below zero.",
    );
    expect((await office("patch", `/invoices/${newId}`, {})).status).toBe(400);

    const noAddress = await office("post", `/invoices/${newId}/send`, {
      email: null,
      mobile: null,
    });
    expect(noAddress.status).toBe(400);
    await sentNow();
    const sent = await office("post", `/invoices/${newId}/send`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect((sent.body as { url: string }).url).toMatch(
      /^http:\/\/users\.test\/pay\//,
    );
    expect((await invoiceOf(newId)).invoice.status).toBe("sent");
    const { emails } = await sentNow();
    expect(emails).toHaveLength(1);
    expect((await jobOf(unpaidJob)).stage).toBe("invoiced");
  });

  it("refuses jobs it cannot put on a new invoice", async () => {
    const first = await startedJob();
    const second = await startedJob();
    const onOne = await office("post", "/invoices", {
      customerId: first.customerId,
      jobIds: [first.job.id],
    });
    expect(errorOf(onOne).code).toBe("job_invoiced");
    const otherCustomer = await office("post", "/invoices", {
      customerId: first.customerId,
      jobIds: [second.job.id],
    });
    expect(errorOf(otherCustomer).fields?.jobIds).toContain(
      "belongs to another customer",
    );
    const made = await office("post", "/jobs", {
      locationId: first.locationId,
      templateId: cleaningId,
    });
    const fresh = (made.body as { job: Json }).job;
    const notDone = await office("post", "/invoices", {
      customerId: first.customerId,
      jobIds: [fresh.id],
    });
    expect(errorOf(notDone).fields?.jobIds).toContain("is not done yet");
    const empty = await office("post", "/invoices", {
      customerId: first.customerId,
      jobIds: [],
    });
    expect(errorOf(empty).fields?.jobIds).toBe("Choose at least one job.");
    await finish(first.job.id);
    await finish(second.job.id);
  });

  it("refuses to release a report before the invoice is paid", async () => {
    const { job } = await startedJob();
    await finish(job.id);
    const answer = await office(
      "post",
      `/invoices/${await invoiceIdOf(job.id)}/release-report`,
    );
    expect(errorOf(answer).code).toBe("not_paid");
  });

  it("downloads the PDF of any invoice", async () => {
    const answer = await binary(
      office("get", `/invoices/${unpaidInvoice}/pdf`),
    );
    expect(answer.status).toBe(200);
    expect(answer.headers["content-type"]).toContain("application/pdf");
    expect(isPdf(answer.body)).toBe(true);
  });
});

describe("one combined invoice for a customer", () => {
  it("puts the visits of a customer on one draft the office sends", async () => {
    const first = await addPlace(office, [100]);
    const secondId = (
      (
        await office("post", `/customers/${first.customerId}/locations`, {
          name: "Second kitchen",
          address: "12 Main St",
          city: "Fort Myers",
          county: "Lee",
          contactName: "Ana",
          contactPhone: "239-555-0101",
          traps: [
            {
              kind: "inside_trap",
              capacityGallons: 50,
              capacityEstimated: false,
            },
          ],
        })
      ).body as Json
    ).id;
    await office("patch", `/customers/${first.customerId}`, {
      invoiceMode: "combined",
    }).expect(200);
    const one = await startedJob(first);
    const two = await startedJob({ ...first, locationId: secondId });
    const firstInvoice = await invoiceIdOf(one.job.id);
    expect(await invoiceIdOf(two.job.id)).toBe(firstInvoice);
    const combined = await invoiceOf(firstInvoice);
    expect(combined.invoice).toMatchObject({
      combined: true,
      locationId: null,
    });
    expect(new Set(combined.lines.map((line) => line.jobId))).toEqual(
      new Set([one.job.id, two.job.id]),
    );
    await sentNow();
    await finish(one.job.id);
    expect((await invoiceOf(firstInvoice)).invoice.status).toBe("draft");
    expect(
      (await jobOf(one.job.id)).diary.map((entry) => entry.text),
    ).toContainEqual(
      expect.stringMatching(/^On the combined invoice INV-\d{4}/),
    );
    await finish(two.job.id, true);
    expect((await invoiceOf(firstInvoice)).invoice.heldUntil).toBeNull();
    expect((await sentNow()).emails).toEqual([]);
    const screen = (await luisPhone("get", `/tech/jobs/${two.job.id}/payment`))
      .body as { blocked: string | null };
    expect(screen.blocked).toBe(
      "This visit is on a combined invoice. The office bills it.",
    );
    const sent = await office("post", `/invoices/${firstInvoice}/send`, {
      email: "lin@oceanwok.test",
      mobile: null,
    });
    expect(sent.status).toBe(200);
    const { emails } = await sentNow();
    expect(emails[0]?.text).toContain("2 visits at");
  });
});

describe("the company's rules", () => {
  it("leaves the invoice to the office when it is not sent by itself", async () => {
    await owner("patch", "/company", { sendInvoiceOnCompletion: false }).expect(
      200,
    );
    try {
      const { job } = await startedJob();
      await sentNow();
      await finish(job.id);
      const record = await jobOf(job.id);
      expect(record.invoice?.status).toBe("draft");
      expect(record.diary.map((entry) => entry.text)).toContainEqual(
        expect.stringMatching(/is ready for the office to check and send\.$/),
      );
      expect((await sentNow()).emails).toEqual([]);
    } finally {
      await owner("patch", "/company", {
        sendInvoiceOnCompletion: true,
      }).expect(200);
    }
  });

  it("sends the report at once when reports do not wait for payment", async () => {
    await owner("patch", "/company", { holdReportUntilPaid: false }).expect(
      200,
    );
    try {
      const { job } = await startedJob();
      await sentNow();
      await finish(job.id);
      const record = await jobOf(job.id);
      expect(record.report?.status).toBe("sent");
      expect(record.invoice?.state).toBe("due");
      const { emails, texts } = await sentNow();
      const subjects = emails.map((item) => item.subject);
      expect(subjects).toContainEqual(
        expect.stringMatching(/^Service report, /),
      );
      const invoiceMail = emails.find((item) =>
        item.subject.startsWith("Invoice"),
      );
      expect(invoiceMail?.text).not.toContain("released to you");
      const token = linkTokenOf(
        texts.find((item) => item.to === "+12395550164")?.text ?? "",
      );
      const report = await binary(
        visitor("get", `/public/invoices/${token}/report?jobId=${job.id}`),
      );
      expect(report.status).toBe(200);
    } finally {
      await owner("patch", "/company", { holdReportUntilPaid: true }).expect(
        200,
      );
    }
  });
});

describe("who may see an invoice", () => {
  it("keeps invoices inside the company", async () => {
    const { job } = await startedJob();
    const invoiceId = await invoiceIdOf(job.id);
    expect((await otherOffice("get", `/invoices/${invoiceId}`)).status).toBe(
      404,
    );
    expect(
      (
        await otherOffice("post", `/invoices/${invoiceId}/payments`, {
          amountCents: 100,
          method: "cash",
          paidOn: today(),
          reference: null,
          note: null,
        })
      ).status,
    ).toBe(404);
    expect(
      (await otherOffice("get", `/invoices/${invoiceId}/pdf`)).status,
    ).toBe(404);
    const list = (await otherOffice("get", "/invoices?view=all")).body as {
      invoices: Summary[];
    };
    expect(list.invoices).toEqual([]);
    const theirs = await otherOffice("post", "/invoices", {
      customerId: "00000000-0000-4000-8000-000000000000",
      jobIds: [job.id],
    });
    expect(theirs.status).toBe(404);
    expect((await office("get", "/invoices/not-an-id")).status).toBe(404);
    await finish(job.id);
  });

  it("does not show a draft on a link", async () => {
    const { job } = await startedJob();
    const invoiceId = await invoiceIdOf(job.id);
    const url = await createRecordLink(test.context, test.db, {
      companyId,
      purpose: "invoice",
      recordId: invoiceId,
    });
    const token = url.split("/").at(-1) ?? "";
    const answer = await visitor("get", `/public/invoices/${token}`);
    expect(answer.status).toBe(404);
    expect(errorOf(answer).code).toBe("link_expired");
    await finish(job.id);
  });
});

describe("the demo payment on the link", () => {
  it("marks the invoice paid once and releases the report", async () => {
    const { job } = await startedJob();
    await finish(job.id);
    const invoiceId = await invoiceIdOf(job.id);
    const url = await createRecordLink(test.context, test.db, {
      companyId,
      purpose: "invoice",
      recordId: invoiceId,
    });
    const path = `/public/invoices/${url.split("/").at(-1) ?? ""}`;
    test.context.config.demoPayments = true;
    try {
      expect((await visitor("get", path)).body).toMatchObject({
        state: "due",
        demoPayments: true,
      });
      // Two taps at the same time are one payment.
      const taps = await Promise.all([
        visitor("post", `${path}/pay`),
        visitor("post", `${path}/pay`),
      ]);
      expect(taps.map((answer) => answer.status)).toEqual([204, 204]);
    } finally {
      test.context.config.demoPayments = false;
    }
    const { invoice, payments } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ state: "paid", balanceCents: 0 });
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      method: "card",
      amountCents: invoice.totalCents,
    });
    expect((await jobOf(job.id)).report?.status).toBe("sent");
  });
});
