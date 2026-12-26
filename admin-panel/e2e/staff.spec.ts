import { expect, type Page } from "@playwright/test";
import {
  errorIn,
  expectGoodLayout,
  get,
  logInAs,
  newEmail,
  newWorkOrder,
  OFFICE_SITE,
  PASSWORD,
  post,
  type Suggestion,
  test,
  unique,
  watchErrors,
} from "./helpers";

const NEW_PASSWORD = "a password for the new person";

/** Invites someone from the Settings page and returns the link. */
async function invite(page: Page, name: string, email: string, role: string) {
  const form = page.locator("#invite-staff");
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Mobile").fill("(239) 555-0123");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Role").selectOption({ label: role });
  await form.getByRole("button", { name: "Send invite" }).click();
  const link = page.getByLabel(`Invite link for ${name}`);
  await expect(link).toBeVisible();
  return link.inputValue();
}

const rowOf = (page: Page, name: string) =>
  page.getByRole("row").filter({ hasText: name });

test("an admin invites a technician, who starts on a phone", async ({
  page,
  browser,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  await expect(rowOf(page, "Luis Ramos")).toContainText("Active");
  await expect(rowOf(page, "Jay")).toContainText("Invite sent");
  await expect(
    page.locator("#invite-staff").getByLabel("Role").getByRole("option"),
  ).toHaveText(["Technician", "Admin"]);
  await expectGoodLayout(page, "settings");

  const name = `Sam ${crypto.randomUUID().slice(0, 6)}`;
  const link = await invite(page, name, newEmail(), "Technician");
  // Email and texts are off in the tests: that is a note, never an error.
  await expect(page.getByRole("status").first()).toContainText(
    "Nothing was sent",
  );
  await expect(rowOf(page, name)).toContainText("Invite not sent");
  await expectGoodLayout(page, "settings-invited");

  const phone = await (await browser.newContext()).newPage();
  const problems = watchErrors(phone);
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.goto(link);
  await expect(
    phone.getByRole("heading", { name: `Welcome, ${name}` }),
  ).toBeVisible();
  await expectGoodLayout(phone, "invite-technician");
  await phone.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await phone.getByLabel("New password again").fill("something else");
  await phone.getByRole("button", { name: "Save and log in" }).click();
  await expect(
    phone.getByText("The two passwords are not the same."),
  ).toBeVisible();
  await phone.getByLabel("New password again").fill(NEW_PASSWORD);
  await phone.getByRole("button", { name: "Save and log in" }).click();
  await expect(phone.getByRole("heading", { name: "Hi Sam" })).toBeVisible();

  await page.reload();
  await expect(rowOf(page, name)).toContainText("Active");

  // Revoking logs the phone out on its next page.
  await page
    .getByRole("button", { name: `Revoke the access of ${name}` })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("logged out on every device");
  await expectGoodLayout(page, "settings-revoke");
  await dialog.getByRole("button", { name: "Revoke access" }).click();
  await expect(rowOf(page, name)).toContainText("Revoked");
  await phone.reload();
  await expect(phone).toHaveURL(/\/login\?next=%2Ftech$/);

  await page
    .getByRole("button", { name: `Restore the access of ${name}` })
    .click();
  await expect(rowOf(page, name)).toContainText("Active");
  expect(problems).toEqual([]);
  await phone.context().close();
});

test("an admin deletes a person, once their visits are moved", async ({
  page,
  browser,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  await expect(rowOf(page, "Luis Ramos")).toBeVisible();
  // Nobody deletes their own login.
  await expect(page.getByRole("button", { name: "Delete Mitul" })).toHaveCount(
    0,
  );

  const dialog = page.getByRole("dialog");
  const result = page.getByRole("status").first();
  const name = unique("Lee");
  const ask = async () => {
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await expect(dialog).toContainText("You cannot undo this.");
  };
  const remove = async () => {
    await ask();
    await dialog.getByRole("button", { name: "Delete" }).click();
  };

  // Someone who never started is gone completely, and the email is free.
  const email = newEmail();
  await invite(page, name, email, "Technician");
  await ask();
  await expectGoodLayout(page, "settings-delete");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rowOf(page, name)).toBeVisible();
  await remove();
  await expect(result).toHaveText(`${name} is deleted.`);
  await expect(rowOf(page, name)).toHaveCount(0);

  // Invited again with the same email, this person starts and gets a visit.
  const link = await invite(page, name, email, "Technician");
  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await phone.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await phone.getByLabel("New password again").fill(NEW_PASSWORD);
  await phone.getByRole("button", { name: "Save and log in" }).click();
  await expect(phone.getByRole("heading", { name: "Hi Lee" })).toBeVisible();
  const { staff } = (await get(page, "/staff")) as {
    staff: { id: string; name: string }[];
  };
  const { jobId } = await newWorkOrder(page);
  const { options } = (await get(
    page,
    `/dispatch/suggestions?jobId=${jobId}`,
  )) as { options: Suggestion[] };
  const { booking } = (await post(page, "/bookings", {
    jobId,
    technicianId: staff.find((member) => member.name === name)?.id,
    truckId: null,
    date: options[0]?.date,
    time: options[0]?.time,
  })) as { booking: { id: string } };

  await remove();
  await expect(errorIn(page)).toHaveText(
    `${name} still has 1 open booking on the dispatch board. Give it to someone else first, then delete.`,
  );
  await expect(rowOf(page, name)).toBeVisible();
  await expectGoodLayout(page, "settings-delete-refused");

  await post(page, `/bookings/${booking.id}/cancel`, {});
  await remove();
  await expect(result).toHaveText(
    `${name} is deleted. Past records keep the name.`,
  );
  await expect(rowOf(page, name)).toHaveCount(0);
  await phone.reload();
  await expect(phone).toHaveURL(/\/login\?next=%2Ftech$/);
  await phone.context().close();
});

test("an admin changes a person and makes a password link", async ({
  page,
  browser,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  const email = newEmail();
  const name = `Kim ${crypto.randomUUID().slice(0, 6)}`;
  const link = await invite(page, name, email, "Admin");
  expect(link).toContain(`${OFFICE_SITE}/invite/`);

  const desk = await (await browser.newContext()).newPage();
  await desk.goto(link);
  await desk.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await desk.getByLabel("New password again").fill(NEW_PASSWORD);
  await desk.getByRole("button", { name: "Save and log in" }).click();
  // A new login opens on the dashboard.
  await expect(desk.getByRole("heading", { level: 1 })).toHaveText(/, Kim$/);
  await desk.goto(`${OFFICE_SITE}/settings`);
  await expect(desk.getByRole("heading", { name: "Settings" })).toBeVisible();
  // Every admin can change the staff, not only the first one.
  await expect(
    desk.getByRole("button", { name: "Edit Luis Ramos" }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await expectGoodLayout(page, "settings-edit");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: `Edit ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Mobile").fill("123");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter a 10-digit number")).toBeVisible();
  await dialog.getByLabel("Mobile").fill("239-555-0177");
  const role = dialog.getByLabel("Role");
  await expect(role).toHaveValue("admin");
  await role.selectOption({ label: "Technician" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rowOf(page, name)).toContainText("Technician");
  // This site is closed to a technician, from the next click on.
  await desk.reload();
  await expect(desk).toHaveURL(/\/login\?next=%2Fsettings$/);

  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await role.selectOption({ label: "Admin" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rowOf(page, name)).toContainText("Admin");

  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await page
    .getByRole("button", { name: "Make a link to choose a new one" })
    .click();
  const reset = await page.getByLabel(`Password link for ${name}`).inputValue();
  await desk.goto(reset);
  await expect(desk.getByRole("heading", { name: `Hi ${name}` })).toBeVisible();
  await desk.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await desk.getByLabel("New password again").fill(PASSWORD);
  await desk.getByRole("button", { name: "Save and log in" }).click();
  await expect(desk).toHaveURL(`${OFFICE_SITE}/`);
  await desk.context().close();

  await logInAs(page, email);
});

test("an email that is taken is marked on the form", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  const form = page.locator("#invite-staff");
  await form.getByLabel("Name").fill("Second Luis");
  await form.getByLabel("Email").fill("luis@example.com");
  await form.getByRole("button", { name: "Send invite" }).click();
  await expect(form.getByText("This email already has a login.")).toBeVisible();
  await expect(form.getByLabel("Name")).toHaveValue("Second Luis");
});

test("someone changes their own password", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  const email = newEmail();
  const link = await invite(page, "Pat Lee", email, "Admin");
  await page.context().clearCookies();
  await page.goto(link);
  await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("New password again").fill(PASSWORD);
  await page.getByRole("button", { name: "Save and log in" }).click();
  await page.getByRole("link", { name: "Your account, Pat Lee" }).click();

  await page.getByLabel("Current password").fill("wrong password");
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("New password again").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(
    page.getByText("This is not your current password."),
  ).toBeVisible();

  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status")).toContainText("Password changed");
  await expect(page.getByLabel("Current password")).toHaveValue("");
});
