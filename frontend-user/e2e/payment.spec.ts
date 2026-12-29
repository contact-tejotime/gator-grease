import { expect } from "@playwright/test";
import { expectGoodLayout, logInAs, OFFICE_SITE, test } from "./helpers";
import {
  call,
  jobForLuis,
  office,
  readyToSign,
  seen,
  takePayment,
  today,
} from "./visit";

/*
 * Module 7 on the phone: "Take payment" completes the job and opens the
 * payment screen; a payment in full releases the report; Skip sends the
 * invoice. The customer's link shows the invoice, then the receipt.
 */

test("Luis takes cash on site and the report is released", async ({ page }) => {
  const { jobId, name } = await jobForLuis(page);
  await readyToSign(page, jobId);
  await takePayment(page, jobId);
  await expect(seen(page, `${name}, job`)).toBeVisible();
  await expect(seen(page, "Balance due")).toBeVisible();
  await expectGoodLayout(page, "tech-pay");

  await page.getByRole("button", { name: /^Record \$/ }).click();
  await expect(seen(page, "Choose how the customer paid.")).toBeVisible();
  await page.getByRole("radio", { name: "Check" }).check();
  await page.getByRole("button", { name: /^Record \$/ }).click();
  await expect(seen(page, "Type the check number.")).toBeVisible();
  await page.getByRole("radio", { name: "Cash" }).check();
  await page.getByRole("button", { name: /^Record \$/ }).click();

  await expect(seen(page, "Paid in full", { exact: true })).toBeVisible();
  await expect(
    seen(page, /^Email and texts are switched off, so nothing was sent/),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-paid");
  await page.getByRole("link", { name: "Done" }).click();
  await expect(
    page.getByRole("heading", { name: "Job complete" }),
  ).toBeVisible();
  await expect(seen(page, /^Invoice INV-\d{4} is paid\.$/)).toBeVisible();

  // The office sees it paid in cash, with the report released.
  await page.context().clearCookies();
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const record = (await (
    await page.request.get(office(`/jobs/${jobId}`))
  ).json()) as {
    stage: string;
    invoice: { stateText: string };
    report: { status: string };
  };
  expect(record.stage).toBe("report_sent");
  expect(record.invoice.stateText).toBe("Paid in cash");
  expect(record.report.status).toBe("sent");
});

test("Skip sends the invoice, and its link shows it", async ({ page }) => {
  const { jobId } = await jobForLuis(page);
  await readyToSign(page, jobId);
  await takePayment(page, jobId);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(
    page.getByRole("heading", { name: "Job complete" }),
  ).toBeVisible();
  await expect(
    seen(page, /^Invoice INV-\d{4} went to the customer\.$/),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-done-invoice");

  // The office sends the invoice again and opens the link it gets.
  await page.context().clearCookies();
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const record = (await (
    await page.request.get(office(`/jobs/${jobId}`))
  ).json()) as { invoice: { id: string; label: string; state: string } };
  expect(record.invoice.state).toBe("due");
  const { url } = (await call(
    page,
    "post",
    office(`/invoices/${record.invoice.id}/send`),
    { email: "ann@pelican.example", mobile: null },
  )) as { url: string };
  await page.context().clearCookies();
  await page.goto(new URL(url).pathname);
  await expect(
    page.getByRole("heading", { name: `Invoice ${record.invoice.label}` }),
  ).toBeVisible();
  await expect(seen(page, "Balance due")).toBeVisible();
  await expect(seen(page, "Your service report is ready")).toBeVisible();
  await expectGoodLayout(page, "invoice-link");
  const pdf = await page.request.get(
    (await page
      .getByRole("link", { name: "Download the invoice PDF" })
      .getAttribute("href")) ?? "",
  );
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  // Paid at the office: the same link becomes the receipt.
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await call(page, "post", office(`/invoices/${record.invoice.id}/payments`), {
    amountCents: 100,
    method: "check",
    paidOn: today(),
    reference: "5521",
    note: null,
  });
  const balance = (await (
    await page.request.get(office(`/invoices/${record.invoice.id}`))
  ).json()) as { invoice: { balanceCents: number } };
  await call(page, "post", office(`/invoices/${record.invoice.id}/payments`), {
    amountCents: balance.invoice.balanceCents,
    method: "bank_transfer",
    paidOn: today(),
    reference: null,
    note: null,
  });
  await page.context().clearCookies();
  await page.goto(new URL(url).pathname);
  await expect(page).toHaveURL(/\/paid$/);
  await expect(
    page.getByRole("heading", { name: "Payment received" }),
  ).toBeVisible();
  await expect(seen(page, "Paid by bank transfer")).toBeVisible();
  await expect(seen(page, "Your service report is released")).toBeVisible();
  await expectGoodLayout(page, "invoice-paid");
  const report = await page.request.get(
    (await page
      .getByRole("link", { name: "Download service report" })
      .getAttribute("href")) ?? "",
  );
  expect(report.headers()["content-type"]).toContain("application/pdf");
});

test("a wrong invoice link says so", async ({ page }) => {
  await page.goto("/pay/this-is-not-a-real-invoice-link-000");
  await expect(
    page.getByRole("heading", { name: "This link does not work anymore" }),
  ).toBeVisible();
});
