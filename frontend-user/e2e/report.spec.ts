import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  OFFICE_SITE,
  test,
  unique,
} from "./helpers";

/** A tiny real picture, as the camera would give it. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

const api = (path: string) => `${OFFICE_SITE}/api/v1${path}`;

async function post(page: Page, url: string, data: object) {
  const answer = await page.request.post(url, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

/** The office makes a job at a new restaurant and books it for Luis. */
async function jobForLuis(page: Page, templateId?: string) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const name = unique("Heron Grill");
  const { locationId } = await post(page, api("/customers"), {
    name,
    documentsEmail: "kim@heron.example",
    location: {
      name,
      address: "8 Pier Rd",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 50 }],
    },
  });
  const { job } = await post(page, api("/jobs"), {
    locationId,
    templateId,
  });
  const jobId = (job as { id: string }).id;
  await post(page, api(`/jobs/${jobId}/make-work-order`), {});
  const staff = (await (await page.request.get(api("/staff"))).json()) as {
    staff: { id: string; name: string }[];
  };
  const luis = staff.staff.find((person) => person.name === "Luis Ramos");
  // Luis has one job at a time: find a free evening some weeks ahead.
  for (let tries = 0; tries < 20; tries++) {
    const day = new Date(
      Date.now() + (30 + Math.floor(Math.random() * 300)) * 864e5,
    );
    const answer = await page.request.post(api("/bookings"), {
      data: {
        jobId,
        technicianId: luis?.id,
        date: day.toISOString().slice(0, 10),
        time: "19:30",
      },
    });
    if (answer.ok()) break;
    expect(answer.status(), await answer.text()).toBe(409);
  }
  await page.context().clearCookies();
  return { jobId, name };
}

const heading = (page: Page) => page.locator("main h2:visible").first();
const next = (page: Page) =>
  page.getByRole("button", { name: "Next", exact: true }).click();

async function fill(page: Page, question: string, value: string) {
  await expect(heading(page)).toHaveText(question);
  await page
    .getByRole("spinbutton", { name: question })
    .or(page.getByRole("textbox", { name: question }))
    .fill(value);
  await next(page);
}

async function tickAll(page: Page, question: string) {
  await expect(heading(page)).toHaveText(question);
  const options = page.locator("main [role=group] button:visible");
  for (const option of await options.all()) await option.click();
  await next(page);
}

