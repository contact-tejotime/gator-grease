import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const box = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The editor says so once the last change is stored. */
const saved = (page: Page) =>
  expect(page.locator(".save-state:visible")).toContainText("Saved by itself");

test.beforeEach(({ page }) => logInAs(page, "drashya@example.com"));

test("the list: tabs, filters, a saved view and the export", async ({
  page,
}) => {
  await page.goto("/jobs");
  await expect(title(page)).toHaveText("Jobs");
  await expectGoodLayout(page, "jobs");
  await page.getByRole("link", { name: /^Quotes/ }).click();
  await expect(page).toHaveURL(/view=quotes/);
  await expect(page.getByRole("table")).toContainText("Quote sent");
  await expect(page.getByRole("table")).not.toContainText("Work order");
  await page.getByLabel("Date:").selectOption("all");
  await expect(page).toHaveURL(/period=all/);

  await button(page, "Save this view").click();
  const name = unique("Open quotes");
  await box(page, "Name of the view").fill(name);
  await expectGoodLayout(page, "jobs-save-view");
  await button(page, "Save").click();
  await expect(page.getByRole("link", { name })).toBeVisible();
  await button(page, "Remove this view").click();
  await expect(page.getByRole("link", { name })).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export" }).click();
  expect((await download).suggestedFilename()).toBe("jobs.csv");
});

test("a draft for a new customer saves itself and becomes a quote", async ({
  page,
}) => {
  const name = unique("Osprey Kitchen");
  await page.goto("/jobs");
  await page.getByRole("link", { name: "New job" }).last().click();
  await expect(title(page)).toHaveText("New job");
  await button(page, "New customer").click();
  await box(page, "Customer").fill(name);
  await box(page, "Contact").fill("Ana Cruz");
  await box(page, "Mobile").fill("239-555-0142");
  await box(page, "Email").fill("ana@osprey.example");
  await box(page, "Service address").fill("5 Harbor Way");
  await box(page, "City").fill("Naples");
  await box(page, "County").fill("Collier");
  await button(page, "Save and go on").click();
  await expect(page.getByText("Enter the size in gallons.")).toBeVisible();
  await expectGoodLayout(page, "job-new-customer");
  await box(page, "Size in gallons").fill("100");
  await button(page, "Save and go on").click();

  await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}$/);
  await expect(title(page)).toContainText("Draft");
  // Picked by trap size.
  await expect(box(page, "Price in dollars, line 1")).toHaveValue("220");
  await button(page, "Every month").click();
  await button(page, "Emergency").click();
  await expect(box(page, "Price in dollars, line 2")).toHaveValue("100");
  await expect(
    page.getByRole("row", { name: /Total each visit/ }),
  ).toContainText("$320.00");
  await button(page, "Standard").click();
  await expect(box(page, "Price in dollars, line 2")).toHaveCount(0);

  await page
    .getByLabel("Add item from price list")
    .selectOption("Something else, typed by hand");
  await box(page, "Item, line 2").fill("Loyalty discount");
  await box(page, "Price in dollars, line 2").fill("-50");
  await box(page, "Purchase order").fill("PO-77");
  await expect(
    page.getByRole("row", { name: /Total each visit/ }),
  ).toContainText("$170.00");
  await saved(page);
  await expectGoodLayout(page, "job-draft");

  // Everything is still there after a reload.
  await page.reload();
  await expect(box(page, "Item, line 2")).toHaveValue("Loyalty discount");
  await expect(box(page, "Purchase order")).toHaveValue("PO-77");
  await expect(button(page, "Every month")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // The last words are saved too when Send follows right away.
  await box(page, "Description").fill("Monthly trap cleaning");
  await button(page, "Send quote to customer").first().click();
  await expect(title(page)).toContainText("Monthly trap cleaning");
  await expect(title(page)).toContainText("Quote sent");
  await expect(page.getByText("Waiting for Ana Cruz")).toBeVisible();
  await expectGoodLayout(page, "job-quote");

  await button(page, "Get the quote link").click();
  await expect(box(page, "Quote link")).toHaveValue(/\/quote\/.{20,}/);
  await button(page, "Accepted by phone").click();
  await expect(title(page)).toContainText("Work order");
});

test("a new job lists every customer, and one without a location gets it first", async ({
  page,
}) => {
  const name = unique("Listed Hotel");
  await page.goto("/customers/new");
  await box(page, "Customer name").fill(name);
  await button(page, "Save customer").click();
  await expect(
    page.getByRole("heading", { name: "New location" }),
  ).toBeVisible();

  await page.goto("/jobs/new");
  // Nothing is typed, and the customers are there already.
  await expect(page.getByRole("button", { name: /Tiki Hut/ })).toBeVisible();
  const hotel = page.getByRole("link", { name: new RegExp(name) });
  await expect(hotel).toBeVisible();
  await expectGoodLayout(page, "job-new-list");

  const find = page.getByRole("searchbox", { name: "Find the location" });
  await find.fill("no such place");
  await expect(page.getByText(/^No customer or location found/)).toBeVisible();
  await find.fill(name);
  await expect(page.getByRole("button", { name: /Tiki Hut/ })).toBeHidden();
  await hotel.click();

  await box(page, "Location name").fill("Main kitchen");
  await box(page, "Street and number").fill("12 Egret Ln");
  await box(page, "City").fill("Naples");
  await box(page, "County").fill("Collier");
  await box(page, "Size in gallons").fill("100");
  await button(page, "Save and go on to the job").click();
  await page.getByRole("button", { name: /Main kitchen/ }).click();
  await expect(title(page)).toContainText("Draft");
});

