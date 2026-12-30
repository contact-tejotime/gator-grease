import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { beforeAll, describe, expect, it } from "vitest";
import { onlinePayments } from "../src/db/schema/index.ts";
import {
  checkOnlinePayments,
  handleNews,
  nextCheckAt,
} from "../src/modules/online/service.ts";
import { STRIPE_EVENTS } from "../src/modules/online/stripe.ts";
import { errorOf, WEBHOOK_SECRET } from "./helpers.ts";
import {
  createOnlineTest,
  DAY,
  MINUTE,
  news,
  tokenIn,
  type InvoiceAnswer,
} from "./online-setup.ts";

/*
 * Paying online, with a stand-in for Stripe: the customer's link, bank
 * payments that take days, Stripe's messages, money that does not fit, and
 * refunds. Only this file runs the check every 10 minutes: it looks at the
 * payments of every company.
 */

const {
  fake,
  test,
  office,
  otherOffice,
  visitor,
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
} = await createOnlineTest("Online Grease", 2);

describe("when to ask Stripe again", () => {
  const createdAt = new Date("2026-12-23T12:00:00Z");
  const at = (minutes: number) =>
    new Date(createdAt.getTime() + minutes * MINUTE);
  const pause = (
    minutes: number,
    status: "open" | "processing" = "processing",
    expiresAt: Date | null = null,
  ) =>
    (nextCheckAt(at(minutes), { createdAt, status, expiresAt }).getTime() -
      at(minutes).getTime()) /
    MINUTE;

  it("waits longer the older the payment is, up to 6 hours", () => {
    expect(pause(0)).toBe(10);
    expect(pause(10)).toBe(10);
    expect(pause(40)).toBe(40);
    expect(pause(3 * 24 * 60)).toBe(360);
  });

  it("looks once more right after an open page has closed", () => {
    expect(pause(1400, "open", at(1440))).toBe(42);
    expect(pause(5, "open", at(1440))).toBe(10);
    // Closed already: the usual pause.
    expect(pause(1500, "open", at(1440))).toBe(360);
  });
});

describe("Settings", () => {
  it("says whether online payment works", async () => {
    const state = async () =>
      ((await office("get", "/company")).body as { onlinePayments: string })
        .onlinePayments;
    expect(await state()).toBe("test");
    fake.state.keyRefused = true;
    expect(await state()).toBe("refused");
  });
});

