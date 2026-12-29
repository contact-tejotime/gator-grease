import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  newEmail,
  OFFICE_SITE,
  PASSWORD,
  test,
  USER_SITE,
  watchErrors,
} from "./helpers";
import {
  call,
  jobForLuis,
  office,
  readyToSign,
  seen,
  takePayment,
} from "./visit";

/*
 * Paying online, through all sites: the customer on the invoice link, the
 * technician with the code on his phone, and the office. Stripe's pages are
 * played by backend/test/pay-pages.ts, so no money and no message leaves.
 */

const ON_STRIPE = /^http:\/\/localhost:4199\//;

type Place = Awaited<ReturnType<typeof jobForLuis>>["place"];

/** A part of a page, by its heading. */
const card = (page: Page, heading: string) =>
  page
    .locator(".card:visible")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });
const dialog = (page: Page) => page.getByRole("dialog");
const pay = (page: Page) => page.getByRole("button", { name: /^Pay \$/ });

/** A visit that Luis has completed. */
async function visitDone(page: Page, known?: Place) {
  const visit = await jobForLuis(page, known);
  await readyToSign(page, visit.jobId);
  await call(
    page,
    "post",
    `${USER_SITE}/api/v1/tech/jobs/${visit.jobId}/complete`,
    { openForBusiness: true },
  );
  await page.context().clearCookies();
  return visit;
}

/** The invoice of a visit, as the office sees it. */
async function invoiceOf(page: Page, jobId: string) {
  const answer = await page.request.get(office(`/jobs/${jobId}`));
  expect(answer.ok(), await answer.text()).toBe(true);
  const { invoice } = (await answer.json()) as {
    invoice: { id: string; label: string; state: string; stateText: string };
  };
  return invoice;
}

/** The office sends the invoice: the link from that email. */
async function payLink(page: Page, jobId: string) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const invoice = await invoiceOf(page, jobId);
  const { url } = await call(
    page,
    "post",
    office(`/invoices/${invoice.id}/send`),
    { email: "ann@pelican.example", mobile: null },
  );
  await page.context().clearCookies();
  return { invoice, link: new URL(String(url)).pathname };
}

