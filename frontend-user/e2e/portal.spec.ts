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
 * Module 8: Maria Lopez of Coastal Kitchens in the customer portal. Her
 * restaurants with their next visit, what she has to do, her documents (a
 * held report is no link), a service request, an offered time, and her
 * invoices. The sample invoice INV-0116 stays unpaid: other specs need it.
 */

const MARIA = "maria@example.com";

/** Text on the page on screen: Next keeps the previous page, hidden. */
const seen = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true });

/** The card with this heading. */
const card = (page: Page, heading: string) =>
  page
    .locator(".card:visible")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

type Overview = { locations: { id: string; name: string }[] };

async function marias(page: Page, place: string): Promise<string> {
  const answer = await page.request.get(`${USER_SITE}/api/v1/portal/overview`);
  expect(answer.ok()).toBe(true);
  const { locations } = (await answer.json()) as Overview;
  const found = locations.find((row) => row.name === place);
  if (!found) throw new Error(`Maria has no ${place}.`);
  return found.id;
}

/** The office offers Maria two times for a new visit at Bayside Grill. */
async function offerTimes(page: Page) {
  const locationId = await marias(page, "Bayside Grill");
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const office = (path: string) => `${OFFICE_SITE}/api/v1${path}`;
  const made = await page.request.post(office("/jobs"), {
    data: { locationId },
  });
  expect(made.status(), await made.text()).toBe(201);
  const { job } = (await made.json()) as { job: { id: string } };
  const order = await page.request.post(
    office(`/jobs/${job.id}/make-work-order`),
  );
  expect(order.status()).toBe(204);
  const { staff } = (await (
    await page.request.get(office("/staff"))
  ).json()) as {
    staff: { id: string; name: string }[];
  };
  const luis = staff.find((person) => person.name === "Luis Ramos");
  // Early mornings on days far ahead: clear of the other specs' visits.
  const day = () =>
    new Date(Date.now() + (30 + Math.floor(Math.random() * 300)) * 864e5)
      .toISOString()
      .slice(0, 10);
  const offered = await page.request.post(
    office(`/jobs/${job.id}/time-offers`),
    {
      data: {
        options: [
          { technicianId: luis?.id, date: day(), time: "06:00" },
          { technicianId: luis?.id, date: day(), time: "06:30" },
        ],
      },
    },
  );
  expect(offered.status(), await offered.text()).toBe(200);
}

test.beforeEach(async ({ page }) => {
  await logInAs(page, MARIA);
});

test("shows Maria her restaurants, what to do and her documents", async ({
  page,
}) => {
  await page.goto("/portal");
  await expect(
    page.getByRole("heading", { name: "Your locations" }),
  ).toBeVisible();
  await expect(card(page, "Palm Diner")).toContainText("Visit today");
  await expect(card(page, "Palm Diner")).toContainText("Luis is on site now.");
  await expect(card(page, "Harbor Tacos")).toContainText("Overdue");
  await expect(card(page, "Harbor Tacos")).toContainText(
    /Fort Myers\. Cleaned every month\.\s*Due since \d{1,2} \w{3} \d{4}/,
  );

  const todo = card(page, "To do");
  await expect(todo).toContainText(/Harbor Tacos cleaning is \d+ days overdue/);
  await expect(todo).toContainText(
    /Invoice INV-0116, \$395\.00, due in \d+ days/,
  );
  await expect(todo).toContainText("Quote for Harbor Tacos, $220.00");
  await expect(todo.getByRole("link", { name: "Pay now" })).toHaveAttribute(
    "href",
    /^\/api\/v1\/portal\/invoices\/[\w-]+\/open$/,
  );

  // A held report is not a link; a released one and its manifest download.
  const history = card(page, "Service history and documents");
  const held = history.getByRole("row").filter({ hasText: "335" });
  await expect(held).toContainText("Report after payment");
  await expect(held.getByRole("link", { name: "Service report" })).toHaveCount(
    0,
  );
  await expect(held.getByRole("link", { name: "Manifest" })).toHaveCount(0);
  const done = history
    .getByRole("row")
    // By text: on a phone the cell's name also holds its column, "Gallons".
    .filter({ has: page.getByText("88", { exact: true }) });
  for (const [name, file] of [
    ["Service report", "Service report, job 11.pdf"],
    ["Manifest", "Manifest M-1023.pdf"],
  ]) {
    const download = page.waitForEvent("download");
    await done.getByRole("link", { name }).click();
    expect((await download).suggestedFilename()).toBe(file);
  }
  await expect(card(page, "Your requests")).toContainText(
    "There is a grease smell by the back door",
  );
  await expectGoodLayout(page, "portal");
});

