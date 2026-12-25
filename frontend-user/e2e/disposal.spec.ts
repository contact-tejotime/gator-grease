import { expect, type Page } from "@playwright/test";
import { expectGoodLayout, logInAs, OFFICE_SITE, test } from "./helpers";

/*
 * Technician 6: the disposal run. The technician records what the facility
 * received, photographs the ticket, and both sign: that fills part C of
 * every manifest on the load.
 */

/** A tiny real picture of the ticket. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);

type Loads = {
  trucks: {
    id: string;
    name: string;
    openLoad: { id: string; label: string; collectedGallons: number } | null;
  }[];
};

/**
 * The open load of a truck, opened by the office when the truck is empty.
 * Other tests complete jobs too, so the gallons on it may vary.
 */
async function openLoadOf(page: Page, truck: string) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const read = async () => {
    const answer = await page.request.get(`${OFFICE_SITE}/api/v1/loads`);
    expect(answer.ok()).toBe(true);
    return ((await answer.json()) as Loads).trucks.find(
      (item) => item.name === truck,
    );
  };
  const found = await read();
  if (found?.openLoad) return found.openLoad;
  const answer = await page.request.post(`${OFFICE_SITE}/api/v1/loads`, {
    data: { truckId: found?.id, gallons: 150, note: "Left from Friday" },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
  const again = await read();
  if (!again?.openLoad) throw new Error(`No open load on ${truck}`);
  return again.openLoad;
}

/** Draws a line in a signature box with the mouse. */
async function sign(page: Page, label: string) {
  const pad = page.getByRole("img", { name: new RegExp(label) });
  // Away from the footer, which stays over the bottom of a phone screen.
  await pad.evaluate((element) => element.scrollIntoView({ block: "center" }));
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

test("the technician records the disposal run with the ticket and both signatures", async ({
  page,
}) => {
  // Each screen size empties its own truck: Luis drives Truck 1, Drashya
  // Truck 2.
  const phone = test.info().project.name === "phone";
  const [truck, email, name] = phone
    ? ["Truck 1", "luis@example.com", "Luis Ramos"]
    : ["Truck 2", "drashya@example.com", "Drashya"];
  const load = await openLoadOf(page, truck);
  const collected = load.collectedGallons;

  await logInAs(page, email);
  await page.goto("/tech");
  await page
    .getByRole("link", { name: `Record the disposal run, load ${load.label}` })
    .click();
  await expect(
    page.getByRole("heading", { name: "Disposal run" }),
  ).toBeVisible();
  await expect(
    page.getByText(`${collected.toLocaleString("en-US")} gallons collected`),
  ).toBeVisible();
  await expectGoodLayout(page, "tech-disposal");

  // Saving checks what is missing before anything is sent.
  await page.getByRole("button", { name: "Save disposal" }).click();
  await expect(
    page.getByText("Type the gallons the facility received."),
  ).toBeVisible();

  await page
    .getByRole("textbox", { name: "Gallons received, from the ticket" })
    .fill(String(collected - 4));
  await expect(page.getByText("4 gallons less than collected.")).toBeVisible();
  await page.getByRole("textbox", { name: "Ticket number" }).fill("T-60100");
  await page.getByLabel("Take a photo of the ticket").setInputFiles({
    name: "ticket.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(
    page.getByRole("img", { name: `Ticket of load ${load.label}` }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Your printed name" }),
  ).toHaveValue(name);
  await sign(page, "Your signature");
  await page
    .getByRole("textbox", { name: "Facility operator, printed name" })
    .fill("Dale Moore");
  await sign(page, "Facility operator signature");
  await page
    .getByRole("textbox", { name: "Note, optional" })
    .fill("The scale at the plant reads low.");
  await page.getByRole("button", { name: "Save disposal" }).click();

  await expect(
    page.getByRole("heading", { name: "Disposal saved" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      `${collected.toLocaleString("en-US")} gallons collected, ${(collected - 4).toLocaleString("en-US")} received.`,
    ),
  ).toBeVisible();
  await expect(page.getByText("Ticket T-60100. Signed by both.")).toBeVisible();
  await expectGoodLayout(page, "tech-disposal-saved");

  // The office sees the load emptied, waiting to be checked and closed.
  const view = await page.request.get(`${OFFICE_SITE}/api/v1/loads/${load.id}`);
  expect(view.ok()).toBe(true);
  const { load: saved } = (await view.json()) as {
    load: { status: string; gapGallons: number; signed: boolean };
  };
  expect(saved).toMatchObject({
    status: "disposed",
    gapGallons: 4,
    signed: true,
  });
});
