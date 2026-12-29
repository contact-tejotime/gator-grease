import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { savedCards } from "../src/db/schema/index.ts";
import { addDays } from "../src/lib/dates.ts";
import { handleNews } from "../src/modules/online/service.ts";
import type { StripeNews } from "../src/modules/online/stripe.ts";
import { errorOf } from "./helpers.ts";
import {
  createOnlineTest,
  DAY,
  MINUTE,
  tokenIn,
  type InvoiceAnswer,
} from "./online-setup.ts";

/*
 * More of paying online: a bank that takes the money back, the code on the
 * technician's phone, and the card a customer saved for later visits.
 */

const {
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
  sentNow,
  sentVisit,
  linkPage,
  checkout,
  openPage,
  paidVisit,
  refund,
  problems,
  closeAllProblems,
} = await createOnlineTest("Card Grease", 60);

describe("a bank that asks for the money back", () => {
  const dispute = (
    intentId: string,
    status: "open" | "won" | "lost",
    amountCents: number,
  ): StripeNews => ({
    kind: "dispute",
    intentId,
    amountCents,
    status,
    answerBy: "2027-01-20T23:59:59.000Z",
  });

  it("waits for an answer, and a lost one is due again", async () => {
    await closeAllProblems();
    const { invoiceId, intentId, onlineId, token, total } = await paidVisit();
    await handleNews(test.context, dispute(intentId, "open", total));
    const open = await invoiceOf(invoiceId);
    expect(open.invoice.state).toBe("paid");
    expect(open.online.payments[0]).toMatchObject({
      dispute: "open",
      refundableCents: 0,
      problem:
        "The customer's bank asks for $220.00 back. Answer it on Stripe's site by 20 Jan 2027.",
    });
    expect(errorOf(await refund(invoiceId, onlineId, 100)).code).toBe(
      "disputed",
    );

    await handleNews(test.context, dispute(intentId, "lost", total));
    // An older message that comes late changes nothing.
    await handleNews(test.context, dispute(intentId, "open", total));
    const lost = await invoiceOf(invoiceId);
    expect(lost.invoice).toMatchObject({
      paidCents: 0,
      balanceCents: total,
    });
    expect(["due", "overdue"]).toContain(lost.invoice.state);
    expect(lost.online.payments[0]?.problem).toContain(
      "The invoice is due again",
    );
    // And it can be paid again.
    fake.payByCard(await openPage(token));
    expect(await linkPage(token, true)).toMatchObject({
      state: "paid",
      paidCents: total,
    });
    await closeAllProblems();
  });

  it("goes away when it is won", async () => {
    const { invoiceId, intentId, total } = await paidVisit();
    await handleNews(test.context, dispute(intentId, "open", total));
    await handleNews(test.context, dispute(intentId, "won", total));
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("paid");
    expect(await onlyPayment(invoiceId)).toMatchObject({
      dispute: "won",
      problem: null,
      refundableCents: total,
    });
    expect(await problems()).toBeNull();
  });
});