describe("paying by card on the link", () => {
  let made: Awaited<ReturnType<typeof sentVisit>>;
  let url: string;
  beforeAll(async () => {
    made = await sentVisit();
  });

  it("offers it in the email and on the page", async () => {
    expect(made.mail?.text).toContain("Pay by card or from your bank account");
    expect(await linkPage(made.token)).toMatchObject({
      state: "due",
      demoPayments: false,
      onItsWay: false,
      unsure: false,
      online: {
        live: false,
        cardSaved: false,
        saveCardWords: expect.stringContaining(
          "Online Grease charges it",
        ) as string,
      },
    });
  });

  it("opens one page for what is owed", async () => {
    url = await openPage(made.token);
    const { invoice } = await invoiceOf(made.invoiceId);
    const link = `${test.context.config.userUrl}/pay/${made.token}`;
    expect(fake.pageAt(url)).toMatchObject({
      invoiceId: made.invoiceId,
      amountCents: made.total,
      title: `Invoice ${invoice.label}`,
      email: "lin@oceanwok.test",
      save: null,
      paidUrl: `${link}/paid`,
      backUrl: link,
    });
    expect(fake.pageAt(url).details).toContain(made.name);
    // Pressed twice, or opened on a second phone: the same page.
    expect(await openPage(made.token)).toBe(url);
    expect((await invoiceOf(made.invoiceId)).online.payments).toEqual([]);
  });

  it("keeps the button when the customer comes back without paying", async () => {
    const view = await linkPage(made.token, true);
    expect(view.state).toBe("due");
    expect(view.online).not.toBeNull();
  });

  it("records the payment once, however often it is asked", async () => {
    const intentId = fake.payByCard(url);
    const view = await linkPage(made.token, true);
    expect(view).toMatchObject({
      state: "paid",
      stateText: "Paid by card",
      balanceCents: 0,
      online: null,
    });
    expect(view.jobs[0]?.report).toBe("ready");

    await linkPage(made.token, true);
    await handleNews(test.context, news("payment", intentId));
    await handleNews(test.context, news("payment", intentId));
    test.moveClock(11 * MINUTE);
    await checkOnlinePayments(test.context);

    const { invoice, payments, online } = await invoiceOf(made.invoiceId);
    expect(invoice).toMatchObject({ state: "paid", paidCents: made.total });
    expect(payments).toEqual([
      expect.objectContaining({
        amountCents: made.total,
        method: "card",
        channel: "online",
        reference: "Visa ending 4242",
        takenBy: null,
      }),
    ]);
    expect(online.payments).toEqual([
      expect.objectContaining({
        kind: "checkout",
        status: "paid",
        live: false,
        amountCents: made.total,
        label: "Visa ending 4242",
        problem: null,
        refundableCents: made.total,
      }),
    ]);
  });

  it("sends one receipt with the service report", async () => {
    const receipts = (await sentNow()).filter((mail) =>
      mail.subject.startsWith("Payment received"),
    );
    expect(receipts).toHaveLength(1);
    expect(receipts[0]?.attachments).toHaveLength(1);
    expect(receipts[0]?.text).toContain("Visa ending 4242");
  });

  it("does not take the money a second time", async () => {
    const again = await checkout(made.token);
    expect(again.status).toBe(409);
    expect(errorOf(again).code).toBe("already_paid");

    // Not even when nobody has heard of the first payment yet.
    const { invoiceId, token } = await sentVisit();
    fake.payByCard(await openPage(token));
    expect(errorOf(await checkout(token)).code).toBe("already_paid");
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("paid");
  });

  it("finds a payment whose tab was closed too early", async () => {
    const { invoiceId, token } = await sentVisit();
    fake.payByCard(await openPage(token));
    expect(await checkOnlinePayments(test.context)).toBe(0);
    test.moveClock(11 * MINUTE);
    await checkOnlinePayments(test.context);
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("paid");
  });

  it("forgets a page nobody paid on", async () => {
    const { invoiceId, token } = await sentVisit();
    const first = await openPage(token);
    await fake.gateway.closePage(fake.pageAt(first).sessionId);
    test.moveClock(DAY + 3 * MINUTE);
    await checkOnlinePayments(test.context);
    const [row] = await test.db
      .select()
      .from(onlinePayments)
      .where(eq(onlinePayments.invoiceId, invoiceId));
    expect(row).toMatchObject({ status: "expired", nextCheckAt: null });
    expect(await openPage(token)).not.toBe(first);
  });
});

describe("when Stripe does not answer", () => {
  it("says so, and works again later", async () => {
    const { invoiceId, token } = await sentVisit();
    fake.state.down = true;
    const answer = await checkout(token);
    expect(answer.status).toBe(503);
    expect(errorOf(answer).code).toBe("online_payment_down");
    expect((await invoiceOf(invoiceId)).online.payments).toEqual([]);
    fake.state.down = false;
    const url = await openPage(token);
    fake.payByCard(url);

    // The customer is back, but nobody can say how it went.
    fake.state.down = true;
    expect(await linkPage(token, true)).toMatchObject({
      state: "due",
      unsure: true,
    });
    fake.state.down = false;
    expect(await linkPage(token, true)).toMatchObject({
      state: "paid",
      unsure: false,
    });
  });
});