test("asks for a service, and an overdue restaurant asks for a visit", async ({
  page,
}) => {
  await page.goto("/portal");
  await card(page, "To do")
    .getByRole("link", { name: "Ask for a visit" })
    .click();
  await expect(page).toHaveURL(/\/portal\/request\?location=/);
  await expect(page.getByLabel("Location")).toHaveValue(
    await marias(page, "Harbor Tacos"),
  );

  await page.getByRole("button", { name: "Send request" }).click();
  await expect(seen(page, "Say what you need.")).toBeVisible();
  await page.getByLabel("Location").selectOption({
    label: "Palm Diner, Lehigh Acres",
  });
  const note = unique("The trap drains slowly");
  await page.getByLabel("What do you need?").fill(note);
  await page.getByRole("radio", { name: "Mornings" }).check();
  await page.getByRole("checkbox", { name: /It is urgent/ }).check();
  await expectGoodLayout(page, "portal-request");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(
    seen(page, "Your request for Palm Diner is with the office."),
  ).toBeVisible();

  await page.getByRole("link", { name: "Back to your locations" }).click();
  const requests = card(page, "Your requests");
  const row = requests.locator(".rule-top").filter({ hasText: note });
  await expect(row).toContainText("Palm Diner, urgent");
  await expect(row).toContainText("With the office");
});

test("chooses one of the times the office offered", async ({ page }) => {
  await offerTimes(page);
  await page.goto("/portal");
  const line = card(page, "To do")
    .locator(".spread")
    .filter({ hasText: "Bayside Grill cleaning: 2 times to choose from" });
  await line.getByRole("button", { name: "Choose a time" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Choose a time for Bayside Grill",
  });
  const times = dialog.getByRole("button", { name: /With Luis/ });
  await expect(times).toHaveCount(2);
  await times.nth(1).click();
  const label =
    (await times.nth(1).locator(".fw-semibold").textContent()) ?? "";
  await expectGoodLayout(page, "portal-times");
  await dialog.getByRole("button", { name: "Book this time" }).click();
  await expect(dialog).toContainText(`Booked for ${label}.`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card(page, "Bayside Grill")).toContainText("Booked");
  await expect(
    card(page, "To do").filter({ hasText: "Bayside Grill cleaning:" }),
  ).toHaveCount(0);
});

test("lists the invoices, and Pay now opens the invoice", async ({ page }) => {
  await page.goto("/portal");
  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  await expect(seen(page, "$395.00 due on 1 invoice.")).toBeVisible();
  const open = page
    .locator(".list-row:visible")
    .filter({ hasText: "INV-0116" });
  await expect(open).toContainText("Bayside Grill");
  await expect(open).toContainText(/Due in \d+ days/);
  const paid = page
    .locator(".list-row:visible")
    .filter({ hasText: "INV-0111" });
  await expect(paid).toContainText("Paid by check");
  await expect(paid.getByRole("link", { name: "Pay now" })).toHaveCount(0);
  await expectGoodLayout(page, "portal-invoices");

  const download = page.waitForEvent("download");
  await open.getByRole("link", { name: "PDF" }).click();
  expect((await download).suggestedFilename()).toBe("Invoice INV-0116.pdf");
  await open.getByRole("link", { name: "Pay now" }).click();
  await expect(page).toHaveURL(/\/pay\/[\w-]+$/);
  await expect(
    page.getByRole("heading", { name: "Invoice INV-0116" }),
  ).toBeVisible();
});

test("is closed to a technician", async ({ page }) => {
  await page.context().clearCookies();
  await logInAs(page, "luis@example.com");
  await page.goto("/portal");
  await expect(
    page.getByRole("heading", { name: "This page does not exist" }),
  ).toBeVisible();
});
