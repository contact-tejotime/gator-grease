import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test } from "./helpers";

/*
 * The pages use the screen they are on: one column on a phone, more on a
 * tablet and a computer. Only looks, so it runs on every screen size.
 */

/** Where the visible element is. Next keeps the previous page, hidden. */
async function boxOf(page: Page, selector: string) {
  const box = page.locator(selector).filter({ visible: true }).first();
  const found = await box.boundingBox();
  if (!found) throw new Error(`No ${selector} on the screen`);
  return found;
}

const widthOf = (page: Page) => page.viewportSize()?.width ?? 0;

test("log in keeps to a narrow column under a full header", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expectGoodLayout(page, "layout-login");
  expect((await boxOf(page, ".mobile__header")).width).toBe(widthOf(page));
  expect((await boxOf(page, "main .field")).width).toBeLessThanOrEqual(440);
});

test("the technician's pages fill a tablet and a computer", async ({
  page,
}) => {
  const width = widthOf(page);
  await logInAs(page, "luis@example.com");
  await page.goto("/tech");
  await expect(page.getByRole("heading", { name: "Hi Luis" })).toBeVisible();
  await expectGoodLayout(page, "layout-today");
  expect((await boxOf(page, ".mobile__header")).width).toBe(width);

  // The job cards: below each other on a phone, else side by side.
  const cards = page
    .getByRole("region", { name: "Today's jobs" })
    .locator(".card");
  expect(await cards.count()).toBeGreaterThan(1);
  const [first, second] = [
    await cards.nth(0).boundingBox(),
    await cards.nth(1).boundingBox(),
  ];
  if (!first || !second) throw new Error("No job cards on the screen");
  if (width < 720) expect(second.y).toBeGreaterThan(first.y);
  else expect(second.y).toBe(first.y);

  // One button to the next job: in the bar, or beside the jobs on a computer.
  const open = page.getByRole("link", { name: /^(Open|Continue) / });
  await expect(open).toHaveCount(1);
  await expect(page.locator("footer:visible")).toHaveCount(
    width < 1100 ? 1 : 0,
  );

  // Through the link, so the page before stays in the document, hidden.
  await open.click();
  await expect(page.getByRole("link", { name: "Navigate" })).toBeVisible();
  await expectGoodLayout(page, "layout-job");
  const steps = await boxOf(page, "main .check-row");
  const contact = await boxOf(page, "main .row");
  if (width < 720) expect(steps.y).toBeGreaterThan(contact.y);
  else expect(contact.x).toBeGreaterThan(steps.x + steps.width);

  await page.goto("/account");
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await expectGoodLayout(page, "layout-account");
  const card = await boxOf(page, "main .card");
  expect(card.width).toBeLessThanOrEqual(720);
  if (width >= 720) expect(card.width).toBeGreaterThan(430);
});

test("the customer portal fits the screen", async ({ page }) => {
  await logInAs(page, "maria@example.com");
  for (const path of ["/portal", "/portal/invoices", "/portal/request"]) {
    await page.goto(path);
    await expect(page.locator("main h1:visible")).toBeVisible();
    await expectGoodLayout(page, `layout${path.replaceAll("/", "-")}`);
  }
});
