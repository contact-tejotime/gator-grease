import { expect, type Locator, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test } from "./helpers";

/*
 * Module 7: invoices and payments. The sample has INV-0101 to INV-0117, one
 * per job: INV-0116 (Bayside Grill) and INV-0109 are unpaid with their
 * reports held, INV-0114 (Sunrise Cafe, cash on delivery) is overdue,
 * INV-0112 is part paid and INV-0117 is the draft of a visit under way.
 * Job 16's report stays held: the report test reads it.
 * The phone run changes some of them, so the desktop run uses others.
 */

const main = (page: Page) => page.locator("main:visible");

/** Text on the page a person sees: Next keeps the previous page, hidden. */
const seen = (
  page: Page,
  text: string | RegExp,
  options?: { exact?: boolean },
) => main(page).getByText(text, options).filter({ visible: true });

const dialog = (page: Page) => page.getByRole("dialog");
const box = (scope: Page | Locator, name: string) =>
  scope.getByRole("textbox", { name, exact: true });
const onPhone = () => test.info().project.name === "phone";

async function jobId(page: Page, number: number) {
  const answer = await page.request.get("/api/v1/jobs?period=all");
  expect(answer.ok()).toBe(true);
  const { jobs } = (await answer.json()) as {
    jobs: { id: string; number: number }[];
  };
  return jobs.find((job) => job.number === number)?.id ?? "";
}

/** The invoice a job is on now. */
async function invoiceOf(page: Page, number: number) {
  const answer = await page.request.get(
    `/api/v1/jobs/${await jobId(page, number)}`,
  );
  expect(answer.ok()).toBe(true);
  const { invoice } = (await answer.json()) as {
    invoice: { id: string; label: string };
  };
  return invoice;
}

test("the list: totals, tabs and search", async ({ page }) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/invoices");
  await expect(
    page.getByRole("heading", { name: "Invoices", level: 1 }),
  ).toBeVisible();
  await expect(seen(page, "Awaiting payment")).toBeVisible();
  await expect(seen(page, "Reports held")).toBeVisible();
  // Unpaid first. INV-0112 is part paid and late: late comes first, and the
  // total says what is left.
  const row = main(page).getByRole("row", { name: /^INV-0112 / });
  await expect(row.getByText(/^\d+ days overdue$/)).toBeVisible();
  await expect(row.getByText(/^\$[\d,.]+ due$/)).toBeVisible();
  await expectGoodLayout(page, "invoices");

  await main(page)
    .getByRole("link", { name: /^Paid\s*\d*$/ })
    .click();
  await expect(page).toHaveURL(/view=paid/);
  await expect(
    main(page).getByRole("link", { name: "INV-0101", exact: true }),
  ).toBeVisible();
  await expect(seen(page, "Paid by check").first()).toBeVisible();
  await expect(
    seen(page, /^Sent \d{1,2} [A-Z][a-z]{2}$/).first(),
  ).toBeVisible();

  // The search keeps the tab: search everything.
  await main(page).getByRole("link", { name: /^All$/ }).click();
  await expect(page).toHaveURL(/view=all/);
  await main(page)
    .getByRole("searchbox", { name: "Search invoices" })
    .fill("Sunrise");
  await main(page).getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=Sunrise/);
  await expect(
    main(page).getByRole("link", { name: "INV-0114", exact: true }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("link", { name: "INV-0116", exact: true }),
  ).toHaveCount(0);

  await main(page)
    .getByRole("searchbox", { name: "Search invoices" })
    .fill("nothing like this");
  await main(page).getByRole("button", { name: "Search" }).click();
  await expect(
    seen(page, "Nothing matches the search. Try another word."),
  ).toBeVisible();

  // The draft of a visit under way follows the job: nothing to send yet.
  await page.goto("/invoices?view=draft");
  await main(page).getByRole("link", { name: "INV-0117", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Invoice INV-0117" }),
  ).toBeVisible();
  await expect(
    seen(
      page,
      "Draft: it follows the job's price until the visit is completed.",
    ),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Send invoice" }),
  ).toHaveCount(0);
  await expect(
    main(page).getByRole("button", { name: "Record payment" }),
  ).toHaveCount(0);
});

