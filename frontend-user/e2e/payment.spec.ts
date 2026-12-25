import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  OFFICE_SITE,
  test,
  unique,
  USER_SITE,
} from "./helpers";

/*
 * Module 7 on the phone: "Take payment" completes the job and opens the
 * payment screen; a payment in full releases the report; Skip sends the
 * invoice. The customer's link shows the invoice, then the receipt.
 */

/** A tiny real picture, as the camera would give it. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

/** Text on the page on screen: Next keeps the previous page, hidden. */
const seen = (
  page: Page,
  text: string | RegExp,
  options?: { exact?: boolean },
) => page.getByText(text, options).filter({ visible: true });

const office = (path: string) => `${OFFICE_SITE}/api/v1${path}`;
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(
    new Date(),
  );

async function call(
  page: Page,
  method: "post" | "put",
  url: string,
  data: object | Buffer,
) {
  const answer = Buffer.isBuffer(data)
    ? await page.request[method](url, {
        data,
        headers: { "content-type": "image/png" },
      })
    : await page.request[method](url, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

/** The office books a new restaurant for Luis, weeks ahead in the evening. */
async function jobForLuis(page: Page) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const name = unique("Pelican Grill");
  const { locationId } = await call(page, "post", office("/customers"), {
    name,
    documentsEmail: "ann@pelican.example",
    billingPhone: "239-555-0150",
    location: {
      name,
      address: "14 Gulf Dr",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 50 }],
    },
  });
  const { job } = await call(page, "post", office("/jobs"), { locationId });
  const jobId = (job as { id: string }).id;
  await call(page, "post", office(`/jobs/${jobId}/make-work-order`), {});
  const staff = (await (await page.request.get(office("/staff"))).json()) as {
    staff: { id: string; name: string }[];
  };
  const luis = staff.staff.find((person) => person.name === "Luis Ramos");
  for (let tries = 0; tries < 20; tries++) {
    const day = new Date(
      Date.now() + (30 + Math.floor(Math.random() * 300)) * 864e5,
    );
    const answer = await page.request.post(office("/bookings"), {
      data: {
        jobId,
        technicianId: luis?.id,
        date: day.toISOString().slice(0, 10),
        time: "19:30",
      },
    });
    if (answer.ok()) break;
    expect(answer.status(), await answer.text()).toBe(409);
  }
  await page.context().clearCookies();
  return { jobId, name };
}

type Question = {
  id: string;
  key: string | null;
  type: string;
  choices: string[];
};

/** Luis starts, answers every question and both sign, all through the API. */
async function readyToSign(page: Page, jobId: string) {
  await logInAs(page, "luis@example.com");
  const tech = (path: string) =>
    `${USER_SITE}/api/v1/tech/jobs/${jobId}${path}`;
  await call(page, "post", tech("/start"), {});
  const report = (await (await page.request.get(tech("/report"))).json()) as {
    questions: Question[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === "trap_1_gallons") value = 40;
    else if (question.key === "traps_2_8_gallons") value = null;
    else if (question.key === "trap_condition") value = "Good.";
    else if (question.key === "customer_name") value = "Ann Bell";
    else if (question.key === "service_result") value = "Completed";
    else if (question.type === "date") value = today();
    else if (question.type === "text") value = "Luis Ramos";
    else if (question.type === "long_text") value = "All good.";
    else if (question.type === "number") value = 4;
    else if (question.type === "multiple_choice") value = question.choices;
    else if (question.type === "single_choice") value = question.choices[0];
    else if (question.type === "photo") {
      const answer = await page.request.post(
        tech(`/photos?questionId=${question.id}`),
        { data: PNG, headers: { "content-type": "image/png" } },
      );
      expect(answer.status(), await answer.text()).toBe(201);
    }
    if (value === null) continue;
    await call(page, "put", tech(`/report/answers/${question.id}`), { value });
  }
  for (const stage of ["before", "after"]) {
    await call(page, "put", tech(`/damage-notes/${stage}`), {
      damageSeen: false,
    });
  }
  await call(page, "put", tech("/signatures/hauler?name=Luis%20Ramos"), PNG);
  await call(page, "put", tech("/signatures/customer?name=Ann%20Bell"), PNG);
}

/** On the Sign screen: open for business, then "Take payment". */
async function takePayment(page: Page, jobId: string) {
  await page.goto(`/tech/jobs/${jobId}/sign`);
  await expect(
    page.getByRole("heading", { name: "Sign and complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Yes, open" }).click();
  await expect(
    page.getByRole("button", { name: "Take payment" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Take payment" }).click();
  await expect(
    page.getByRole("heading", { name: "Take payment" }),
  ).toBeVisible();
}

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
