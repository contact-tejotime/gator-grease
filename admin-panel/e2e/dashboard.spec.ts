import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test } from "./helpers";

/*
 * Module 9: the dashboard. The phone run of the other files changes the
 * sample, so the figures here are checked against what the API says now.
 */

const main = (page: Page) => page.locator("main:visible");
const region = (page: Page, name: string) =>
  main(page).getByRole("region", { name });
/** A number tile, by the words over it. */
const tile = (page: Page, label: string) =>
  main(page)
    .locator(".stat")
    .filter({ has: page.getByText(label, { exact: true }) });

const wholeMoney = (cents: number) =>
  `$${Math.round(cents / 100).toLocaleString("en-US")}`;

type Board = {
  jobs: { total: number };
  unpaid: { cents: number };
  revenue: { cents: number };
  gallons: { gallons: number; onTrucks: number };
  recurring: { yearlyCents: number };
  road: { truck: string }[];
  owed: { invoices: { id: string; label: string; customer: string }[] };
};

async function read<T>(page: Page, path: string): Promise<T> {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.ok()).toBe(true);
  return (await answer.json()) as T;
}

test("the dashboard: today, the money and what needs the office", async ({
  page,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Good (morning|afternoon|evening), Mitul$/,
  );
  const board = await read<Board>(page, "/dashboard");
  await expect(tile(page, "Jobs today").locator("b")).toHaveText(
    String(board.jobs.total),
  );
  await expect(tile(page, "Unpaid invoices").locator("b")).toHaveText(
    wholeMoney(board.unpaid.cents),
  );
  // One day of revenue and gallons says little: on Today they are the month's.
  await expect(tile(page, "Revenue this month").locator("b")).toHaveText(
    wholeMoney(board.revenue.cents),
  );
  await expect(tile(page, "Gallons this month").locator("b")).toHaveText(
    board.gallons.gallons.toLocaleString("en-US"),
  );
  await expect(tile(page, "Recurring value").locator("b")).toHaveText(
    wholeMoney(board.recurring.yearlyCents),
  );

  // What waits for the office, each with the way to it.
  const needs = region(page, "Needs you today");
  const { items } = await read<{ items: { kind: string }[] }>(
    page,
    "/dashboard/needs-you",
  );
  await expect(needs.locator(".list-row")).toHaveCount(items.length);
  if (items.some((item) => item.kind === "manifests_to_send")) {
    await expect(
      needs.getByRole("link", { name: "Review and send" }),
    ).toHaveAttribute("href", "/loads");
  }

  // Every truck on the road, and the invoices owed the longest.
  const road = region(page, "On the road now");
  for (const truck of board.road) {
    await expect(road).toContainText(truck.truck);
  }
  const owed = region(page, "Who owes you");
  for (const invoice of board.owed.invoices) {
    await expect(
      owed.getByRole("link", { name: `${invoice.customer}, ${invoice.label}` }),
    ).toHaveAttribute("href", `/invoices/${invoice.id}`);
  }
  await expect(region(page, "This week")).toBeVisible();

  // The side menu counts what waits on its pages.
  const counts = await read<Record<string, number>>(page, "/nav-counts");
  const menu = page.getByRole("navigation", { name: "Office" });
  if (counts.dispatch) {
    await expect(
      menu.getByRole("link", { name: `Dispatch ${counts.dispatch} waiting` }),
    ).toBeVisible();
  }
  if (counts.loads) {
    await expect(
      menu.getByRole("link", { name: `Truck loads ${counts.loads} waiting` }),
    ).toBeVisible();
  }
  await expectGoodLayout(page, "dashboard");

  // Another period changes the jobs, revenue and gallons.
  await main(page).getByRole("link", { name: "This week" }).click();
  await expect(page).toHaveURL("/?period=week");
  const week = await read<Board>(page, "/dashboard?period=week");
  await expect(tile(page, "Revenue this week").locator("b")).toHaveText(
    wholeMoney(week.revenue.cents),
  );
  await expect(tile(page, "Jobs this week").locator("b")).toHaveText(
    String(week.jobs.total),
  );
  await expectGoodLayout(page, "dashboard-week");
});

test("a reminder from the dashboard opens ready on the invoice", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com");
  const board = await read<Board>(page, "/dashboard");
  const invoice = board.owed.invoices[0];
  expect(invoice).toBeDefined();
  if (!invoice) return;

  await page.goto(`/invoices/${invoice.id}?remind=1`);
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: `Send reminder, ${invoice.label}` }),
  ).toBeVisible();
  // Closing it leaves the plain address, so a reload does not open it again.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(`/invoices/${invoice.id}`);
});

test("a technician has no dashboard figures", async ({ page }) => {
  await logInAs(page, "luis@example.com", "http://localhost:3101");
  const answer = await page.request.get(
    "http://localhost:3101/api/v1/dashboard",
  );
  expect(answer.status()).toBe(403);
});