describe("the code on the technician's phone", () => {
  type Screen = {
    invoice: { balanceCents: number; state: string; onItsWay: boolean };
    blocked: string | null;
    payByPhone: boolean;
    savedCard: string | null;
  };
  const screen = async (jobId: string) =>
    (await luisPhone("get", `/tech/jobs/${jobId}/payment`)).body as Screen;
  const link = (jobId: string, call = luisPhone) =>
    call("post", `/tech/jobs/${jobId}/payment/link`);
  /** The secret in the code the customer scans. */
  const scan = async (jobId: string) =>
    tokenIn(((await link(jobId)).body as { url: string }).url);

  it("lets the customer pay while the invoice is held", async () => {
    await sentNow();
    const { invoiceId, jobId, total } = await visit(undefined, {
      takePayment: true,
    });
    expect(await screen(jobId)).toMatchObject({
      blocked: null,
      payByPhone: true,
      savedCard: null,
    });
    expect((await link(jobId, drashyaPhone)).status).toBe(404);

    test.moveClock(20 * MINUTE);
    const answer = await link(jobId);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    const { url, heldUntil } = answer.body as {
      url: string;
      heldUntil: string;
    };
    // The invoice waits another 30 minutes.
    expect(new Date(heldUntil).getTime()).toBe(
      test.context.now().getTime() + 30 * MINUTE,
    );
    const token = tokenIn(url);
    expect(await linkPage(token)).toMatchObject({
      state: "due",
      issuedOn: today(),
      dueOn: addDays(today(), 7),
      balanceCents: total,
      online: { live: false },
    });
    const pdf = await visitor("get", `/public/invoices/${token}/pdf`);
    expect(pdf.status).toBe(200);
    // Looking at it does not issue it.
    expect((await invoiceOf(invoiceId)).invoice.status).toBe("draft");

    fake.payByCard(await openPage(token));
    await linkPage(token, true);
    expect(await screen(jobId)).toMatchObject({
      invoice: { state: "paid", balanceCents: 0 },
      blocked: "The invoice is paid in full.",
      payByPhone: false,
    });
    const { invoice } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({
      status: "sent",
      heldUntil: null,
      issuedOn: today(),
    });
    const subjects = (await sentNow()).map((mail) => mail.subject);
    expect(subjects.filter((text) => text.startsWith("Invoice"))).toEqual([]);
    expect(
      subjects.filter((text) => text.startsWith("Payment received")).length,
    ).toBeGreaterThan(0);
  });

  it("knows a bank payment that is on its way", async () => {
    const { invoiceId, jobId } = await visit(undefined, { takePayment: true });
    const token = await scan(jobId);
    fake.payByBank(await openPage(token));
    await linkPage(token, true);
    expect(await screen(jobId)).toMatchObject({
      invoice: { onItsWay: true },
      blocked: "The payment is on its way. There is nothing more to take.",
      payByPhone: false,
    });
    expect(errorOf(await link(jobId)).code).toBe("cannot_take");
    // The invoice is not held anymore, and nobody is asked for the money.
    expect((await invoiceOf(invoiceId)).invoice).toMatchObject({
      status: "sent",
      heldUntil: null,
    });
    await luisPhone("post", `/tech/jobs/${jobId}/payment/skip`).expect(200);
    expect(await sentNow()).toEqual([]);
  });

  it("ends with the hold: the invoice goes out, the page still works", async () => {
    const { invoiceId, jobId } = await visit(undefined, { takePayment: true });
    const token = await scan(jobId);
    const url = await openPage(token);
    await sentNow();
    await luisPhone("post", `/tech/jobs/${jobId}/payment/skip`).expect(200);
    expect((await sentNow()).map((mail) => mail.subject)).toContainEqual(
      expect.stringMatching(/^Invoice INV/),
    );
    fake.payByCard(url);
    expect((await linkPage(token, true)).state).toBe("paid");
    expect((await invoiceOf(invoiceId)).payments).toHaveLength(1);
  });

  it("does not open a draft that nobody holds", async () => {
    await office("patch", "/company", {
      sendInvoiceOnCompletion: false,
    }).expect(200);
    try {
      const { invoiceId, jobId } = await visit(undefined, {
        takePayment: true,
      });
      const token = await scan(jobId);
      const url = await openPage(token);
      await luisPhone("post", `/tech/jobs/${jobId}/payment/skip`).expect(200);
      expect((await visitor("get", `/public/invoices/${token}`)).status).toBe(
        404,
      );
      expect((await checkout(token)).status).toBe(404);
      // The page was still open on the customer's phone. The money counts.
      fake.payByCard(url);
      expect((await linkPage(token, true)).state).toBe("paid");
      expect((await invoiceOf(invoiceId)).invoice.status).toBe("sent");
    } finally {
      await office("patch", "/company", {
        sendInvoiceOnCompletion: true,
      }).expect(200);
    }
  });
});