describe("paying from a bank account", () => {
  it("is on its way for days, then paid", async () => {
    const { invoiceId, jobId, token, total } = await sentVisit();
    const intentId = fake.payByBank(await openPage(token));
    expect(await linkPage(token, true)).toMatchObject({
      state: "due",
      stateText: "Payment on its way",
      onItsWay: true,
      online: null,
      balanceCents: total,
    });
    const { invoice, payments } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ onItsWay: true, paidCents: 0 });
    expect(payments).toEqual([]);
    expect(await diaryOf(jobId)).toContainEqual(
      expect.stringMatching(/^Bank payment of \$220\.00 .* Chase ending 6789/),
    );

    // Nobody asks for the money again, and it cannot be voided meanwhile.
    expect(errorOf(await checkout(token)).code).toBe("on_its_way");
    const to = { email: "lin@oceanwok.test", mobile: null };
    for (const [what, body] of [
      ["send", to],
      ["remind", to],
      ["void", { reason: "Wrong price" }],
    ] as const) {
      const answer = await office(
        "post",
        `/invoices/${invoiceId}/${what}`,
        body,
      );
      expect(errorOf(answer).code, what).toBe("on_its_way");
    }

    test.moveClock(3 * DAY);
    await checkOnlinePayments(test.context);
    expect((await invoiceOf(invoiceId)).invoice.onItsWay).toBe(true);
    fake.bankSays(intentId, null);
    await handleNews(test.context, news("payment", intentId));
    const after = await invoiceOf(invoiceId);
    expect(after.invoice).toMatchObject({
      state: "paid",
      stateText: "Paid by bank transfer",
    });
    expect(after.payments[0]).toMatchObject({
      method: "bank_transfer",
      channel: "online",
      reference: "Chase ending 6789",
    });
  });

  it("asks for the money again when the bank says no", async () => {
    const { invoiceId, token } = await sentVisit();
    const intentId = fake.payByBank(await openPage(token));
    await linkPage(token, true);
    await sentNow();
    fake.bankSays(intentId, "The account has insufficient funds.");
    await handleNews(test.context, news("payment", intentId));
    // The same message again changes nothing.
    await handleNews(test.context, news("payment", intentId));

    const { invoice, online } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ state: "due", onItsWay: false });
    expect(online.payments).toEqual([
      expect.objectContaining({
        status: "failed",
        reason: "The account has insufficient funds.",
      }),
    ]);
    const mails = (await sentNow()).filter((mail) =>
      mail.subject.startsWith("Payment did not go through"),
    );
    expect(mails).toHaveLength(1);
    expect(mails[0]?.text).toContain(
      "Your bank payment of $220.00 did not go through.",
    );
    // The link in it works, and the customer can pay another way.
    const view = await linkPage(tokenIn(mails[0]?.text));
    expect(view.online).not.toBeNull();
    fake.payByCard(await openPage(token));
    expect((await linkPage(token, true)).state).toBe("paid");
  });
});

