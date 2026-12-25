import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, test, USER_SITE } from "./helpers";

/*
 * Module 6: truck loads, the disposal report and the state's manifest.
 * The sample has load L-0042 open on Truck 1 (640 gallons), load L-0041 of
 * Truck 2 emptied with 4 gallons less than collected, and manifests M-1020,
 * M-1024 and M-1025 signed and waiting to be sent.
 */

/** A tiny real picture, for the ticket and the signatures. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

const main = (page: Page) => page.locator("main:visible");

/** Text on the page a person sees: Next keeps the previous page, hidden. */
const seen = (page: Page, text: string | RegExp) =>
  main(page).getByText(text).filter({ visible: true });

async function jobId(page: Page, number: number) {
  const answer = await page.request.get("/api/v1/jobs?period=all");
  expect(answer.ok()).toBe(true);
  const { jobs } = (await answer.json()) as {
    jobs: { id: string; number: number }[];
  };
  return jobs.find((job) => job.number === number)?.id ?? "";
}

test("the office follows a job's gallons onto the truck and its manifest", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/loads");
  await expect(
    page.getByRole("heading", { name: "Truck loads and disposal" }),
  ).toBeVisible();
  const load = main(page).locator(".card", {
    has: page.getByRole("heading", { name: "Load L-0042, Truck 1" }),
  });
  await expect(load.getByText("640 of 1,000 gallons.")).toBeVisible();
  await expect(load.getByText("Sunrise Cafe")).toBeVisible();
  await expect(
    main(page).getByRole("link", { name: "M-1026", exact: true }).first(),
  ).toBeVisible();
  await expectGoodLayout(page, "loads");

  // Job 14, Sunrise Cafe: its job card links to the load and the manifest.
  await page.goto(`/jobs/${await jobId(page, 14)}`);
  await main(page).getByRole("link", { name: "Truck load L-0042" }).click();
  await expect(
    page.getByRole("heading", { name: "Load L-0042, Truck 1" }),
  ).toBeVisible();
  await expect(seen(page, "Collecting.")).toBeVisible();
  await expectGoodLayout(page, "load-open");

  await main(page).getByRole("link", { name: "M-1026", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Grease waste manifest M-1026" }),
  ).toBeVisible();
  await expect(seen(page, "C. Waiting for disposal")).toBeVisible();
  await expect(
    seen(page, "Waiting for the disposal run, which fills in this part"),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Send to restaurant and county" }),
  ).toBeDisabled();
  const draft = main(page).getByRole("link", { name: "Download draft PDF" });
  const pdf = await page.request.get((await draft.getAttribute("href")) ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await expectGoodLayout(page, "manifest-waiting");

  // The office reads the manifest settings; only the owner changes them.
  await page.goto("/settings?tab=manifests");
  await expect(
    main(page).getByRole("textbox", { name: "Facility name" }),
  ).toBeDisabled();
  await expect(seen(page, "No copy: not a city")).toBeVisible();
});

test("the office checks the gallons and closes a load", async ({ page }) => {
  await logInAs(page, "drashya@example.com");
  if (test.info().project.name === "phone") {
    // L-0041: the facility received 4 gallons less than collected.
    await page.goto("/loads");
    await main(page)
      .getByRole("link", { name: "Review and close load" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Load L-0041, Truck 2" }),
    ).toBeVisible();
    await expect(
      seen(page, /4 gallons less than collected: add a note/),
    ).toBeVisible();
    await expectGoodLayout(page, "load-to-close");
    await page.getByRole("button", { name: "Close load" }).click();
    await expect(
      page.getByText(
        "The facility received 4 gallons less than collected. Say why before closing.",
      ),
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "Why the gallons differ" })
      .fill("The scale at the plant reads low. Checked with Dale.");
    await page.getByRole("button", { name: "Close load" }).click();
    await expect(seen(page, /^Closed .* by Drashya\./)).toBeVisible();
    await expect(
      seen(page, "The scale at the plant reads low. Checked with Dale."),
    ).toBeVisible();
    return;
  }

  // Truck 2 is empty: the office opens a load for gallons already on it.
  await page.goto("/loads");
  await page.getByRole("button", { name: "Open new load" }).click();
  await page.getByRole("combobox", { name: "Truck" }).selectOption({
    label: "Truck 2, 600 gal",
  });
  await page
    .getByRole("textbox", { name: "Gallons already on the truck" })
    .fill("120");
  await page
    .getByRole("textbox", { name: "Note, optional" })
    .fill("Left from Friday");
  await page.getByRole("button", { name: "Open load" }).click();
  await expect(
    page.getByRole("heading", { name: /^Load L-\d+, Truck 2$/ }),
  ).toBeVisible();
  const loadId = new URL(page.url()).pathname.split("/")[2] ?? "";
  await expect(seen(page, "Left from Friday")).toBeVisible();

  // The office records the disposal from the paper ticket.
  await page.getByRole("button", { name: "Record the disposal" }).click();
  await page.getByRole("textbox", { name: /^Gallons received/ }).fill("118");
  await page.getByRole("textbox", { name: "Ticket number" }).fill("T-60001");
  await page
    .getByRole("textbox", { name: "Facility operator" })
    .fill("Dale Moore");
  await page
    .getByRole("combobox", { name: "Taken by" })
    .selectOption({ label: "Drashya" });
  await page.getByRole("button", { name: "Save disposal" }).click();
  await expect(seen(page, "Emptied, to close")).toBeVisible();
  await expect(
    seen(page, /sign the disposal report on the technician/),
  ).toBeVisible();
  await page.getByLabel("Add ticket photo").setInputFiles({
    name: "ticket.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(
    main(page).getByRole("img", { name: /^Ticket of load L-/ }),
  ).toBeVisible();

  // Drashya drives Truck 2: both sign on the phone.
  await logInAs(page, "drashya@example.com", USER_SITE);
  for (const [role, name] of [
    ["hauler", "Drashya"],
    ["operator", "Dale Moore"],
  ]) {
    const answer = await page.request.put(
      `${USER_SITE}/api/v1/tech/loads/${loadId}/signatures/${role}?name=${encodeURIComponent(name ?? "")}`,
      {
        headers: { "content-type": "image/png", "x-file-name": "sign.png" },
        data: PNG,
      },
    );
    expect(answer.ok(), await answer.text()).toBe(true);
  }
  await page.reload();
  await expect(
    seen(page, /^Signed by the hauler and the facility operator\./),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Why the gallons differ" })
    .fill("Two gallons stayed in the hose.");
  await page.getByRole("button", { name: "Close load" }).click();
  await expect(seen(page, /^Closed .* by Drashya\./)).toBeVisible();
  await expectGoodLayout(page, "load-closed");
});

test("the office sends a finished manifest", async ({ page }) => {
  // The sample company and facility still hold placeholders like [NUMBER]:
  // the state would get them as they are, so the manifest waits.
  const label = test.info().project.name === "phone" ? "M-1024" : "M-1025";
  await logInAs(page, "mitul@example.com");
  await page.goto("/loads");
  await main(page).getByRole("link", { name: label, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: `Grease waste manifest ${label}` }),
  ).toBeVisible();
  const answer = await page.request.patch("/api/v1/company", {
    data: {
      address: "1 Main St",
      city: "Fort Myers",
      zip: "33901",
      county: "Lee",
      phone: "239-555-0100",
      licenseNumber: "GH-1",
      contactName: "Mitul",
      contactEmail: "office@gator.example",
    },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
  const manifestUrl = page.url();
  // The owner fills in the facility: saving the same details again is fine.
  await page.goto("/settings?tab=manifests");
  const facility = main(page).locator("section", {
    has: page.getByRole("heading", { name: "Disposal facility" }),
  });
  const fields: [string, string][] = [
    ["Facility name", "Lee County Grease Facility"],
    ["Phone", "239-555-0190"],
    ["Address", "10 Plant Rd"],
    ["Zip code", "33905"],
    ["Contact name", "Dale Moore"],
  ];
  for (const [name, value] of fields) {
    await facility.getByRole("textbox", { name, exact: true }).fill(value);
  }
  await facility.getByRole("button", { name: "Save" }).click();
  await expect(facility.getByRole("status")).toHaveText("Saved");
  await expectGoodLayout(page, "settings-manifests");
  await page.goto(manifestUrl);
  await expect(
    page.getByRole("heading", { name: `Grease waste manifest ${label}` }),
  ).toBeVisible();
  await expect(seen(page, "Before it can be sent")).toHaveCount(0);

  await logInAs(page, "drashya@example.com");
  await page.reload();
  await page
    .getByRole("button", { name: "Send to restaurant and county" })
    .click();
  const dialog = page.getByRole("dialog", { name: `Send ${label}` });
  await expect(dialog.getByText(/ County: \S+@\S+/)).toBeVisible();
  await dialog.getByRole("button", { name: "Send by email" }).click();
  // Email is off for these tests: nothing goes out, the office delivers it.
  await expect(
    dialog.getByText(/Email is switched off, so nothing was sent/),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Mark as delivered by hand" })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    seen(page, /^Marked as delivered by hand on .* by Drashya\./),
  ).toBeVisible();
  const sent = main(page).getByRole("link", { name: "Download PDF" });
  const pdf = await page.request.get((await sent.getAttribute("href")) ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await expectGoodLayout(page, "manifest-sent");

  await page.goto("/loads?view=sent");
  await expect(
    main(page).getByRole("link", { name: label, exact: true }),
  ).toBeVisible();
});
