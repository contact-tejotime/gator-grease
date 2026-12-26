import { expect, type Locator, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  newEmail,
  test,
  unique,
  watchErrors,
} from "./helpers";

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

/** By role: a page that Next.js keeps hidden in the document does not count. */
const box = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

test.beforeEach(({ page }) => logInAs(page, "drashya@example.com"));

test("a customer with a location, traps and a photo", async ({ page }) => {
  const name = unique("Blue Heron Group");
  await page.goto("/customers");
  await expectGoodLayout(page, "customers");
  await page.getByRole("link", { name: "New customer" }).click();
  await expect(
    page.getByRole("heading", { name: "New customer" }),
  ).toBeVisible();

  await box(page, "Documents email").fill("not an email");
  await button(page, "Save customer").click();
  await expect(page.getByText("Enter the name of the customer.")).toBeVisible();
  await expect(box(page, "Customer name")).toBeFocused();
  await expectGoodLayout(page, "customer-new");

  await box(page, "Customer name").fill(name);
  await box(page, "Phone").fill("239-555-0100");
  await box(page, "Documents email").fill("ana@blueheron.example");
  await button(page, "Save customer").click();

  await expect(
    page.getByRole("heading", { name: "New location" }),
  ).toBeVisible();
  await box(page, "Location name").fill("Blue Heron Cafe");
  await box(page, "Street and number").fill("12 Gulf Rd");
  await box(page, "City").fill("Naples");
  await box(page, "County").fill("Collier County");
  await button(page, "Add a trap").click();
  await box(page, "Size in gallons").first().fill("50");
  await button(page, "Save location").click();
  await expect(page.getByText("Enter the size in gallons.")).toBeVisible();
  await expectGoodLayout(page, "location-new");
  await box(page, "Size in gallons").last().fill("50");
  await button(page, "Save location").click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("2 inside traps, 50 gal each")).toBeVisible();
  await expectGoodLayout(page, "customer");

  await page.getByRole("link", { name: "Blue Heron Cafe" }).click();
  await expect(
    page.getByRole("heading", { name: "Blue Heron Cafe" }),
  ).toBeVisible();
  // A real picture, drawn by the browser.
  const picture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1800;
    const paint = canvas.getContext("2d");
    if (paint) {
      paint.fillStyle = "#17694a";
      paint.fillRect(0, 0, 2400, 1800);
    }
    return canvas.toDataURL("image/png").split(",")[1] ?? "";
  });
  await page.getByLabel("Photo of trap 1").setInputFiles({
    name: "trap.png",
    mimeType: "image/png",
    buffer: Buffer.from(picture, "base64"),
  });
  const photo = page.getByAltText("Trap 1, position not noted");
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1600);

  await button(page, "Remove trap 2").click();
  await button(page, "Remove trap").click();
  await expect(page.getByText("Trap 2: inside trap")).toHaveCount(0);

  await button(page, "Edit").click();
  await box(page, "Access").fill("Back door. Gate code 1234.");
  await expectGoodLayout(page, "location-edit");
  await button(page, "Save").click();
  await expect(page.getByText("Back door. Gate code 1234.")).toBeVisible();
  await expectGoodLayout(page, "location");
});

test("search finds an address, and / jumps to the box", async ({ page }) => {
  await page.goto("/customers");
  await expect(
    page.getByRole("heading", { name: "Customers", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search")).toBeFocused();
  await page.keyboard.type("Lee Blvd");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Search: Lee Blvd" }),
  ).toBeVisible();
  await expectGoodLayout(page, "search");
  await page.getByRole("link", { name: /Palm Diner/ }).click();
  await expect(page.getByRole("heading", { name: "Palm Diner" })).toBeVisible();
});

test("lists: by county, archived and empty", async ({ page }) => {
  await page.goto("/customers");
  await page.getByLabel("County:").selectOption("Collier");
  await expect(page).toHaveURL(/county=Collier/);
  await expect(page.getByRole("link", { name: "Tiki Hut" })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Coastal Kitchens LLC" }),
  ).toBeVisible();
  await page.goto("/customers?view=nonsense");
  await expect(
    page.getByRole("heading", { name: "This page does not exist" }),
  ).toBeVisible();
});

test("a customer login is invited, used and revoked", async ({
  page,
  browser,
}) => {
  await page.goto("/customers");
  await page.getByRole("link", { name: "Tiki Hut" }).click();
  await page.getByRole("link", { name: /Portal access/ }).click();
  const name = unique("Sam Ortiz");
  await box(page, "Name").fill(name);
  await box(page, "Email").fill(newEmail());
  await button(page, "Send invite").click();
  const link = await page.getByLabel(`Invite link for ${name}`).inputValue();
  await expectGoodLayout(page, "customer-portal-access");

  const phone = await (await browser.newContext()).newPage();
  const problems = watchErrors(phone);
  await phone.goto(link);
  await phone
    .getByLabel("New password", { exact: true })
    .fill("a password for a customer");
  await phone
    .getByLabel("New password again")
    .fill("a password for a customer");
  await phone.getByRole("button", { name: "Save and log in" }).click();
  await expect(phone).toHaveURL(/\/portal$/);

  await page.reload();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Active");
  await button(page, `Revoke the access of ${name}`).click();
  await expect(row).toContainText("Revoked");
  await phone.reload();
  await expect(phone).toHaveURL(/\/login/);
  expect(problems).toEqual([]);
  await phone.context().close();
});

test("customers from a CSV file", async ({ page }) => {
  const name = unique("Import Group");
  await page.goto("/customers/import");
  await expectGoodLayout(page, "import");
  await page.getByLabel("Choose a CSV file").setInputFiles({
    name: "list.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `customer,address,city,county\n${name},1 A St,Naples,Collier\n${name},2 B St,Naples,Collier\nBad,,Naples,Collier`,
    ),
  });
  await expect(
    page.getByText("This will add 1 customer and 2 locations."),
  ).toBeVisible();
  await expect(page.getByText("Line 4: The address is missing.")).toBeVisible();
  await expectGoodLayout(page, "import-check");
  await button(page, "Add 2 locations").click();
  await expect(page.getByText("Added 1 customer and 2")).toBeVisible();
});

test("the email of a county", async ({ page }) => {
  await page.goto("/settings?tab=manifests");
  await expectGoodLayout(page, "settings-manifests");
  await button(page, "Set the email of Collier County").click();
  await box(page, "Email for manifests").fill("fog@collier.example");
  // The cards behind the dialog have a Save button too.
  await button(page.getByRole("dialog"), "Save").click();
  await expect(page.getByText("fog@collier.example")).toBeVisible();
});