async function photograph(page: Page, question: string, damage: boolean) {
  await expect(heading(page)).toHaveText(question);
  await page.getByLabel("Choose photos from the phone").setInputFiles({
    name: "trap.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(page.getByText("Uploaded")).toBeVisible();
  if (damage) await page.getByRole("button", { name: "No damage" }).click();
  await next(page);
}

/** Draws a line in a signature box with the mouse. */
async function sign(page: Page, label: string) {
  const pad = page.getByRole("img", { name: new RegExp(label) });
  const box = await pad.boundingBox();
  if (!box) throw new Error(`No ${label} box`);
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(
      box.x + 20 + step * 18,
      box.y + box.height / 2 + (step % 2 ? -18 : 18),
    );
  }
  await page.mouse.up();
}

test("Luis fills in the report, signs and completes the job", async ({
  page,
}) => {
  const { jobId, name } = await jobForLuis(page);
  await logInAs(page, "luis@example.com");
  await post(page, `/api/v1/tech/jobs/${jobId}/start`, {});

  await page.goto(`/tech/jobs/${jobId}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByRole("link", { name: "Continue service report" }).click();
  await expect(page.getByText("Question 1 of 23.")).toBeVisible();
  await expectGoodLayout(page, "tech-report");

  // The date and the driver are filled in already: check and go on.
  await expect(heading(page)).toHaveText("Removal date");
  await next(page);
  await expect(page.getByRole("textbox", { name: "Driver name" })).toHaveValue(
    "Luis Ramos",
  );
  await next(page);
  await fill(page, "Tank gallons, tanks 1 to 4", "120");
  await tickAll(page, "Site access and safety checks");
  await expectGoodLayout(page, "tech-photos");
  await photograph(page, "Before cleaning", true);
  await fill(page, "Unit condition and location by trap", "Trap 1: dish sink.");
  await fill(page, "Grease thickness, inches", "3");
  await fill(page, "Sludge thickness, inches", "1");
  await fill(page, "Trap 1 gallons removed", "48");
  // Trap 2 to 8 is optional: one trap here.
  await expect(heading(page)).toHaveText(
    "Additional traps 2 to 8, gallons by unit",
  );
  await next(page);
  await expect(heading(page)).toHaveText("Total gallons removed");
  await expect(page.getByText("48 gal", { exact: true })).toBeVisible();
  await next(page);
  await fill(page, "Gray water, gallons", "30");
  await fill(page, "FOG collected, gallons", "18");
  await tickAll(page, "Pumping, cleaning and inspection");
  await photograph(page, "After cleaning", true);
  await tickAll(page, "Restoration and cleanup");
  await photograph(page, "Completed work area", false);
  await expect(heading(page)).toHaveText("Service result");
  await page.getByRole("button", { name: "Completed", exact: true }).click();
  await next(page);
  await expect(heading(page)).toHaveText("Findings and recommendations");
  // A reload keeps every answer: they were saved on the way.
  await page.reload();
  await expect(heading(page)).toHaveText("Findings and recommendations");
  await page.getByRole("button", { name: "Sign and complete" }).click();

  await expect(
    page.getByRole("heading", { name: "Sign and complete" }),
  ).toBeVisible();
  await expect(page.getByText("48 gallons removed from 1 trap")).toBeVisible();
  await expectGoodLayout(page, "tech-sign");
  await sign(page, "Hauler signature");
  await page.getByRole("button", { name: "No, closed" }).click();
  await page.getByRole("textbox", { name: "Customer name" }).fill("Kim Lee");
  await page.getByRole("button", { name: "Complete job" }).click();

  await expect(
    page.getByRole("heading", { name: "Job complete" }),
  ).toBeVisible();
  await expect(page.getByText("48 gal", { exact: true })).toBeVisible();
  await expect(page.getByText("Signed by Luis Ramos, hauler")).toBeVisible();
  await expectGoodLayout(page, "tech-done");

  // Locked: the report only reads now.
  await page.goto(`/tech/jobs/${jobId}/report?q=3`);
  await expect(
    page.getByText("This report is signed and locked."),
  ).toBeVisible();
});

test("the Sign screen leaves out what the form does not ask", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const form = await post(page, api("/forms"), { name: unique("Short form") });
  const saved = await page.request.put(api(`/forms/${String(form.id)}`), {
    data: {
      name: form.name,
      badge: "Service report",
      questions: [{ text: "All done?", type: "text", required: true }],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const template = await post(page, api("/job-templates"), {
    name: unique("Quick visit"),
    description: "Quick visit",
    instructions: null,
    category: "standard",
    addsCleaningPrice: true,
    createsManifest: true,
    durationMinutes: 60,
    formId: form.id,
    lines: [],
  });

  const { jobId } = await jobForLuis(page, String(template.id));
  await logInAs(page, "luis@example.com");
  await post(page, `/api/v1/tech/jobs/${jobId}/start`, {});
  await page.goto(`/tech/jobs/${jobId}/report`);
  await expect(heading(page)).toHaveText("All done?");
  await page.getByRole("textbox", { name: "All done?" }).fill("Yes");
  await page.getByRole("button", { name: "Sign and complete" }).click();

  await expect(
    page.getByRole("heading", { name: "Sign and complete" }),
  ).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /signature/ })).toHaveCount(0);
  await expectGoodLayout(page, "tech-sign-short");
  // Open for business, and nobody has to sign.
  await page.getByRole("button", { name: "Yes, open" }).click();
  await page.getByRole("button", { name: "Complete job" }).click();
  await expect(
    page.getByRole("heading", { name: "Job complete" }),
  ).toBeVisible();
});

test("the report stays shut until the job starts", async ({ page }) => {
  const { jobId } = await jobForLuis(page);
  await logInAs(page, "luis@example.com");
  await page.goto(`/tech/jobs/${jobId}/report`);
  await expect(page).toHaveURL(new RegExp(`/tech/jobs/${jobId}$`));
  await expect(page.getByRole("button", { name: "Start job" })).toBeVisible();
});