describe("a card that is declined on Stripe's page", () => {
  const REASON = "Your card was declined.";
  /** Stripe's message about the page of this address. */
  const hear = (url: string) =>
    handleNews(test.context, {
      kind: "payment",
      rowId: fake.pageAt(url).rowId,
      sessionId: null,
      intentId: fake.pageAt(url).declined?.intentId ?? null,
    });
  const failedMails = async () =>
    (await sentNow()).filter((mail) =>
      mail.subject.startsWith("Payment did not go through"),
    );

  it("is told to the customer once, with a link that works", async () => {
    const { invoiceId, jobId, token, mail } = await sentVisit();
    const url = await openPage(token);
    fake.decline(url, REASON, "Apple Pay, Visa ending 0002");
    await hear(url);
    // Nothing goes out yet: they may take another card right away.
    expect(await failedMails()).toHaveLength(0);
    // A second card is declined too.
    fake.decline(url, "Your card has insufficient funds.");
    await hear(url);
    expect((await test.runJobs()).failed).toBe(0);
    const mails = await failedMails();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe(mail?.to);
    expect(mails[0]?.text).toContain(
      "Your payment of $220.00 with Visa ending 0002 did not go through.",
    );
    expect(
      (await diaryOf(jobId)).filter((text) => text.includes("was declined")),
    ).toEqual([
      expect.stringContaining(`Apple Pay, Visa ending 0002: ${REASON}`),
    ]);
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("due");

    await openPage(tokenIn(mails[0]?.text));
    fake.payByCard(url);
    expect((await linkPage(token, true)).state).toBe("paid");
    expect((await onlyPayment(invoiceId)).reason).toBeNull();
  });

  it("is not told when another card worked right after", async () => {
    const { token } = await sentVisit();
    const url = await openPage(token);
    fake.decline(url, REASON);
    await hear(url);
    // Stripe's message about this payment has not come yet.
    fake.payByCard(url);
    expect((await test.runJobs()).failed).toBe(0);
    expect(await failedMails()).toHaveLength(0);
    expect((await linkPage(token)).state).toBe("paid");
  });

  it("is not told while a bank payment is on its way", async () => {
    const { token } = await sentVisit();
    const url = await openPage(token);
    fake.decline(url, REASON);
    await hear(url);
    fake.payByBank(url);
    expect((await test.runJobs()).failed).toBe(0);
    expect(await failedMails()).toHaveLength(0);
  });

  it("is not told when the office took the money or voided it", async () => {
    const paid = await sentVisit();
    const first = await openPage(paid.token);
    fake.decline(first, REASON);
    await hear(first);
    await record(paid.invoiceId, paid.total).expect(201);
    const voided = await sentVisit();
    const second = await openPage(voided.token);
    fake.decline(second, REASON);
    await hear(second);
    await office("post", `/invoices/${voided.invoiceId}/void`, {
      reason: "Wrong place",
    }).expect(200);
    expect((await test.runJobs()).failed).toBe(0);
    expect(await failedMails()).toHaveLength(0);
  });

  it("is found by the timed check when the message got lost", async () => {
    const { token } = await sentVisit();
    fake.decline(await openPage(token), REASON);
    test.moveClock(11 * MINUTE);
    await checkOnlinePayments(test.context);
    expect((await test.runJobs()).failed).toBe(0);
    expect(await failedMails()).toHaveLength(1);
  });
});