test("a customer pays by card, and the office gives money back", async ({
  page,
}) => {
  const { jobId } = await visitDone(page);
  const { invoice, link } = await payLink(page, jobId);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Pay online" })).toBeVisible();
  await expect(
    seen(page, /^This is a test\. No real money moves\./),
  ).toBeVisible();
  await expectGoodLayout(page, "pay-online");

  // They look at the pay page, come back, and then pay.
  await pay(page).click();
  await expect(page).toHaveURL(ON_STRIPE);
  await expect(
    page.getByRole("heading", { name: `Invoice ${invoice.label}` }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await pay(page).click();
  await page.getByRole("link", { name: "Pay by card" }).click();
  await expect(page).toHaveURL(/\/paid$/);
  await expect(
    page.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();
  await expect(seen(page, "Paid by card")).toBeVisible();
  await expect(seen(page, "Your service report is released")).toBeVisible();
  await expectGoodLayout(page, "pay-online-paid");

  // The office gives a part back, then the rest.
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await page.goto(`${OFFICE_SITE}/invoices/${invoice.id}`);
  const online = card(page, "Online payments");
  await expect(online).toContainText("Visa ending 4242");
  await expect(online).toContainText("Test, no real money");
  await online.getByRole("button", { name: "Refund" }).click();
  await dialog(page)
    .getByRole("textbox", { name: "Amount in dollars" })
    .fill("20");
  await dialog(page).getByRole("button", { name: "Give back" }).click();
  await expect(
    dialog(page).getByText("Say why you give it back."),
  ).toBeVisible();
  const why = dialog(page).getByRole("textbox", {
    name: "Why you give it back",
  });
  await why.fill("One trap was skipped");
  await expectGoodLayout(page, "office-refund");
  await dialog(page).getByRole("button", { name: "Give back" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(online).toContainText("Partly refunded");
  await expect(online).toContainText(
    /\$20\.00 given back on .+ by .+: One trap was skipped/,
  );
  await expect(seen(page, "Paid by card").first()).toBeVisible();
  const voidIt = page.getByRole("button", { name: "Void invoice" });
  await expect(voidIt).toHaveCount(0);
  await expectGoodLayout(page, "office-online-payment");

  // The form asks for all that is left. Then the invoice can be voided.
  await online.getByRole("button", { name: "Refund" }).click();
  await why.fill("The visit was not needed");
  await dialog(page).getByRole("button", { name: "Give back" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(online.getByText("Refunded", { exact: true })).toBeVisible();
  await expect(online.getByRole("button", { name: "Refund" })).toHaveCount(0);
  await expect(voidIt).toBeVisible();

  await page.context().clearCookies();
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: "Payment refunded" }),
  ).toBeVisible();
  await expectGoodLayout(page, "pay-online-refunded");
});

test("a bank payment is on its way until the bank answers", async ({
  page,
}) => {
  const { jobId } = await visitDone(page);
  const { invoice, link } = await payLink(page, jobId);
  const payFromBank = async () => {
    await page.goto(link);
    await pay(page).click();
    await expect(page).toHaveURL(ON_STRIPE);
    const payPage = page.url();
    await page.getByRole("link", { name: "Pay from a bank account" }).click();
    await expect(seen(page, "Your payment is on its way")).toBeVisible();
    await expect(pay(page)).toHaveCount(0);
    return payPage;
  };
  const first = await payFromBank();
  await expectGoodLayout(page, "pay-online-on-its-way");

  // Nobody asks for the money again.
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await page.goto(`${OFFICE_SITE}/invoices/${invoice.id}`);
  await expect(seen(page, /^The payment is on its way\./)).toBeVisible();
  await expect(card(page, "Online payments")).toContainText(
    "Chase ending 6789",
  );
  await expect(page.getByRole("button", { name: "Send reminder" })).toHaveCount(
    0,
  );
  await expectGoodLayout(page, "office-on-its-way");
  await page.context().clearCookies();

  // Days later the bank says no, so the customer can pay again.
  await page.request.get(`${first}/refused`);
  await page.goto(`${link}/paid`);
  await expect(pay(page)).toBeVisible();
  const second = await payFromBank();
  await page.request.get(`${second}/arrived`);
  await page.goto(`${link}/paid`);
  await expect(
    page.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();
  await expect(seen(page, "Paid by bank transfer")).toBeVisible();
});

test("money that comes in twice waits on the dashboard", async ({ page }) => {
  const { jobId } = await visitDone(page);
  const { invoice, link } = await payLink(page, jobId);
  await page.goto(link);
  await pay(page).click();
  await expect(page).toHaveURL(ON_STRIPE);
  const payPage = page.url();
  await page.getByRole("link", { name: "Pay from a bank account" }).click();
  await expect(seen(page, "Your payment is on its way")).toBeVisible();

  // Meanwhile a check for the same invoice comes to the office.
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await page.goto(`${OFFICE_SITE}/invoices/${invoice.id}`);
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(
    dialog(page).getByText(
      /^An online payment for this invoice is on its way already\./,
    ),
  ).toBeVisible();
  await dialog(page).getByLabel("How it was paid").selectOption("check");
  await dialog(page).getByRole("button", { name: "Record payment" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(seen(page, "Paid by check").first()).toBeVisible();

  await page.request.get(`${payPage}/arrived`);
  await page.goto(`${link}/paid`);
  await expect(
    page.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();
  await page.goto(OFFICE_SITE);
  const line = page
    .locator(".list-row:visible")
    .filter({ hasText: /^Look at the online payment of Pelican Grill/ });
  await expect(line).toContainText(
    /came in too much, because the invoice was paid already\./,
  );
  await expectGoodLayout(page, "office-needs-you");
  await line.getByRole("link", { name: "Open the invoice" }).click();
  await expect(
    page.getByRole("heading", { name: `Invoice ${invoice.label}` }),
  ).toBeVisible();

  // It stays until the money is back, or until someone says it is done.
  const online = card(page, "Online payments");
  await online.getByRole("button", { name: "Refund" }).click();
  await dialog(page)
    .getByRole("textbox", { name: "Amount in dollars" })
    .fill("5");
  await dialog(page)
    .getByRole("textbox", { name: "Why you give it back" })
    .fill("Paid twice");
  await dialog(page).getByRole("button", { name: "Give back" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(online).toContainText("came in too much");
  await expectGoodLayout(page, "office-problem");
  await online.getByRole("button", { name: "Mark as done" }).click();
  await expect(online.getByText(/came in too much/)).toHaveCount(0);
});

test("the customer scans the code, and the saved card pays the next visit", async ({
  page,
  browser,
}) => {
  test.slow();
  const { jobId, place } = await jobForLuis(page);
  await readyToSign(page, jobId);
  await takePayment(page, jobId);
  await page.getByRole("radio", { name: /^On their own phone/ }).check();
  const made = page.waitForResponse((answer) =>
    answer.url().endsWith("/payment/link"),
  );
  await page.getByRole("button", { name: "Show the code" }).click();
  const { url } = (await (await made).json()) as { url: string };
  await expect(
    page.getByRole("img", { name: /^Code that opens the invoice/ }),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-pay-code");

  // The customer's own phone.
  const phone = await (await browser.newContext()).newPage();
  const problems = watchErrors(phone);
  await phone.goto(url);
  await phone.getByRole("checkbox", { name: /^Save this card\./ }).check();
  await expect(
    seen(phone, /by card\. Only a card can be saved, not a bank account\.$/),
  ).toBeVisible();
  await pay(phone).click();
  await expect(phone).toHaveURL(ON_STRIPE);
  await phone.getByRole("link", { name: "Pay by card" }).click();
  await expect(
    phone.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
  await phone.context().close();

  // Luis' screen changes by itself.
  await expect(seen(page, "Paid in full", { exact: true })).toBeVisible();
  await expect(
    seen(page, /^The customer paid \$[\d,.]+ on their phone\./),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-paid-by-phone");
  await page.getByRole("link", { name: "Done" }).click();
  await expect(seen(page, /^Invoice INV-\d{4} is paid\.$/)).toBeVisible();
  await page.context().clearCookies();

  // The next visit: nobody pays on site.
  const next = await jobForLuis(page, place);
  await readyToSign(page, next.jobId);
  await takePayment(page, next.jobId);
  await expect(
    seen(page, /The saved card, Visa ending 4242, is charged/),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-pay-saved-card");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(
    page.getByRole("heading", { name: "Job complete" }),
  ).toBeVisible();
  await page.context().clearCookies();
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await expect
    .poll(async () => (await invoiceOf(page, next.jobId)).stateText, {
      timeout: 20_000,
    })
    .toBe("Paid by card");

  // The customer takes the card back in the portal.
  const { inviteUrl } = await call(
    page,
    "post",
    office(`/customers/${place.customerId}/portal-users`),
    { name: "Ann Bell", email: newEmail() },
  );
  await page.context().clearCookies();
  await page.goto(String(inviteUrl));
  await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("New password again").fill(PASSWORD);
  await page.getByRole("button", { name: "Save and log in" }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto("/portal/invoices");
  const saved = card(page, "Saved card");
  await expect(saved).toContainText("Visa ending 4242, valid until 12/2030");
  await expectGoodLayout(page, "portal-saved-card");
  await saved.getByRole("button", { name: "Remove card" }).click();
  await dialog(page).getByRole("button", { name: "Remove card" }).click();
  await expect(saved).toHaveCount(0);
});

test("the office charges the saved card itself when the rule is off", async ({
  page,
}) => {
  test.slow();
  const first = await visitDone(page);
  const { link } = await payLink(page, first.jobId);
  await page.goto(link);
  await page.getByRole("checkbox", { name: /^Save this card\./ }).check();
  await pay(page).click();
  await page.getByRole("link", { name: "Pay by card" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();

  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await page.goto(`${OFFICE_SITE}/settings?tab=company`);
  const settings = card(page, "Online payments");
  await expect(settings).toContainText("Test mode");
  await settings
    .getByRole("checkbox", { name: /^Charge the saved card/ })
    .uncheck();
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByText("Saved", { exact: true })).toBeVisible();
  await expectGoodLayout(page, "office-settings-online");

  const next = await visitDone(page, first.place);
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  // The other tests expect the rule as it comes.
  const back = await page.request.patch(office("/company"), {
    data: { chargeSavedCards: true },
  });
  expect(back.ok()).toBe(true);
  const invoice = await invoiceOf(page, next.jobId);
  expect(invoice.state).toBe("due");

  await page.goto(`${OFFICE_SITE}/invoices/${invoice.id}`);
  const charge = page.getByRole("button", { name: "Charge saved card" });
  await charge.click();
  await expect(dialog(page)).toContainText(
    /\$[\d,.]+ is charged to Visa ending 4242 now\./,
  );
  await expectGoodLayout(page, "office-charge-card");
  await dialog(page)
    .getByRole("button", { name: /^Charge \$/ })
    .click();
  await expect(
    dialog(page).getByText(
      "Paid. The receipt and the service report go to the customer.",
    ),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(charge).toHaveCount(0);
  await expect(seen(page, "Paid by card").first()).toBeVisible();
  await expect(card(page, "Online payments")).toContainText("the saved card");

  // The office takes the card out on the customer's page.
  await page.goto(`${OFFICE_SITE}/customers/${first.place.customerId}`);
  await expect(seen(page, "Valid until 12/2030")).toBeVisible();
  await expectGoodLayout(page, "office-saved-card");
  await page.getByRole("button", { name: "Remove card" }).click();
  await dialog(page).getByRole("button", { name: "Remove card" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove card" })).toHaveCount(
    0,
  );
});
