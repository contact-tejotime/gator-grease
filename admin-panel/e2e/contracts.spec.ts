import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** By role: a page that Next.js keeps hidden in the document does not count. */
const box = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

async function post(page: Page, path: string, data: object) {
  const answer = await page.request.post(`/api/v1${path}`, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json()) as Record<string, unknown>;
}

test.beforeEach(({ page }) => logInAs(page, "drashya@example.com"));

test("the contracts list, a new contract, and its life", async ({ page }) => {
  await page.goto("/contracts");
  await expect(page.getByRole("heading", { name: "Contracts" })).toBeVisible();
  await expect(
    page.getByText("Active contracts", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Bayside Grill" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Visits due by city" }),
  ).toBeVisible();
  await expectGoodLayout(page, "contracts");

  await page.getByRole("link", { name: /Not signed yet/ }).click();
  await expect(page.getByRole("link", { name: "Sunrise Cafe" })).toBeVisible();

  const name = unique("Osprey Kitchen");
  const { locationId } = await post(page, "/customers", {
    name,
    documentsEmail: "ana@osprey.example",
    location: {
      name,
      address: "3 Harbor Way",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 100 }],
    },
  });
  await page.goto(`/contracts/new?location=${locationId}`);
  await expect(
    page.getByRole("heading", { name: "New recurring job" }),
  ).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.getByText("12 visits a year")).toBeVisible();
  await page.getByLabel("How often").selectOption("every_2_months");
  await expect(page.getByText("6 visits a year")).toBeVisible();
  await page.getByLabel("Yearly increase, %").fill("4");
  await page.getByLabel("Technician").selectOption("Luis Ramos");
  await expectGoodLayout(page, "contract-new");
  await button(page, "Save contract").click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Not signed yet",
  );
  await expect(page.getByText("$220.00 per visit")).toBeVisible();
  await expect(page.getByText("With Luis Ramos.")).toBeVisible();
  await expectGoodLayout(page, "contract");

  // A flexible contract that starts today has its first work order already.
  await expect(page.getByRole("heading", { name: "Visits" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Job \d+$/ })).toBeVisible();

  // The page before stays in the document, hidden: look inside the window.
  await button(page, "Edit").click();
  await page.getByRole("dialog").getByLabel("Signed on").fill("2026-01-05");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Active");

  await button(page, "Change prices").click();
  await button(page, "Add a line").click();
  await page.getByLabel("Line 2").fill("Loyalty discount");
  await page.getByLabel("Each, $").last().fill("-20");
  await button(page, "Save prices").click();
  await expect(page.getByText("$200.00 per visit")).toBeVisible();

  await page.getByLabel("Signed agreement file").setInputFiles({
    name: "agreement.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  });
  await expect(page.getByRole("link", { name: "agreement.pdf" })).toBeVisible();

  await page.getByLabel("More").selectOption("Customer asks to cancel");
  await page.getByLabel("What the customer said").fill("Closing in March.");
  await button(page, "Note the request").click();
  await expect(page.getByText("The customer asked to cancel")).toBeVisible();
  await expect(page.getByText("Closing in March.")).toBeVisible();

  await page.getByLabel("More").selectOption("End the contract");
  await page.getByLabel("Why").fill("Closed for good.");
  await button(page, "End the contract").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ended");
  await expect(page.getByText("This contract ended")).toBeVisible();
});

test("a new place is added from the contract and comes back to it", async ({
  page,
}) => {
  await page.goto("/contracts/new");
  const find = page.getByRole("searchbox", { name: "Find the location" });
  // A whole address on one line finds the place it belongs to.
  await find.fill("1812 Del Prado Blvd, Cape Coral, FL");
  await expect(
    page.getByRole("button", { name: /^Gulf Pizza Cape Coral / }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add a new customer" }),
  ).toBeVisible();

  // A place that is not there yet is added as a customer, then back here.
  const name = unique("Heron Point Diner");
  await find.fill(`${name}, 77 Egret Ln, Naples`);
  await expect(page.getByText(/^Nothing found\./)).toBeVisible();
  await expectGoodLayout(page, "contract-new-nothing-found");
  await page.getByRole("link", { name: "Add a new customer" }).click();
  await expect(
    page.getByRole("heading", { name: "New customer" }),
  ).toBeVisible();
  await box(page, "Customer name").fill(name);
  await button(page, "Save customer").click();

  await expect(
    page.getByRole("heading", { name: "New location" }),
  ).toBeVisible();
  await box(page, "Location name").fill(name);
  await box(page, "Street and number").fill("77 Egret Ln");
  await box(page, "City").fill("Naples");
  await box(page, "County").fill("Collier County");
  await box(page, "Size in gallons").fill("100");
  await button(page, "Save and set up the contract").click();

  await expect(page).toHaveURL(/\/contracts\/new\?location=[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("heading", { name: "New recurring job" }),
  ).toBeVisible();
  await expect(
    page.getByText(name).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("12 visits a year")).toBeVisible();
});

test("the customer list knows who is on a contract", async ({ page }) => {
  await page.goto("/customers?view=on_contract");
  await expect(
    page.getByRole("link", { name: "Coastal Kitchens LLC" }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: /Every 3 months/ }).first(),
  ).toBeVisible();
  await expectGoodLayout(page, "customers-on-contract");
  await page.goto("/customers?view=overdue");
  await expect(
    page.getByRole("link", { name: "Coastal Kitchens LLC" }),
  ).toBeVisible();
  await expect(page.getByText(/Overdue, /).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Coral Cafe" })).toHaveCount(0);
});

test("a weekly work order books its next weeks by itself", async ({ page }) => {
  const name = unique("Weekly Diner");
  const { locationId } = await post(page, "/customers", {
    name,
    documentsEmail: "ana@weekly.example",
    location: {
      name,
      address: "8 Harbor Way",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 25 }],
    },
  });
  const { job } = await post(page, "/jobs", { locationId });
  const { id } = job as { id: string };
  await page.goto(`/jobs/${id}`);
  await button(page, "Every week").click();
  await page.getByRole("radio", { name: /Work order/ }).check({ force: true });
  await button(page, "Make work order").first().click();
  const contract = page.getByRole("link", { name: "Contract, every week" });
  await expect(contract).toBeVisible();

  const answer = await page.request.get(
    `/api/v1/dispatch/suggestions?jobId=${id}`,
  );
  const { options } = (await answer.json()) as {
    options: { technicianId: string; date: string; time: string }[];
  };
  const [slot] = options;
  if (!slot) throw new Error("No free time to book.");
  await post(page, "/bookings", {
    jobId: id,
    technicianId: slot.technicianId,
    date: slot.date,
    time: slot.time,
  });

  await contract.click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(page.getByText(/Fixed date at/)).toBeVisible();
  expect(
    await page.getByRole("link", { name: /^(Job )?\d+$/ }).count(),
  ).toBeGreaterThanOrEqual(5);
  await expectGoodLayout(page, "contract-weekly");

  // Two weeks on, the month shows the visit as booked.
  const later = new Date(Date.parse(slot.date) + 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  await page.goto(`/dispatch?day=${later}&view=month`);
  await expect(
    page.locator(`a.month__day[href*="${later}"]`).getByText(/booked/),
  ).toBeVisible();
  await expectGoodLayout(page, "dispatch-weekly");
});