describe("Stripe's messages", () => {
  const send = (body: string, signature?: string) => {
    const call = visitor("post", "/public/stripe/webhook").set(
      "content-type",
      "application/json",
    );
    return (
      signature === undefined ? call : call.set("stripe-signature", signature)
    ).send(body);
  };
  const signed = (event: object, secret = WEBHOOK_SECRET) => {
    const payload = JSON.stringify({
      id: "evt_1",
      object: "event",
      livemode: false,
      ...event,
    });
    return send(
      payload,
      Stripe.webhooks.generateTestHeaderString({ payload, secret }),
    );
  };

  it("counts only with Stripe's signature", async () => {
    await test.runJobs();
    const event = {
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", object: "checkout.session" } },
    };
    const noSignature = await send(JSON.stringify(event));
    expect(noSignature.status).toBe(400);
    expect(errorOf(noSignature).code).toBe("bad_signature");
    expect((await signed(event, "whsec_of_somebody_else")).status).toBe(400);

    const payload = JSON.stringify(event);
    const header = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: WEBHOOK_SECRET,
    });
    // One letter changed on the way.
    expect((await send(payload.replace("cs_1", "cs_2"), header)).status).toBe(
      400,
    );
    const old = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: WEBHOOK_SECRET,
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    expect((await send(payload, old)).status).toBe(400);
    expect((await test.runJobs()).done).toBe(0);
  });

  it("records the payment while the customer's tab is closed", async () => {
    const { invoiceId, token } = await sentVisit();
    const url = await openPage(token);
    const intentId = fake.payByCard(url);
    const { sessionId, rowId } = fake.pageAt(url);
    const event = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: sessionId,
          object: "checkout.session",
          payment_intent: intentId,
          metadata: { online_payment_id: rowId },
        },
      },
    };
    // Twice, as Stripe does now and then.
    for (let time = 0; time < 2; time += 1) {
      const answer = await signed(event);
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    }
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("due");
    expect((await test.runJobs()).failed).toBe(0);
    const { invoice, payments } = await invoiceOf(invoiceId);
    expect(invoice.state).toBe("paid");
    expect(payments).toHaveLength(1);
  });

  it("is tried again while Stripe is down", async () => {
    const { invoiceId, token } = await sentVisit();
    const intentId = fake.payByCard(await openPage(token));
    await signed({
      type: "payment_intent.succeeded",
      data: { object: { id: intentId, metadata: {} } },
    }).expect(200);
    fake.state.down = true;
    expect(await test.runJobs()).toEqual({ done: 0, failed: 1 });
    fake.state.down = false;
    expect(await test.runJobs()).toEqual({ done: 1, failed: 0 });
    expect((await invoiceOf(invoiceId)).invoice.state).toBe("paid");
  });

  it("takes no notice of what is not ours", async () => {
    const ignored = [
      // Real money, but this server has a test key.
      {
        livemode: true,
        type: "payment_intent.succeeded",
        data: { object: { id: "pi_live", metadata: {} } },
      },
      { type: "customer.created", data: { object: { id: "cus_1" } } },
    ];
    for (const event of ignored) await signed(event).expect(200);
    expect(await test.runJobs()).toEqual({ done: 0, failed: 0 });
    // A sale the company made with the same account, somewhere else.
    await signed({
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_shop", metadata: {} } },
    }).expect(200);
    expect(await test.runJobs()).toEqual({ done: 1, failed: 0 });
  });

  it("reads every message the README tells to switch on", () => {
    const object = {
      id: "x_1",
      payment_intent: "pi_1",
      metadata: {},
      amount: 100,
      status: "needs_response",
      evidence_details: { due_by: 1_800_000_000 },
    };
    for (const type of STRIPE_EVENTS) {
      const payload = JSON.stringify({
        type,
        livemode: false,
        data: { object },
      });
      const read = fake.gateway.readNews(
        Buffer.from(payload),
        Stripe.webhooks.generateTestHeaderString({
          payload,
          secret: WEBHOOK_SECRET,
        }),
      );
      expect(read, type).toMatchObject({
        intentId: type.startsWith("payment_intent") ? "x_1" : "pi_1",
      });
    }
  });
});

