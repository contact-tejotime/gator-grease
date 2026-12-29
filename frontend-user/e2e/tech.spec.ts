import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  OFFICE_SITE,
  test,
  unique,
} from "./helpers";

async function post(page: Page, url: string, data: object) {
  const answer = await page.request.post(url, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

test("the technician's day: on my way, start, and the customer follows", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/tech");
  await expect(page.getByRole("heading", { name: "Hi Drashya" })).toBeVisible();
  // Each screen size takes its own job, so the second run finds it untouched.
  const place =
    test.info().project.name === "phone" ? "Coral Cafe" : "Marina Cafe";
  // Another link opens the next job too: take the card in the list.
  const card = page
    .getByRole("region", { name: "Today's jobs" })
    .getByRole("link", { name: new RegExp(place) });
  await expect(card).toBeVisible();
  await expectGoodLayout(page, "tech-today");

  await card.click();
  await expect(page.getByRole("heading", { name: place })).toBeVisible();
  await expect(page.getByRole("link", { name: "Navigate" })).toHaveAttribute(
    "href",
    /google\.com\/maps/,
  );
  const jobId = new URL(page.url()).pathname.split("/")[3] ?? "";
  await page.getByRole("button", { name: /On my way/ }).click();
  await page.getByLabel("I arrive in").selectOption("15");
  await expectGoodLayout(page, "tech-job");
  await page.getByRole("button", { name: "Send: on my way" }).click();
  await expect(
    page.getByText(/The customer knows you arrive about/),
  ).toBeVisible();

  // The link the customer got.
  const { url } = await post(page, `/api/v1/tech/jobs/${jobId}/on-my-way`, {
    arrivesAt: "15:45",
  });
  const trackPath = new URL(url as string).pathname;
  await page.goto(trackPath);
  await expect(
    page.getByRole("heading", { name: "Drashya is on the way" }),
  ).toBeVisible();
  await expect(page.getByText("Arrives about 3:45 PM")).toBeVisible();
  await expectGoodLayout(page, "track");

  await page.goto(`/tech/jobs/${jobId}`);
  await page.getByRole("button", { name: "Start job" }).click();
  await expect(
    page.getByRole("link", { name: "Continue service report" }),
  ).toBeVisible();
  await page.goto(trackPath);
  await expect(
    page.getByRole("heading", { name: "Drashya is at your door" }),
  ).toBeVisible();
});

test("a customer picks one of the offered times, without a login", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const api = (path: string) => `${OFFICE_SITE}/api/v1${path}`;
  const name = unique("Egret Diner");
  const { locationId } = await post(page, api("/customers"), {
    name,
    documentsEmail: "lin@egret.example",
    location: {
      name,
      address: "5 Marsh Ln",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 50 }],
    },
  });
  const { job } = await post(page, api("/jobs"), { locationId });
  const jobId = (job as { id: string }).id;
  await post(page, api(`/jobs/${jobId}/make-work-order`), {});
  const suggestions = await page.request.get(
    api(`/dispatch/suggestions?jobId=${jobId}`),
  );
  const { options } = (await suggestions.json()) as {
    options: {
      technicianId: string;
      truckId: string | null;
      date: string;
      time: string;
    }[];
  };
  expect(options.length).toBeGreaterThan(0);
  const { url } = await post(page, api(`/jobs/${jobId}/time-offers`), {
    options: options
      .slice(0, 2)
      .map(({ technicianId, truckId, date, time }) => ({
        technicianId,
        truckId,
        date,
        time,
      })),
  });

  await page.context().clearCookies();
  await page.goto(new URL(url as string).pathname);
  await expect(
    page.getByRole("heading", { name: "Choose a time for your visit" }),
  ).toBeVisible();
  await expectGoodLayout(page, "times");
  await page.getByRole("button", { name: /With / }).last().click();
  await page.getByRole("button", { name: "Book this time" }).click();
  await expect(
    page.getByRole("heading", { name: "Your visit is booked" }),
  ).toBeVisible();

  // The same link again shows the choice, and the job is on the board.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Your visit is booked" }),
  ).toBeVisible();
});
