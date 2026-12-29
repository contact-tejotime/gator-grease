import { expect, type Page } from "@playwright/test";
import { logInAs, OFFICE_SITE, unique, USER_SITE } from "./helpers";

/* A visit from the booking to the signatures, for the tests about paying. */

/** A tiny real picture, as the camera would give it. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

/** Text on the page on screen: Next keeps the previous page, hidden. */
export const seen = (
  page: Page,
  text: string | RegExp,
  options?: { exact?: boolean },
) => page.getByText(text, options).filter({ visible: true });

export const office = (path: string) => `${OFFICE_SITE}/api/v1${path}`;
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(
    new Date(),
  );

export async function call(
  page: Page,
  method: "post" | "put",
  url: string,
  data: object | Buffer,
) {
  const answer = Buffer.isBuffer(data)
    ? await page.request[method](url, {
        data,
        headers: { "content-type": "image/png" },
      })
    : await page.request[method](url, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

type Place = { name: string; customerId: string; locationId: string };

async function newPlace(page: Page): Promise<Place> {
  const name = unique("Pelican Grill");
  const { id, locationId } = await call(page, "post", office("/customers"), {
    name,
    documentsEmail: "ann@pelican.example",
    billingPhone: "239-555-0150",
    location: {
      name,
      address: "14 Gulf Dr",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 50 }],
    },
  });
  return { name, customerId: String(id), locationId: String(locationId) };
}

/**
 * The office books a visit for Luis, weeks ahead in the evening: at a new
 * restaurant, or once more at one of these.
 */
export async function jobForLuis(page: Page, known?: Place) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const place = known ?? (await newPlace(page));
  const { locationId } = place;
  const { job } = await call(page, "post", office("/jobs"), { locationId });
  const jobId = (job as { id: string }).id;
  await call(page, "post", office(`/jobs/${jobId}/make-work-order`), {});
  const staff = (await (await page.request.get(office("/staff"))).json()) as {
    staff: { id: string; name: string }[];
  };
  const luis = staff.staff.find((person) => person.name === "Luis Ramos");
  for (let tries = 0; tries < 20; tries++) {
    const day = new Date(
      Date.now() + (30 + Math.floor(Math.random() * 300)) * 864e5,
    );
    const answer = await page.request.post(office("/bookings"), {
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
  return { jobId, name: place.name, place };
}

type Question = {
  id: string;
  key: string | null;
  type: string;
  choices: string[];
};

/** Luis starts, answers every question and both sign, all through the API. */
export async function readyToSign(page: Page, jobId: string) {
  await logInAs(page, "luis@example.com");
  const tech = (path: string) =>
    `${USER_SITE}/api/v1/tech/jobs/${jobId}${path}`;
  await call(page, "post", tech("/start"), {});
  const report = (await (await page.request.get(tech("/report"))).json()) as {
    questions: Question[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === "trap_1_gallons") value = 40;
    else if (question.key === "traps_2_8_gallons") value = null;
    else if (question.key === "trap_condition") value = "Good.";
    else if (question.key === "customer_name") value = "Ann Bell";
    else if (question.key === "service_result") value = "Completed";
    else if (question.type === "date") value = today();
    else if (question.type === "text") value = "Luis Ramos";
    else if (question.type === "long_text") value = "All good.";
    else if (question.type === "number") value = 4;
    else if (question.type === "multiple_choice") value = question.choices;
    else if (question.type === "single_choice") value = question.choices[0];
    else if (question.type === "photo") {
      const answer = await page.request.post(
        tech(`/photos?questionId=${question.id}`),
        { data: PNG, headers: { "content-type": "image/png" } },
      );
      expect(answer.status(), await answer.text()).toBe(201);
    }
    if (value === null) continue;
    await call(page, "put", tech(`/report/answers/${question.id}`), { value });
  }
  for (const stage of ["before", "after"]) {
    await call(page, "put", tech(`/damage-notes/${stage}`), {
      damageSeen: false,
    });
  }
  await call(page, "put", tech("/signatures/hauler?name=Luis%20Ramos"), PNG);
  await call(page, "put", tech("/signatures/customer?name=Ann%20Bell"), PNG);
}

/** On the Sign screen: open for business, then "Take payment". */
export async function takePayment(page: Page, jobId: string) {
  await page.goto(`/tech/jobs/${jobId}/sign`);
  await expect(
    page.getByRole("heading", { name: "Sign and complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Yes, open" }).click();
  await expect(
    page.getByRole("button", { name: "Take payment" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Take payment" }).click();
  await expect(
    page.getByRole("heading", { name: "Take payment" }),
  ).toBeVisible();
}