describe("a payment that does not fit the invoice", () => {
  it("closes the page when the office records a check", async () => {
    const { invoiceId, token, total } = await sentVisit();
    const url = await openPage(token);
    await record(invoiceId, total).expect(201);
    await test.runJobs();
    expect(fake.pageAt(url).status).toBe("expired");
  });

  it("asks only for the rest after a part payment", async () => {
    const { invoiceId, token, total } = await sentVisit();
    const old = await openPage(token);
    await record(invoiceId, 5_000).expect(201);
    // The old page may still be open for a moment: a new one is made.
    const url = await openPage(token);
    expect(url).not.toBe(old);
    expect(fake.pageAt(url).amountCents).toBe(total - 5_000);
    await test.runJobs();
    expect(fake.pageAt(old).status).toBe("expired");
    expect(fake.pageAt(url).status).toBe("open");
    fake.payByCard(url);
    expect(await linkPage(token, true)).toMatchObject({
      state: "paid",
      paidCents: total,
    });
  });

  it("closes the page when the invoice is voided", async () => {
    const { invoiceId, token } = await sentVisit();
    const url = await openPage(token);
    await office("post", `/invoices/${invoiceId}/void`, {
      reason: "Wrong customer",
    }).expect(200);
    await test.runJobs();
    expect(fake.pageAt(url).status).toBe("expired");
    expect(errorOf(await checkout(token)).code).toBe("invoice_void");
  });

  it("keeps money that came in too much, and tells the office", async () => {
    await closeAllProblems();
    const { invoiceId, token, total } = await sentVisit();
    const url = await openPage(token);
    // Both in the same minute: the check first.
    fake.payByCard(url);
    await record(invoiceId, total - 2_000).expect(201);
    await sentNow();
    await test.runJobs();

    const { invoice, payments, online } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ state: "paid", paidCents: total });
    expect(payments.map((item) => item.amountCents)).toEqual([
      total - 2_000,
      2_000,
    ]);
    const [payment] = online.payments;
    expect(payment).toMatchObject({
      amountCents: total,
      refundableCents: total,
      problem: expect.stringMatching(
        /^\$200\.00 came in too much, because the invoice was paid already\./,
      ) as string,
    });
    expect(await problems()).toMatchObject({
      count: 1,
      payment: { invoiceId, problem: payment?.problem },
    });
    const mail = (await sentNow()).find((item) =>
      item.subject.startsWith("Online payment"),
    );
    expect(mail?.to).toBe("office@online-grease.test");
    expect(mail?.text).toContain(`/invoices/${invoiceId}`);

    // What was too much goes back: the invoice stays paid, all is well.
    await refund(invoiceId, payment?.id ?? "", total - 2_000).expect(201);
    const after = await invoiceOf(invoiceId);
    expect(after.invoice).toMatchObject({
      state: "paid",
      stateText: "Paid by card",
      paidCents: total,
      refundedCents: 0,
    });
    expect(after.online.payments[0]?.problem).toBeNull();
    expect(await problems()).toBeNull();
  });

  it("keeps money that came for a void invoice", async () => {
    const { invoiceId, token, total } = await sentVisit();
    fake.payByCard(await openPage(token));
    await office("post", `/invoices/${invoiceId}/void`, {
      reason: "Wrong customer",
    }).expect(200);
    await test.runJobs();
    const { invoice, payments, online } = await invoiceOf(invoiceId);
    expect(invoice).toMatchObject({ status: "void", paidCents: 0 });
    expect(payments).toEqual([]);
    const [payment] = online.payments;
    expect(payment?.problem).toContain("because the invoice was voided");
    expect(payment?.refundableCents).toBe(total);

    const close = `/online-payments/${payment?.id}/close-problem`;
    expect((await otherOffice("post", close)).status).toBe(404);
    expect(await problems()).not.toBeNull();
    expect((await office("post", close)).status).toBeLessThan(300);
    expect(await problems()).toBeNull();
  });
});