describe("a saved card", () => {
  /** A customer who has paid one visit and saved the card. */
  async function withCard() {
    const first = await sentVisit();
    fake.payByCard(await openPage(first.token, true));
    expect((await linkPage(first.token, true)).state).toBe("paid");
    const { customerId, locationId, name } = first;
    test.moveClock(DAY);
    await sentNow();
    return { first, place: { customerId, locationId, name } };
  }
  const cardOf = async (customerId: string) =>
    (
      (await office("get", `/customers/${customerId}`)).body as {
        savedCard: { label: string; expiry: string } | null;
      }
    ).savedCard;
  const portalOf = async (customerId: string) =>
    test.as(await test.createUser(company.id, ["customer"], { customerId }));

  it("is kept only when the customer ticked the box", async () => {
    const { token, customerId } = await sentVisit();
    const url = await openPage(token);
    // Changed their mind: a page that saves the card is another page.
    const saving = await openPage(token, true);
    expect(saving).not.toBe(url);
    const { save } = fake.pageAt(saving);
    expect(save?.words).toContain("charges it after each later visit");
    await test.runJobs();
    expect(fake.pageAt(url).status).toBe("expired");
    expect(await cardOf(customerId)).toBeNull();

    fake.payByCard(saving);
    await linkPage(token, true);
    expect(await cardOf(customerId)).toMatchObject({
      label: "Visa ending 4242",
      expiry: "12/2030",
    });
    const [kept] = await test.db
      .select()
      .from(savedCards)
      .where(eq(savedCards.customerId, customerId));
    expect(kept).toMatchObject({ agreedText: save?.words, live: false });
    const portal = await portalOf(customerId);
    expect((await portal("get", "/portal/invoices")).body).toMatchObject({
      savedCard: { label: "Visa ending 4242" },
    });
  });

  it("pays the next visit by itself, once", async () => {
    const { place } = await withCard();
    const next = await visit(place);
    expect((await invoiceOf(next.invoiceId)).invoice).toMatchObject({
      status: "sent",
      onItsWay: true,
      stateText: "Payment on its way",
    });
    expect((await test.runJobs()).failed).toBe(0);
    const { invoice, payments, online } = await invoiceOf(next.invoiceId);
    expect(invoice.state).toBe("paid");
    expect(payments).toEqual([
      expect.objectContaining({ channel: "online", method: "card" }),
    ]);
    expect(online.payments).toMatchObject([
      { kind: "saved_card", status: "paid" },
    ]);
    const subjects = (await sentNow()).map((mail) => mail.subject);
    expect(subjects).toEqual([expect.stringMatching(/^Payment received/)]);
  });

  it("is not charged twice when the answer gets lost", async () => {
    const { place } = await withCard();
    const next = await visit(place);
    const before = fake.calls.length;
    fake.state.losesAnswer = true;
    expect((await test.runJobs()).failed).toBe(1);
    expect((await invoiceOf(next.invoiceId)).invoice.onItsWay).toBe(true);
    expect((await test.runJobs()).failed).toBe(0);
    expect((await invoiceOf(next.invoiceId)).payments).toHaveLength(1);
    expect(
      fake.calls.slice(before).filter((call) => call.startsWith("charge")),
    ).toHaveLength(1);
  });

  it("sends the normal invoice when the card is declined", async () => {
    const { place } = await withCard();
    fake.state.declines = "Your card was declined.";
    const next = await visit(place);
    await test.runJobs();
    const { invoice, online } = await invoiceOf(next.invoiceId);
    expect(invoice).toMatchObject({ state: "due", onItsWay: false });
    expect(online.payments).toMatchObject([
      { status: "failed", reason: "Your card was declined." },
    ]);
    const [mail, ...more] = (await sentNow()).filter((item) =>
      item.subject.startsWith("Payment did not go through"),
    );
    expect(more).toEqual([]);
    expect(mail?.text).toContain("We could not charge your saved card");
    // They pay with another card, on the link.
    fake.state.declines = null;
    const token = tokenIn(mail?.text);
    fake.payByCard(await openPage(token), "Mastercard ending 4444");
    expect((await linkPage(token, true)).state).toBe("paid");
  });

  it("waits while the technician takes a payment on site", async () => {
    const { place } = await withCard();
    const next = await visit(place, { takePayment: true });
    const screen = (await luisPhone("get", `/tech/jobs/${next.jobId}/payment`))
      .body as { savedCard: string | null };
    expect(screen.savedCard).toBe("Visa ending 4242");
    expect((await invoiceOf(next.invoiceId)).online.payments).toEqual([]);
    const skipped = await luisPhone(
      "post",
      `/tech/jobs/${next.jobId}/payment/skip`,
    );
    expect(skipped.body).toEqual({ invoiceSent: [] });
    await test.runJobs();
    expect((await invoiceOf(next.invoiceId)).invoice.state).toBe("paid");
  });

  it("is left alone when the company switched it off", async () => {
    const { place } = await withCard();
    await office("patch", "/company", { chargeSavedCards: false }).expect(200);
    try {
      const next = await visit(place);
      await test.runJobs();
      const { invoice, online } = await invoiceOf(next.invoiceId);
      expect(invoice.state).toBe("due");
      expect(online.savedCard).toMatchObject({ coversVisits: true });
      // The office can still do it by hand, once.
      const charge = `/invoices/${next.invoiceId}/charge-card`;
      expect((await otherOffice("post", charge)).status).toBe(404);
      const answer = await office("post", charge);
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      expect((answer.body as InvoiceAnswer).invoice.state).toBe("paid");
      expect(errorOf(await office("post", charge)).code).toBe("nothing_due");
    } finally {
      await office("patch", "/company", { chargeSavedCards: true }).expect(200);
    }
  });

  it("does not pay a visit from before the customer agreed", async () => {
    const early = await sentVisit();
    const { customerId, locationId, name } = early;
    test.moveClock(DAY);
    const later = await sentVisit({ customerId, locationId, name });
    fake.payByCard(await openPage(later.token, true));
    await linkPage(later.token, true);
    expect((await invoiceOf(early.invoiceId)).online.savedCard).toMatchObject({
      coversVisits: false,
    });
    const answer = await office(
      "post",
      `/invoices/${early.invoiceId}/charge-card`,
    );
    expect(errorOf(answer).code).toBe("not_agreed");
  });

  it("shows in the portal, with nothing to pay while it is charged", async () => {
    const { place } = await withCard();
    const next = await visit(place);
    const portal = await portalOf(place.customerId);
    const { totals, invoices } = (await portal("get", "/portal/invoices"))
      .body as {
      totals: { openCount: number };
      invoices: { id: string; onItsWay: boolean; stateText: string }[];
    };
    expect(totals.openCount).toBe(0);
    expect(invoices.find((row) => row.id === next.invoiceId)).toMatchObject({
      onItsWay: true,
      stateText: "Payment on its way",
    });
    const { todo } = (await portal("get", "/portal/overview")).body as {
      todo: { kind: string }[];
    };
    expect(todo.filter((item) => item.kind === "invoice")).toEqual([]);
  });

  it("can be taken back by the customer", async () => {
    const { place } = await withCard();
    const cards = fake.cards.size;
    const portal = await portalOf(place.customerId);
    expect((await portal("delete", "/portal/saved-card")).status).toBeLessThan(
      300,
    );
    expect(await cardOf(place.customerId)).toBeNull();
    expect((await portal("delete", "/portal/saved-card")).status).toBe(404);
    await test.runJobs();
    expect(fake.cards.size).toBe(cards - 1);
    await sentNow();
    const next = await visit(place);
    await test.runJobs();
    expect((await invoiceOf(next.invoiceId)).invoice.state).toBe("due");
    expect((await sentNow()).map((mail) => mail.subject)).toContainEqual(
      expect.stringMatching(/^Invoice INV/),
    );
  });

  it("can be taken away by the office, not by another company", async () => {
    const { place } = await withCard();
    const address = `/customers/${place.customerId}/saved-card`;
    expect((await otherOffice("delete", address)).status).toBe(404);
    expect((await office("delete", address)).status).toBeLessThan(300);
    expect(await cardOf(place.customerId)).toBeNull();
  });

  it("removed in the last second is not charged", async () => {
    const { place } = await withCard();
    const next = await visit(place);
    await office("delete", `/customers/${place.customerId}/saved-card`);
    await test.runJobs();
    const { invoice, online } = await invoiceOf(next.invoiceId);
    expect(invoice.state).toBe("due");
    expect(online.payments).toMatchObject([
      {
        status: "failed",
        reason: "The card was removed before it was charged.",
      },
    ]);
  });

  it("gives way to a newer one", async () => {
    const { place } = await withCard();
    await office("patch", "/company", { chargeSavedCards: false }).expect(200);
    const next = await sentVisit(place);
    await office("patch", "/company", { chargeSavedCards: true }).expect(200);
    fake.payByCard(await openPage(next.token, true), "Mastercard ending 4444");
    await linkPage(next.token, true);
    const rows = await test.db
      .select()
      .from(savedCards)
      .where(eq(savedCards.customerId, place.customerId));
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.removedAt === null)).toMatchObject([
      { label: "Mastercard ending 4444" },
    ]);
    // Both belong to the same customer at Stripe.
    expect(new Set(rows.map((row) => row.stripeCustomerId)).size).toBe(1);
  });

  it("ends with the Stripe account it was saved in", async () => {
    const { place } = await withCard();
    fake.forgetEverything();
    const next = await visit(place);
    await sentNow();
    await test.runJobs();
    // The normal invoice goes out, and the card is gone.
    expect((await invoiceOf(next.invoiceId)).invoice.state).toBe("due");
    expect(await cardOf(place.customerId)).toBeNull();
    const mail = (await sentNow()).find((item) =>
      item.subject.startsWith("Payment did not go through"),
    );
    // They can save it again: a new customer is made at the new account.
    const token = tokenIn(mail?.text);
    fake.payByCard(await openPage(token, true));
    await linkPage(token, true);
    expect(await cardOf(place.customerId)).not.toBeNull();
  });
});
