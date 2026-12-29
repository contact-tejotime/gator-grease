import { afterEach, expect } from "vitest";
import { onlinePayments } from "../src/db/schema/index.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import { createStripe, type StripeNews } from "../src/modules/online/stripe.ts";
import { createFakeStripe } from "./fake-stripe.ts";
import { createTestApp, WEBHOOK_SECRET } from "./helpers.ts";
import { addPlace, addPrices, finishVisit } from "./records.ts";

/*
 * What the tests of online payments share: a company with a technician, a
 * stand-in for Stripe, and a customer who opens the link in the email.
 */

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
const TZ = "America/New_York";

export type Place = { customerId: string; locationId: string; name: string };
type Visit = Place & { jobId: string; invoiceId: string; total: number };

export type InvoiceAnswer = {
  invoice: {
    label: string;
    status: string;
    state: string;
    stateText: string;
    totalCents: number;
    paidCents: number;
    refundedCents: number;
    balanceCents: number;
    onItsWay: boolean;
    heldUntil: string | null;
    issuedOn: string | null;
  };
  payments: {
    amountCents: number;
    method: string;
    channel: string;
    reference: string | null;
    takenBy: string | null;
  }[];
  online: {
    on: boolean;
    payments: {
      id: string;
      kind: string;
      status: string;
      live: boolean;
      amountCents: number;
      label: string | null;
      reason: string | null;
      problem: string | null;
      dispute: string | null;
      refundedCents: number;
      refundableCents: number;
      refunds: {
        status: string;
        amountCents: number;
        reason: string | null;
        madeBy: string | null;
      }[];
    }[];
    savedCard: { label: string; coversVisits: boolean } | null;
  };
};

export type PublicView = {
  state: string;
  stateText: string;
  totalCents: number;
  paidCents: number;
  refundedCents: number;
  balanceCents: number;
  issuedOn: string | null;
  dueOn: string | null;
  demoPayments: boolean;
  online: { live: boolean; saveCardWords: string; cardSaved: boolean } | null;
  onItsWay: boolean;
  unsure: boolean;
  jobs: { report: string }[];
};

export const tokenIn = (text: string | undefined) => {
  const match = /\/pay\/([\w-]+)/.exec(text ?? "");
  if (!match?.[1]) throw new Error(`No invoice link in: ${text}`);
  return match[1];
};

/**
 * The timed jobs look at every company, also at those of the test files that
 * run at the same time. So each file has its own time: a job that runs on the
 * clock of one file finds nothing of a file that is further ahead.
 */
