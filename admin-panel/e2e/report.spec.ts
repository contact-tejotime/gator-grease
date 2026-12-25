import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test } from "./helpers";

/** A tiny real picture: the office uploads it as a photo. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

async function jobId(page: Page, number: number, place: string) {
  const answer = await page.request.get(
    `/api/v1/jobs?period=all&q=${encodeURIComponent(place)}`,
  );
  expect(answer.ok()).toBe(true);
  const { jobs } = (await answer.json()) as {
    jobs: { id: string; number: number }[];
  };
  const job = jobs.find((item) => item.number === number);
  expect(job, `job ${number}`).toBeTruthy();
  return job?.id ?? "";
}

test.beforeEach(({ page }) => logInAs(page, "drashya@example.com"));

test("the office follows the report while the technician fills it in", async ({
  page,
}) => {
  // Job 17, Palm Diner: Luis is at question 14.
  const id = await jobId(page, 17, "Palm Diner");
  await page.goto(`/jobs/${id}`);
  await expect(
    page.getByText("Service report: 13 of 23 answered."),
  ).toBeVisible();
  await page.getByRole("link", { name: /^Service report/ }).click();
  await expect(page).toHaveURL(/tab=report/);
  const main = page.locator("main");
  await expect(main.getByText("Being filled in")).toBeVisible();
  await expect(
    main.getByText("13 of 23 answered. Next: question 14."),
  ).toBeVisible();
  await expect(main.getByText("Trap 1 gallons removed")).toBeVisible();
  await expectGoodLayout(page, "job-report");

  await page.getByRole("link", { name: /^Photos/ }).click();
  await expect(page).toHaveURL(/tab=photos/);
  await expect(
    main.getByText("Cracked floor tile left of trap 1. See photo 3."),
  ).toBeVisible();
  await expect(
    main.getByRole("heading", { name: "Before cleaning" }),
  ).toBeVisible();
  await expectGoodLayout(page, "job-photos");

  // A photo the customer emailed in.
  await page
    .getByRole("combobox", { name: "File under" })
    .selectOption("other");
  await page.getByLabel("Choose photos to add").setInputFiles({
    name: "from-the-manager.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(
    page.getByText("from-the-manager.png added under Other."),
  ).toBeVisible();
  await expect(main.getByRole("heading", { name: "Other" })).toBeVisible();
});

test("a signed report has its PDF and every photo in one file", async ({
  page,
}) => {
  // Job 16, Bayside Grill: Luis finished it this morning.
  const id = await jobId(page, 16, "Bayside Grill");
  await page.goto(`/jobs/${id}?tab=report`);
  const main = page.locator("main");
  await expect(main.getByText("Signed, held until paid")).toBeVisible();
  const pdf = await page.request.get(`/api/v1/jobs/${id}/report/pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  await page.goto(`/jobs/${id}?tab=photos`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download all photos" }).click();
  expect((await download).suggestedFilename()).toBe("job-16-photos.zip");
});
