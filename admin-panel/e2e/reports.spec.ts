import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test } from "./helpers";

/*
 * Module 9: the reports. The phone run of the other files changes the
 * sample, so the figures are checked against what the API says now.
 * INV-0116 stays unpaid in every run.
 */

const main = (page: Page) => page.locator("main:visible");
const region = (page: Page, name: string | RegExp) =>
  main(page).getByRole("region", { name });
const tabs = (page: Page) =>
  main(page).getByRole("navigation", { name: "Reports" });
/** A number tile, by the words over it. */
const tile = (page: Page, label: string) =>
  main(page)
    .locator(".stat")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("b");
const seen = (page: Page, text: string | RegExp) =>
  main(page).getByText(text).filter({ visible: true });

const wholeMoney = (cents: number) =>
  `$${Math.round(cents / 100).toLocaleString("en-US")}`;
const number = (value: number) => value.toLocaleString("en-US");

async function read<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.ok()).toBe(true);
  return (await answer.json()) as T;
}

/** The first and last day of the month of a day. */
function monthOf(today: string) {
  const [year = 0, month = 0] = today.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${today.slice(0, 7)}-01`,
    to: `${today.slice(0, 7)}-${last}`,
  };
}

/** Clicks a "Download CSV" link and reads the file it gives. */
async function download(page: Page, scope: Locator) {
  const waiting = page.waitForEvent("download");
  await scope.getByRole("link", { name: "Download CSV" }).click();
  const file = await waiting;
  const text = await readFile(await file.path(), "utf8");
  return {
    name: file.suggestedFilename(),
    lines: text.trimEnd().split("\r\n"),
  };
}

type Revenue = {
  today: string;
  totals: { subtotalCents: number; owedCents: number };
  customers: { customer: string }[];
  chart: unknown[];
};

test("revenue by customer: this month, its chart and its file", async ({
  page,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Reports", level: 1 }),
  ).toBeVisible();
  await expect(
    tabs(page).getByRole("link", { name: "Revenue" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    main(page).getByRole("link", { name: "This month" }),
  ).toHaveAttribute("aria-current", "true");

  const { today } = await read<Revenue>(page, "/reports/revenue");
  const month = monthOf(today);
  const report = await read<Revenue>(
    page,
    `/reports/revenue?from=${month.from}&to=${month.to}`,
  );
  await expect(tile(page, "Revenue before tax")).toHaveText(
    wholeMoney(report.totals.subtotalCents),
  );
  await expect(tile(page, "Still owed")).toHaveText(
    wholeMoney(report.totals.owedCents),
  );
  const table = region(page, "By customer");
  await expect(table.locator("tbody tr")).toHaveCount(report.customers.length);

  // A column for each day of the month. The arrow keys move along them and
  // the one in focus shows its value.
  const chart = main(page).getByRole("group", {
    name: /^Revenue before tax, by day\./,
  });
  const columns = chart.getByRole("img");
  await expect(columns).toHaveCount(report.chart.length);
  await columns.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(columns.nth(1)).toBeFocused();
  await expect(columns.nth(1).locator(".chart__tip")).toBeVisible();
  await page.keyboard.press("End");
  await expect(columns.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(columns.first()).toBeFocused();
  // The same figures as a table.
  await main(page).getByText("Show the figures as a table").click();
  await expect(
    main(page).locator(".chart__table tbody tr").filter({ visible: true }),
  ).toHaveCount(report.chart.length);
  await expectGoodLayout(page, "reports-revenue");

  // The file has a line for each customer, after the headings.
  const file = await download(page, table);
  expect(file.name).toBe(
    `revenue-by-customer-${month.from}-to-${month.to}.csv`,
  );
  expect(file.lines[0]).toBe(
    "\uFEFFCustomer,Invoices,Jobs,Before tax,Tax,Total,Paid,Owed",
  );
  expect(file.lines).toHaveLength(report.customers.length + 1);
});

test("gallons, technicians and unpaid invoices keep the days chosen", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/reports?report=gallons&range=all");
  const gallons = await read<{
    totals: { collectedGallons: number; loads: number };
    loads: { label: string }[];
  }>(page, "/reports/gallons");
  await expect(tile(page, "Gallons collected")).toHaveText(
    number(gallons.totals.collectedGallons),
  );
  const runs = region(page, "Disposal runs");
  await expect(runs.locator("tbody tr")).toHaveCount(gallons.loads.length);
  for (const load of gallons.loads) {
    await expect(runs.getByRole("link", { name: load.label })).toBeVisible();
  }
  await expect(
    main(page).getByRole("group", { name: /^Gallons collected, by / }),
  ).toBeVisible();
  await expectGoodLayout(page, "reports-gallons");
  const runsFile = await download(page, runs);
  expect(runsFile.name).toBe("gallons-and-disposal.csv");
  expect(runsFile.lines).toHaveLength(gallons.loads.length + 1);

  await tabs(page).getByRole("link", { name: "Technicians" }).click();
  await expect(page).toHaveURL("/reports?report=technicians&range=all");
  const people = await read<{ technicians: { name: string }[] }>(
    page,
    "/reports/technicians",
  );
  const table = region(page, "By technician");
  await expect(table.locator("tbody tr")).toHaveCount(
    people.technicians.length,
  );
  await expect(table.getByText("Luis Ramos", { exact: true })).toBeVisible();
  await expectGoodLayout(page, "reports-technicians");
  const peopleFile = await download(page, table);
  expect(peopleFile.name).toBe("technician-jobs-and-hours.csv");

  await tabs(page).getByRole("link", { name: "Unpaid" }).click();
  await expect(page).toHaveURL("/reports?report=receivables&range=all");
  const unpaid = await read<{
    aging: { age: string; cents: number }[];
    invoices: { label: string }[];
  }>(page, "/reports/receivables");
  await expect(tile(page, "Not due yet")).toHaveText(
    wholeMoney(unpaid.aging[0]?.cents ?? 0),
  );
  const owed = region(page, /^\d+ invoices? unpaid, /);
  await expect(owed.locator("tbody tr")).toHaveCount(unpaid.invoices.length);
  await expect(owed.getByRole("link", { name: "INV-0116" })).toBeVisible();
  await expectGoodLayout(page, "reports-unpaid");
  const owedFile = await download(page, owed);
  expect(owedFile.name).toBe("unpaid-invoices.csv");
  expect(owedFile.lines).toHaveLength(unpaid.invoices.length + 1);
});

test("any days: typed in, the other way round, or not a day", async ({
  page,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/reports");
  const form = main(page).getByRole("form", { name: "Any days" });
  await form.getByLabel("First day").fill("2026-11-01");
  await form.getByLabel("Last day").fill("2026-11-30");
  await form.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL("/reports?from=2026-11-01&to=2026-11-30");
  await expect(
    seen(page, "1 Nov to 30 Nov 2026. Invoices sent in these days."),
  ).toBeVisible();
  await expect(main(page).locator(".segmented [aria-current]")).toHaveCount(0);
  await expectGoodLayout(page, "reports-days");

  // Another report keeps the days typed in.
  await tabs(page).getByRole("link", { name: "Gallons" }).click();
  await expect(page).toHaveURL(
    "/reports?report=gallons&from=2026-11-01&to=2026-11-30",
  );

  // A last day before the first is read the other way round.
  await page.goto("/reports?report=technicians&from=2026-11-30&to=2026-11-01");
  await expect(
    seen(page, "1 Nov to 30 Nov 2026. Visits done in these days."),
  ).toBeVisible();
  await expect(form.getByLabel("First day")).toHaveValue("2026-11-01");

  // A day that does not exist is left out, and the report opens as usual.
  await page.goto("/reports?from=2026-02-30&range=nothing");
  await expect(
    main(page).getByRole("link", { name: "This month" }),
  ).toHaveAttribute("aria-current", "true");
  await page.goto("/reports?report=toString");
  await expect(
    tabs(page).getByRole("link", { name: "Revenue" }),
  ).toHaveAttribute("aria-current", "page");
});