test("a second new job can be started without a reload", async ({ page }) => {
  const newJob = page.locator(".topbar").getByRole("link", { name: "New job" });
  const place = page.getByRole("button", { name: /Tiki Hut/ });
  const draft = /\/jobs\/[0-9a-f-]{36}$/;
  await page.goto("/jobs/new");
  await place.click();
  await expect(page).toHaveURL(draft);
  const first = page.url();

  // Next.js kept the list from before: it must not still be locked.
  await newJob.click();
  await expect(page).toHaveURL(/\/jobs\/new$/);
  await expect(place).toBeEnabled();
  await place.click();
  await expect(page).toHaveURL(draft);
  expect(page.url()).not.toBe(first);
});

test("the job card: price, note, document, message and cancel", async ({
  page,
}) => {
  await page.goto("/jobs/new");
  await page.getByRole("searchbox", { name: "Find the location" }).fill("Tiki");
  await expectGoodLayout(page, "job-new");
  await page.getByRole("button", { name: /Tiki Hut/ }).click();
  await expect(title(page)).toContainText("Draft");
  await page.getByRole("radio", { name: /Work order/ }).check({ force: true });
  await button(page, "Make work order").first().click();
  await expect(title(page)).toContainText("Work order");
  await expectGoodLayout(page, "job-card");

  await button(page, "Change price").click();
  await box(page, "Quantity, line 1").fill("2");
  await expectGoodLayout(page, "job-price");
  await button(page, "Save price").click();
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText(
    "$440.00",
  );

  await button(page, "Text").click();
  await box(page, "Message").fill("We are ten minutes late.");
  await button(page, "Send").click();
  await expect(page.getByText(/We are ten minutes late/)).toBeVisible();
  // Texts are switched off here, and the diary is honest about it.
  await expect(page.getByText("Not sent, switched off").first()).toBeVisible();

  await page.getByRole("link", { name: /^Diary/ }).click();
  // The overview has a note box too: wait until it has left the screen.
  await expect(
    page.getByRole("heading", { name: "What this job must produce" }),
  ).toBeHidden();
  await box(page, "Add a note").fill("Ask for Sam at the back door.");
  await button(page, "Add note").click();
  await expect(page.getByText("Ask for Sam at the back door.")).toBeVisible();
  await expect(box(page, "Add a note")).toHaveValue("");
  await expectGoodLayout(page, "job-diary");

  await page.getByRole("link", { name: /^Documents/ }).click();
  await page.getByLabel("Add document").setInputFiles({
    name: "gate plan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  });
  await expect(page.getByRole("link", { name: "gate plan.pdf" })).toBeVisible();

  await page.getByLabel("More", { exact: true }).selectOption("cancel");
  await box(page, "Reason, if you like").fill("Closed for the season");
  await button(page, "Cancel the job").click();
  await expect(title(page)).toContainText("Cancelled");
  await expect(page.getByText("Closed for the season").first()).toBeVisible();
  await expect(button(page, "Edit")).toHaveCount(0);
});

test("an admin changes prices, templates and company settings", async ({
  page,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings?tab=prices");
  await expect(page.getByRole("heading", { name: "Price list" })).toBeVisible();
  await expectGoodLayout(page, "settings-prices");
  await button(page, "Add price").click();
  const item = unique("Line jetting");
  await box(page, "What the customer reads").fill(item);
  await box(page, "Code").fill(item.slice(-6));
  await box(page, "Price in dollars").fill("145.50");
  await button(page, "Save").click();
  await expect(page.getByRole("row", { name: item })).toContainText("$145.50");
  await button(page, `Edit ${item}`).click();
  await button(page, "Remove").click();
  await expect(page.getByRole("row", { name: item })).toHaveCount(0);

  await page.goto("/settings?tab=templates");
  await button(page, "Add template").click();
  const template = unique("Site survey");
  await box(page, "Name").fill(template);
  await box(page, "Description on the quote").fill("Survey");
  await expectGoodLayout(page, "settings-template");
  await button(page, "Save").click();
  await expect(page.getByText(template)).toBeVisible();
  await button(page, `Edit ${template}`).click();
  await button(page, "Remove").click();
  await expect(page.getByText(template)).toHaveCount(0);

  await page.goto("/settings?tab=company");
  // The sample company has placeholders where the client's details go.
  await box(page, "Email").fill("office@gatorgrease.example");
  await box(page, "Hauler license number").fill("GW-1001");
  await button(page, "Save").first().click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectGoodLayout(page, "settings-company");
});