describe("refunds", () => {
  it("gives back a part, then the rest, and the invoice can be voided", async () => {
    const { invoiceId, jobId, token, total, onlineId } = await paidVisit();
    const part = await refund(invoiceId, onlineId, 5_000);
    expect(part.status, JSON.stringify(part.body)).toBe(201);
    const { invoice, online } = part.body as InvoiceAnswer;
    expect(invoice).toMatchObject({
      state: "paid",
      stateText: "Paid by card, $50.00 refunded",
      paidCents: total,
      refundedCents: 5_000,
      balanceCents: 0,
    });
    expect(online.payments[0]).toMatchObject({
      refundableCents: total - 5_000,
      refunds: [
        {
          status: "done",
          amountCents: 5_000,
          reason: "Wrong price",
          madeBy: "Office Person",
        },
      ],
    });
    expect(await diaryOf(jobId)).toContainEqual(
      expect.stringMatching(
        /^Refund of \$50\.00 for invoice INV-\d+ to Visa ending 4242: Wrong price$/,
      ),
    );
    const mails = await sentNow();
    expect(mails.map((mail) => mail.subject)).toEqual([
      `Refund of $50.00, invoice ${invoice.label}`,
    ]);

    const tooMuch = await refund(invoiceId, onlineId, total);
    expect(tooMuch.status).toBe(400);
    expect(errorOf(tooMuch).fields?.amountCents).toBe(
      "You can give back at most $170.00.",
    );
    const early = await office("post", `/invoices/${invoiceId}/void`, {
      reason: "Wrong price",
    });
    expect(errorOf(early).code).toBe("has_payments");

    await refund(invoiceId, onlineId, total - 5_000).expect(201);
    expect(await linkPage(token)).toMatchObject({
      state: "paid",
      stateText: "Refunded",
      refundedCents: total,
      online: null,
    });
    expect((await refund(invoiceId, onlineId, 1)).status).toBe(400);
    await office("post", `/invoices/${invoiceId}/void`, {
      reason: "Wrong price",
    }).expect(200);
  });

  it("does not give it back twice when the answer gets lost", async () => {
    const { invoiceId, onlineId } = await paidVisit();
    fake.state.losesAnswer = true;
    const lost = await refund(invoiceId, onlineId, 5_000);
    expect(lost.status).toBe(503);
    expect(errorOf(lost).code).toBe("refund_unknown");
    const again = await refund(invoiceId, onlineId, 5_000);
    expect(errorOf(again).code).toBe("refund_waits");
    test.moveClock(4 * MINUTE);
    await checkOnlinePayments(test.context);
    expect((await onlyPayment(invoiceId)).refunds).toEqual([
      expect.objectContaining({ status: "done", amountCents: 5_000 }),
    ]);
    expect(fake.calls.filter((call) => call === "refund 5000")).toHaveLength(2);
  });

  it("can be tried again when it never got to Stripe", async () => {
    const { invoiceId, onlineId } = await paidVisit();
    fake.state.down = true;
    expect((await refund(invoiceId, onlineId, 5_000)).status).toBe(503);
    fake.state.down = false;
    test.moveClock(4 * MINUTE);
    await checkOnlinePayments(test.context);
    const payment = await onlyPayment(invoiceId);
    expect(payment.refunds).toMatchObject([{ status: "failed" }]);
    expect(payment.refundedCents).toBe(0);
    await refund(invoiceId, onlineId, 5_000).expect(201);
    expect((await onlyPayment(invoiceId)).refundedCents).toBe(5_000);
  });

  it("says why Stripe refused it", async () => {
    const { invoiceId, onlineId, total } = await paidVisit();
    fake.state.refusesRefunds = "Insufficient funds in your Stripe balance.";
    const answer = await refund(invoiceId, onlineId, total);
    expect(answer.status).toBe(409);
    expect(errorOf(answer).message).toContain("Insufficient funds");
    expect((await onlyPayment(invoiceId)).refundableCents).toBe(total);
    expect(await sentNow()).toEqual([]);
  });

  it("follows a refund that was made on Stripe's site", async () => {
    const { invoiceId, jobId, intentId } = await paidVisit();
    fake.refundThere(intentId, 3_000);
    await handleNews(test.context, news("refund", intentId));
    await handleNews(test.context, news("refund", intentId));
    expect((await invoiceOf(invoiceId)).invoice.refundedCents).toBe(3_000);
    expect((await onlyPayment(invoiceId)).refunds).toEqual([
      expect.objectContaining({ amountCents: 3_000, madeBy: null }),
    ]);
    expect(await diaryOf(jobId)).toContainEqual(
      expect.stringContaining("made on Stripe's site"),
    );
    expect(await sentNow()).toHaveLength(1);
  });

  it("tells the office when a refund comes back", async () => {
    await closeAllProblems();
    const { invoiceId, intentId, onlineId } = await paidVisit();
    fake.state.slowRefunds = true;
    await refund(invoiceId, onlineId, 5_000).expect(201);
    expect((await onlyPayment(invoiceId)).refunds).toMatchObject([
      { status: "pending" },
    ]);
    fake.refundBecomes("failed");
    await handleNews(test.context, news("refund", intentId));
    const payment = await onlyPayment(invoiceId);
    expect(payment.refundedCents).toBe(0);
    expect(payment.problem).toContain("The refund of $50.00 did not arrive");
    expect((await problems())?.payment.invoiceId).toBe(invoiceId);
    await closeAllProblems();
  });

  it("belongs to the office of this company", async () => {
    const { invoiceId, onlineId } = await paidVisit();
    const other = await paidVisit();
    expect((await refund(invoiceId, onlineId, 100, otherOffice)).status).toBe(
      404,
    );
    // The payment of another invoice.
    expect((await refund(invoiceId, other.onlineId, 100)).status).toBe(404);
  });
});
