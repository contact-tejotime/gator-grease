import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique, USER_SITE } from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function post(page: Page, path: string, data: object, site = "") {
  const answer = await page.request.post(`${site}/api/v1${path}`, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

async function get(page: Page, path: string) {
  const answer = await page.request.get(`/api/v1${path}`);
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json()) as Record<string, unknown>;
}

/** Today in the company's time zone, or the next day the sample data keeps open. */
function openDay() {
  const holidays = ["12-25", "01-01", "07-04"];
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(new Date());
  const day = new Date(`${local}T12:00:00Z`);
  while (holidays.includes(day.toISOString().slice(5, 10))) {
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return day.toISOString().slice(0, 10);
}

type Suggestion = {
  technicianId: string;
  technician: string;
  truckId: string | null;
  date: string;
  time: string;
};

/** A work order at a new restaurant with one 100 gallon trap. */
async function newWorkOrder(page: Page) {
  const name = unique("Pelican Grill");
  const { locationId } = await post(page, "/customers", {
    name,
    documentsEmail: "ana@pelican.example",
    billingPhone: "+12395550199",
    location: {
      name,
      address: "14 Pier Rd",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 100 }],
    },
  });
  const { job } = await post(page, "/jobs", { locationId });
  const { id, number } = job as { id: string; number: number };
  await post(page, `/jobs/${id}/make-work-order`, {});
  return { name, jobId: id, number };
}

test.beforeEach(({ page }) => logInAs(page, "drashya@example.com"));

test("the board shows the day, and a job is booked from To schedule", async ({
  page,
}) => {
  const { name, jobId } = await newWorkOrder(page);
  await page.goto("/dispatch");
  await expect(page.getByRole("heading", { name: "Dispatch" })).toBeVisible();
  await expect(page.getByText("Luis Ramos").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Coral Cafe/ })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "To schedule" }),
  ).toBeVisible();
  await expectGoodLayout(page, "dispatch");

  await page
    .getByRole("link", { name: new RegExp(`Book job .*${name}`) })
    .click();
  await expect(
    page.getByRole("heading", { name: "Add booking" }),
  ).toBeVisible();
  await expect(page.getByText("First free times")).toBeVisible();
  await expect(page.getByRole("radio").first()).toBeChecked();
  await expectGoodLayout(page, "dispatch-add-booking");
  await button(page, "Save booking").click();
  await expect(page.getByText(/^Booked for /)).toBeVisible();

  await page.goto(`/jobs/${jobId}`);
  await expect(
    page.locator(".next-step").getByText(/^Booked for .* with /),
  ).toBeVisible();
  await button(page, "Change the booking").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Scheduled");
  await dialog.getByRole("button", { name: "Cancel the booking" }).click();
  await expect(dialog).toContainText("Cancel this booking?");
  await dialog.getByRole("button", { name: "Cancel the booking" }).click();
  await expect(page.getByText("This job needs a time.")).toBeVisible();
});

test("the week and the month", async ({ page }) => {
  await page.goto("/dispatch?view=week");
  await expect(
    page.getByRole("columnheader", { name: "Technician" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Coral Cafe/ })).toBeVisible();
  await expectGoodLayout(page, "dispatch-week");

  await page.goto("/dispatch?view=month");
  await expect(page.getByText(/\d booked/).first()).toBeVisible();
  await expectGoodLayout(page, "dispatch-month");

  await page.goto(`/dispatch?day=${openDay()}`);
  await button(page, "Add disposal run or survey").click();
  await expect(page.getByRole("dialog")).toContainText("Add to the board");
  // Each screen size takes its own slot, so the second run finds it free.
  const phone = test.info().project.name === "phone";
  await page.getByLabel("Technician").selectOption("Luis Ramos");
  await page.getByLabel("Time").selectOption(phone ? "4:30 PM" : "7:00 AM");
  await button(page, "Add").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: phone ? /^Disposal run, 4:30 PM/ : /^Disposal run, 7:00 AM/,
    }),
  ).toBeVisible();
});

test("a technician hands a job back, and the office gives it to someone else", async ({
  page,
}) => {
  const { jobId, number } = await newWorkOrder(page);
  const { options } = (await get(
    page,
    `/dispatch/suggestions?jobId=${jobId}`,
  )) as { options: Suggestion[] };
  const luis = options.find((option) => option.technician === "Luis Ramos");
  expect(luis).toBeDefined();
  await post(page, "/bookings", {
    jobId,
    technicianId: luis?.technicianId,
    truckId: luis?.truckId,
    date: luis?.date,
    time: luis?.time,
  });

  // Luis, on his phone.
  await logInAs(page, "luis@example.com", USER_SITE);
  await page.goto(`${USER_SITE}/tech/jobs/${jobId}/hand-back`);
  await expect(
    page.getByRole("heading", { name: "Cannot do this job" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Truck or equipment problem" })
    .click();
  await page
    .getByRole("textbox", { name: "Note for the office" })
    .fill("Pump hose repair.");
  await expectGoodLayout(page, "tech-hand-back");
  await button(page, "Tell the office").click();
  await expect(page).toHaveURL(`${USER_SITE}/tech`);

  // The office decides.
  await page.goto("/dispatch");
  await expect(
    page.getByRole("heading", { name: "Handed back" }),
  ).toBeVisible();
  await page.goto(`/dispatch/handed-back/${jobId}`);
  await expect(
    page.getByRole("heading", { name: `Luis Ramos cannot do job ${number}` }),
  ).toBeVisible();
  await expect(page.getByText("Pump hose repair.")).toBeVisible();
  await expectGoodLayout(page, "handed-back");
  await page.getByRole("radio", { name: /Option 2/ }).check({ force: true });
  await button(page, "Give to this technician").click();
  await expect(page).toHaveURL(/\/dispatch\?day=\d{4}-\d{2}-\d{2}$/);

  // Whoever had the first free time, as long as it is not Luis.
  await page.goto(`/jobs/${jobId}`);
  const next = page.locator(".next-step").getByText(/^Booked for .* with /);
  await expect(next).toBeVisible();
  await expect(next).not.toContainText("Luis Ramos");
});

test("settings: a truck and a closed day", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings?tab=trucks");
  await expect(page.getByRole("heading", { name: "Trucks" })).toBeVisible();
  await expect(page.getByText("Truck 1")).toBeVisible();
  await button(page, "Add a truck").click();
  const name = unique("Truck");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Tank 1, gal").fill("500");
  await page.getByLabel("Tank 2, gal").fill("250");
  await button(page, "Save").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText(
    "500 + 250 = 750 gal",
  );
  await expectGoodLayout(page, "settings-trucks");

  await page.goto("/settings?tab=scheduling");
  await expect(
    page.getByRole("heading", { name: "Closed days" }),
  ).toBeVisible();
  await button(page, "Add a day").click();
  await page.getByLabel("Date").fill("2031-07-04");
  await page.getByLabel("Why").fill("Independence Day");
  await button(page, "Save").click();
  await expect(page.getByText("Independence Day").first()).toBeVisible();
  await expectGoodLayout(page, "settings-scheduling");
});
