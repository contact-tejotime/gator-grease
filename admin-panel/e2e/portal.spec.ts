import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique, USER_SITE } from "./helpers";

/*
 * Module 8 in the office: the requests customers send from the portal are
 * made into jobs or closed, and the office looks at a customer's portal,
 * read only, from the customer's page.
 */

const userApi = (path: string) => `${USER_SITE}/api/v1${path}`;

type Overview = {
  locations: { id: string; name: string }[];
  requests: { note: string; status: string; closedReason: string | null }[];
};

async function overviewOfMaria(page: Page): Promise<Overview> {
  const answer = await page.request.get(userApi("/portal/overview"));
  expect(answer.ok()).toBe(true);
  return (await answer.json()) as Overview;
}

/** Maria Lopez sends a request from her portal, through the API. */
async function mariaAsks(page: Page, place: string, body: object) {
  await logInAs(page, "maria@example.com", USER_SITE);
  const { locations } = await overviewOfMaria(page);
  const sent = await page.request.post(userApi("/portal/service-requests"), {
    data: {
      locationId: locations.find((row) => row.name === place)?.id,
      ...body,
    },
  });
  expect(sent.status(), await sent.text()).toBe(201);
}

const requestRow = (page: Page, note: string) =>
  page.locator("#requests:visible .list-row").filter({ hasText: note });

test.beforeEach(async ({ page }) => {
  await logInAs(page, "drashya@example.com");
});

test("makes a job of a request from the portal", async ({ page }) => {
  const note = unique("Water backs up in the sink");
  await mariaAsks(page, "Palm Diner", {
    note,
    preferredTime: "afternoons",
    urgent: true,
  });
  await page.goto("/jobs");
  const row = requestRow(page, note);
  await expect(row).toContainText("Coastal Kitchens LLC");
  await expect(row).toContainText("Urgent");
  await expect(row).toContainText("Palm Diner, 4410 Lee Blvd, Lehigh Acres");
  await expect(row).toContainText("by Maria Lopez");
  await expect(row).toContainText("Best time: afternoons");
  await expectGoodLayout(page, "requests");

  await row.getByRole("button", { name: "Make job" }).click();
  await expect(page).toHaveURL(/\/jobs\/[\w-]+$/);
  // A draft: the category is the pressed choice of its form.
  await expect(
    page
      .getByRole("button", { name: "Emergency", pressed: true })
      .filter({ visible: true }),
  ).toBeVisible();
  // The draft shows what Maria wrote while the office finishes the job.
  await expect(
    page
      .getByText(
        `Asked in the portal, marked urgent: ${note} Best time: afternoons.`,
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await expectGoodLayout(page, "request-job");

  await page.goto("/jobs");
  await expect(requestRow(page, note)).toHaveCount(0);
});

test("closes a request, with the reason the customer sees", async ({
  page,
}) => {
  const note = unique("Before the inspection on Friday");
  await mariaAsks(page, "Bayside Grill", { note });
  await page.goto("/jobs");
  await requestRow(page, note).getByRole("button", { name: "Close" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Close the request of Coastal Kitchens LLC",
  });
  await dialog.getByRole("button", { name: "Close request" }).click();
  await expect(dialog.getByText("Say why it is closed.")).toBeVisible();
  await dialog.getByLabel("Why it is closed").fill("Booked by phone.");
  await dialog.getByRole("button", { name: "Close request" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(requestRow(page, note)).toHaveCount(0);

  const { requests } = await overviewOfMaria(page);
  expect(requests.find((row) => row.note === note)).toMatchObject({
    status: "closed",
    closedReason: "Booked by phone.",
  });
});

test("looks at the customer's portal, read only", async ({ page }) => {
  await page.goto("/customers");
  await page.getByRole("link", { name: "Coastal Kitchens LLC" }).click();
  await expect(
    page.getByRole("heading", { name: "Coastal Kitchens LLC" }),
  ).toBeVisible();
  const opening = page.waitForEvent("popup");
  await page.getByRole("button", { name: "View portal" }).click();
  const view = await opening;
  await view.waitForURL(`${USER_SITE}/portal`);

  await expect(
    view.getByRole("status").filter({ hasText: "You are looking at" }),
  ).toContainText(
    "You are looking at the portal of Coastal Kitchens LLC as Drashya",
  );
  await expect(
    view.getByRole("heading", { name: "Your locations" }),
  ).toBeVisible();
  await expect(
    view.getByRole("heading", { name: "Harbor Tacos" }),
  ).toBeVisible();
  // Reading only: no quote to accept, no account of the customer's.
  await expect(view.getByRole("button", { name: "View quote" })).toBeDisabled();
  await expect(view.getByRole("link", { name: /Your account/ })).toHaveCount(0);
  await expectGoodLayout(view, "portal-view-as");

  await view.getByRole("link", { name: "Request a service" }).click();
  await expect(
    view.getByRole("button", { name: "Send request" }),
  ).toBeDisabled();
  await view.getByRole("button", { name: "Leave" }).click();
  await view.waitForURL(/\/view-as\/ended\?left=1$/);
  await expect(
    view.getByRole("heading", { name: "You left the customer's portal" }),
  ).toBeVisible();

  // The office site is still logged in.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Coastal Kitchens LLC" }),
  ).toBeVisible();
});