test("a payment in full releases the held report", async ({ page }) => {
  // Not job 16: the report test needs its report held. Job 12 is part paid.
  const number = onPhone() ? 9 : 12;
  const label = `INV-01${String(number).padStart(2, "0")}`;
  await logInAs(page, "drashya@example.com");
  await page.goto(`/jobs/${await jobId(page, number)}`);
  await expect(seen(page, "Held until paid").first()).toBeVisible();
  await main(page)
    .getByRole("link", { name: `Invoice ${label}` })
    .click();

  await expect(
    page.getByRole("heading", { name: `Invoice ${label}` }),
  ).toBeVisible();
  await expect(seen(page, "Held until paid").first()).toBeVisible();
  if (number === 9) await expect(seen(page, "No payment yet")).toBeVisible();
  await expectGoodLayout(page, "invoice-unpaid");

  await main(page).getByRole("button", { name: "Record payment" }).click();
  const form = dialog(page);
  await expect(
    form.getByRole("heading", { name: `Record payment, ${label}` }),
  ).toBeVisible();
  const amount = box(form, "Amount in dollars");
  const balance = await amount.inputValue();
  await amount.fill("99999");
  await form.getByLabel("How it was paid").selectOption("check");
  await form.getByRole("button", { name: "Record payment" }).click();
  await expect(
    form.getByText(/^The balance is \$[\d,.]+\. Record no more than that\.$/),
  ).toBeVisible();
  // Said once, next to the amount.
  await expect(form.getByRole("alert")).toHaveCount(0);
  await amount.fill(balance);
  await box(form, "Check number or reference, optional").fill("1042");
  await form.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog(page)).toHaveCount(0);

  await expect(seen(page, "Paid by check").first()).toBeVisible();
  await expect(
    seen(page, /^Sent \d{1,2} [A-Z][a-z]{2}$/).first(),
  ).toBeVisible();
  await expect(seen(page, /Released$/)).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Send the report again" }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Record payment" }),
  ).toHaveCount(0);
  await expect(
    main(page).getByRole("button", { name: "Void invoice" }),
  ).toHaveCount(0);
  await expectGoodLayout(page, "invoice-paid");

  // Sending the report again is said plainly: email is off here.
  await main(page)
    .getByRole("button", { name: "Send the report again" })
    .click();
  await expect(
    seen(page, /^Email and texts are switched off, so nothing was sent/),
  ).toBeVisible();

  // The job card follows: paid, and the report sent.
  await main(page)
    .getByRole("link", { name: `Job ${number}`, exact: true })
    .click();
  await expect(seen(page, "Paid by check").first()).toBeVisible();
  await expect(
    seen(page, "Emailed when the invoice was paid in full"),
  ).toBeVisible();
  await page.getByRole("link", { name: /^Diary/ }).click();
  await expect(
    seen(
      page,
      "Invoice paid in full: service report released to the customer.",
    ).first(),
  ).toBeVisible();
});

test("an invoice is voided, made again, changed and sent", async ({ page }) => {
  await logInAs(page, "drashya@example.com");
  // Job 14, Sunrise Cafe: whatever invoice it is on now.
  const before = await invoiceOf(page, 14);
  await page.goto(`/invoices/${before.id}`);
  await expect(
    page.getByRole("heading", { name: `Invoice ${before.label}` }),
  ).toBeVisible();
  await main(page).getByRole("button", { name: "Void invoice" }).click();
  await dialog(page).getByRole("button", { name: "Void invoice" }).click();
  await expect(dialog(page).getByText("Say why it is voided.")).toBeVisible();
  await dialog(page)
    .getByRole("textbox", { name: "Why it is voided" })
    .fill("The price was for the wrong trap");
  await dialog(page).getByRole("button", { name: "Void invoice" }).click();
  await expect(
    seen(page, /by Drashya.*: The price was for the wrong trap\./),
  ).toBeVisible();
  await expectGoodLayout(page, "invoice-void");

  // The job goes on a new invoice.
  await page.goto("/invoices");
  await main(page).getByRole("link", { name: "New invoice" }).click();
  await expect(
    page.getByRole("heading", { name: "New invoice" }),
  ).toBeVisible();
  await main(page)
    .getByLabel("Customer")
    .selectOption({ label: "Sunrise Cafe" });
  await main(page)
    .getByRole("checkbox", { name: /^Job 14, Sunrise Cafe/ })
    .check();
  await expectGoodLayout(page, "invoice-new");
  await main(page).getByRole("button", { name: "Make draft invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}$/);
  await expect(seen(page, "Draft: check it, then send it.")).toBeVisible();
  const after = await invoiceOf(page, 14);
  expect(after.id).not.toBe(before.id);

  // A discount line before it goes out.
  await main(page).getByRole("button", { name: "Change lines" }).click();
  const form = dialog(page);
  await form
    .getByLabel("Add item from price list")
    .selectOption("Something else, typed by hand");
  await box(form, "Item, line 2").fill("Loyalty discount");
  await box(form, "Price in dollars, line 2").fill("-20");
  await expectGoodLayout(page, "invoice-change");
  await form.getByRole("button", { name: "Save invoice" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(seen(page, "Loyalty discount")).toBeVisible();

  await main(page).getByRole("button", { name: "Send invoice" }).click();
  await dialog(page).getByRole("button", { name: "Send invoice" }).click();
  await expect(
    dialog(page).getByText(
      /^Email and texts are switched off, so nothing was sent/,
    ),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Close" }).click();
  // Cash on delivery: due the day it is sent.
  await expect(seen(page, "Due today").first()).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Send reminder" }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Change lines" }),
  ).toHaveCount(0);
});
