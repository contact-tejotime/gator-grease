import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique, USER_SITE } from "./helpers";

/** MailCRM shows a tour on the first visit. */
async function openMailcrm(page: Page, path = "") {
  await logInAs(page, "mitul@example.com");
  await page.addInitScript(() => {
    // The email previews are frames without storage.
    if (window.top === window) localStorage.setItem("mailcrm.tourDone", "1");
  });
  await page.goto(`/mailcrm${path}`);
}

/**
 * The site's own check, and on a phone two things it leaves out: MailCRM's links that look like
 * buttons and its fold-outs can be tapped, and the open section can be seen in the row of tabs.
 */
async function expectGoodPage(page: Page, name: string) {
  await expect(page.locator(".mc-skeleton:visible")).toHaveCount(0);
  await expectGoodLayout(page, name);
  if ((page.viewportSize()?.width ?? 0) >= 720) return;
  const low = await page
    .locator(
      ".mc-root :is(a.btn-primary, a.btn-ghost, a.btn-danger, summary):visible",
    )
    .evaluateAll((all) =>
      all
        .filter((element) => (element as HTMLElement).offsetHeight < 40)
        .map((element) => element.outerHTML.slice(0, 120)),
    );
  expect(low, "links that are hard to tap").toEqual([]);
  await expect
    .poll(
      () =>
        page.locator(".mc-root .tab-nav [aria-current]").evaluateAll((all) =>
          all.every((tab) => {
            const row = tab.closest("nav")!.getBoundingClientRect();
            const box = tab.getBoundingClientRect();
            return box.left >= row.left - 1 && box.right <= row.right + 1;
          }),
        ),
      { message: "the open section can be seen in the row of tabs" },
    )
    .toBe(true);
}

test("an admin plans a campaign from the first email to Start", async ({
  page,
}) => {
  await openMailcrm(page);
  await page
    .getByRole("navigation", { name: "MailCRM sections" })
    .getByRole("link", { name: "Campaigns" })
    .click();
  await page.getByRole("link", { name: "New campaign" }).first().click();

  const name = unique("Naples kitchens");
  await page.getByLabel("Campaign name").fill(name);
  // The company's clock, not the clock of whoever is looking.
  await expect(page.getByLabel("Time zone")).toHaveValue("America/New_York");
  await expect(page.getByText("hello@example.com").first()).toBeVisible();
  await expectGoodPage(page, "mailcrm-new-campaign");
  await page.getByRole("button", { name: "Create campaign" }).click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Not started").first()).toBeVisible();
  await page.getByRole("button", { name: "Add step" }).first().click();
  await page
    .getByLabel("Subject", { exact: true })
    .fill("A free trap check for {{business}}");
  await page.locator(".mc-rte-area").fill("Hi {{name}}, shall we stop by?");
  await expectGoodPage(page, "mailcrm-step");
  await page
    .locator(".mc-step-form")
    .getByRole("button", { name: "Add step" })
    .click();
  await expect(page.getByText("Step 1 added")).toBeVisible();

  const sections = page.getByRole("navigation", { name: "Campaign sections" });
  await sections.getByRole("button", { name: /^Leads/ }).click();
  // Someone who is already in another campaign would be skipped.
  const [ana, tom] = ["ana", "tom"].map(
    (who) => `${who}-${crypto.randomUUID().slice(0, 8)}@pelican.example`,
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "leads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `email,name,business\n${ana},Ana Ruiz,Pelican Grill\n${tom},Tom Becker,Pelican Grill\nnot an address,Nobody,Nowhere\n`,
    ),
  });
  const review = page.getByRole("dialog");
  await expect(review).toContainText("Invalid addresses (skipped)");
  await review.getByRole("button", { name: "Add 2 leads" }).click();
  await expect(page.getByText(ana!).first()).toBeVisible();
  await expect(page.getByText(tom!).first()).toBeVisible();
  await expectGoodPage(page, "mailcrm-campaign-leads");

  await sections.getByRole("button", { name: "Batches" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "Batch 1" }),
  ).toContainText("2");
  await expectGoodPage(page, "mailcrm-campaign-batches");

  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start campaign" })
    .click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();

  // Nothing more goes out from it.
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  await expect(page.getByText("Paused").first()).toBeVisible();

  // The rest of its sections, and a lead's own page.
  for (const section of ["Queue", "Settings", "Analytics"]) {
    await sections.getByRole("button", { name: section }).click();
    await expectGoodPage(page, `mailcrm-campaign-${section.toLowerCase()}`);
  }
  await page.goto("/mailcrm/leads");
  await page.getByRole("link", { name: ana! }).click();
  await expect(page.getByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  await expectGoodPage(page, "mailcrm-lead");
});

test("every MailCRM page fits the screen", async ({ page }) => {
  await openMailcrm(page);
  for (const path of [
    "",
    "/campaigns",
    "/leads",
    "/inbox",
    "/schedule",
    "/notifications",
    "/settings",
    "/settings?section=strategy",
    "/settings?section=api-keys",
    "/health",
    "/deliverability-tips",
  ]) {
    await page.goto(`/mailcrm${path}`);
    await expect(page.getByRole("heading", { name: "MailCRM" })).toBeVisible();
    await expectGoodPage(page, `mailcrm${path.replaceAll(/\W+/g, "-")}`);
  }
});

test("the tour opens on the first visit only", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/mailcrm");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectGoodLayout(page, "mailcrm-tour");
  await page.getByRole("button", { name: "Skip tour" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "MailCRM" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a script uses an API key through the user site", async ({ page }) => {
  await openMailcrm(page, "/settings?section=api-keys");
  await page.getByLabel("Name", { exact: true }).fill(unique("n8n"));
  await page.getByRole("button", { name: "Read everything" }).click();
  await page.getByRole("button", { name: "Create key" }).click();
  const key = await page.locator(".mc-key-value").innerText();

  const url = `${USER_SITE}/api/v1/mailcrm-api/campaigns`;
  const headers = { authorization: `Bearer ${key}` };
  expect((await page.request.get(url, { headers })).status()).toBe(200);
  expect((await page.request.post(url, { headers, data: {} })).status()).toBe(
    403,
  );
  expect((await page.request.get(url)).status()).toBe(401);
});

test("only the office reaches MailCRM", async ({ page }) => {
  await page.goto("/mailcrm");
  await expect(page).toHaveURL(/\/login\?/);
  const url = `${USER_SITE}/api/v1/mailcrm/campaigns`;
  expect((await page.request.get(url)).status()).toBe(401);
  await logInAs(page, "luis@example.com", USER_SITE);
  expect((await page.request.get(url)).status()).toBe(403);
});

test("anyone can open the unsubscribe page", async ({ page }) => {
  await page.goto(`${USER_SITE}/api/v1/public/mailcrm/u/preview`);
  await expect(page.getByRole("heading")).toHaveText("Preview link");
});