export async function createOnlineTest(name: string, daysAhead: number) {
  const fake = createFakeStripe({ now: () => test.context.now() });
  const test = await createTestApp({ messagesOn: true, stripe: fake.gateway });
  test.moveClock(daysAhead * DAY);
  // The signature check is Stripe's own: it needs no connection.
  const real = createStripe(
    { secretKey: "sk_test_x", webhookSecret: WEBHOOK_SECRET, live: false },
    test.context.logger,
  );
  fake.gateway.readNews = (body, signature) => real.readNews(body, signature);
  afterEach(() => {
    Object.assign(fake.state, {
      down: false,
      keyRefused: false,
      declines: null,
      refusesRefunds: null,
      losesAnswer: false,
      slowRefunds: false,
    });
  });

  const today = () => localDate(test.context.now(), TZ);
  let calls = 0;
  /** The customer. Tries are counted by address, so each call has its own. */
  const visitor: ReturnType<typeof test.guest> = (method, url, body) => {
    calls += 1;
    return test
      .guest("user")(method, url, body)
      .set("x-forwarded-for", `10.0.${Math.floor(calls / 250)}.${calls % 250}`);
  };

  const company = await test.createCompany(name);
  const office = await test.as(
    await test.createUser(company.id, ["admin"], {
      name: "Office Person",
      email: `office@${name.toLowerCase().replaceAll(" ", "-")}.test`,
    }),
  );
  const luis = await test.createUser(company.id, ["technician"], {
    name: "Luis Ramos",
  });
  const luisPhone = await test.as(luis);
  const drashyaPhone = await test.as(
    await test.createUser(company.id, ["technician"], { name: "Drashya" }),
  );
  const otherOffice = await test.as(
    await test.createUser(
      (await test.createCompany(`Other ${name}`)).id,
      ["admin"],
      { name: "Other Office" },
    ),
  );
  const { cleaningId } = await addPrices(office);
  const made = await office("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [3000],
    defaultDriverId: luis.id,
  });
  const truck = (made.body as { id: string }).id;

  let slot = 0;
  /** A visit Luis has finished today. Its invoice is sent, or held on site. */
  async function visit(
    place?: Place,
    options: { takePayment?: boolean } = {},
  ): Promise<Visit> {
    const where =
      place ??
      (await addPlace(office, [100], {
        zip: "33971",
        contactEmail: "ken@diner.test",
      }));
    const added = await office("post", "/jobs", {
      locationId: where.locationId,
      templateId: cleaningId,
    });
    const jobId = (added.body as { job: { id: string } }).job.id;
    await office("post", `/jobs/${jobId}/make-work-order`).expect(204);
    const index = slot++;
    const booked = await office("post", "/bookings", {
      jobId,
      technicianId: luis.id,
      truckId: truck,
      date: addDays(today(), Math.floor(index / 12)),
      time: `${String(6 + (index % 12)).padStart(2, "0")}:00`,
    });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    await luisPhone("post", `/tech/jobs/${jobId}/start`).expect(204);
    await finishVisit(luisPhone, jobId, {
      gallons: 20,
      today: today(),
      takePayment: options.takePayment,
    });
    const { invoice } = (await office("get", `/jobs/${jobId}`)).body as {
      invoice: { id: string; totalCents: number };
    };
    return {
      ...where,
      jobId,
      invoiceId: invoice.id,
      total: invoice.totalCents,
    };
  }

  const invoiceOf = async (id: string) => {
    const answer = await office("get", `/invoices/${id}`);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return answer.body as InvoiceAnswer;
  };
  const onlyPayment = async (invoiceId: string) => {
    const { payments } = (await invoiceOf(invoiceId)).online;
    expect(payments).toHaveLength(1);
    const [payment] = payments;
    if (!payment) throw new Error("no online payment");
    return payment;
  };
  const diaryOf = async (jobId: string) =>
    (
      (await office("get", `/jobs/${jobId}`)).body as {
        diary: { text: string }[];
      }
    ).diary.map((entry) => entry.text);

  let seen = 0;
  /** Delivers what waits, and returns the emails about money since last time. */
  async function sentNow() {
    await test.deliverMessages();
    const emails = test.outbox.emails.slice(seen);
    seen = test.outbox.emails.length;
    return emails.filter((mail) => !mail.subject.startsWith("Your visit"));
  }
  /** A visit whose invoice is out, with the secret of the customer's link. */
  async function sentVisit(place?: Place) {
    await sentNow();
    const done = await visit(place);
    const mail = (await sentNow()).find((item) =>
      item.subject.startsWith("Invoice"),
    );
    return { ...done, token: tokenIn(mail?.text), mail };
  }
  /** What the customer sees on the link. check: back from Stripe's page. */
  const linkPage = async (token: string, check = false) => {
    const answer = await visitor(
      "get",
      `/public/invoices/${token}${check ? "?check=true" : ""}`,
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return answer.body as PublicView;
  };
  const checkout = (token: string, saveCard?: boolean) =>
    visitor(
      "post",
      `/public/invoices/${token}/checkout`,
      saveCard === undefined ? {} : { saveCard },
    );
  /** The customer presses "Pay now". The clock runs on a second. */
  async function openPage(token: string, saveCard?: boolean) {
    test.moveClock(1000);
    const answer = await checkout(token, saveCard);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return (answer.body as { url: string }).url;
  }
  /** A visit that was paid online by card. */
  async function paidVisit() {
    const done = await sentVisit();
    const intentId = fake.payByCard(await openPage(done.token));
    expect((await linkPage(done.token, true)).state).toBe("paid");
    await sentNow();
    const { id: onlineId } = await onlyPayment(done.invoiceId);
    return { ...done, intentId, onlineId };
  }
  /** The office records a check. */
  const record = (invoiceId: string, amountCents: number) =>
    office("post", `/invoices/${invoiceId}/payments`, {
      amountCents,
      method: "check",
      paidOn: today(),
      reference: "1001",
      note: null,
    });
  const refund = (
    invoiceId: string,
    onlinePaymentId: string,
    amountCents: number,
    call = office,
  ) =>
    call("post", `/invoices/${invoiceId}/refunds`, {
      onlinePaymentId,
      amountCents,
      reason: "Wrong price",
    });
  /** The online payments a person must look at, as the dashboard shows them. */
  async function problems() {
    const { items } = (await office("get", "/dashboard/needs-you")).body as {
      items: {
        kind: string;
        count: number;
        payment: { invoiceId: string; problem: string };
      }[];
    };
    return items.find((item) => item.kind === "online_payment_problem") ?? null;
  }
  /** Leaves nothing for the next test to count. */
  const closeAllProblems = () =>
    test.db.update(onlinePayments).set({ problem: null });

  return {
    fake,
    test,
    company,
    office,
    otherOffice,
    luisPhone,
    drashyaPhone,
    today,
    visitor,
    visit,
    invoiceOf,
    onlyPayment,
    diaryOf,
    sentNow,
    sentVisit,
    linkPage,
    checkout,
    openPage,
    paidVisit,
    record,
    refund,
    problems,
    closeAllProblems,
  };
}

export const news = (
  kind: "payment" | "refund",
  intentId: string,
): StripeNews => ({ kind, rowId: null, sessionId: null, intentId });
