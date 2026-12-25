import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  newEmail,
  OFFICE_SITE,
  PASSWORD,
  test,
  watchErrors,
} from "./helpers";

const NEW_PASSWORD = "a password for the new person";

/** Invites someone from the Settings page and returns the link. */
async function invite(page: Page, name: string, email: string, portal: string) {
  const form = page.locator("#invite-staff");
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Mobile").fill("(239) 555-0123");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Portal").selectOption({ label: portal });
  await form.getByRole("button", { name: "Send invite" }).click();
  const link = page.getByLabel(`Invite link for ${name}`);
  await expect(link).toBeVisible();
  return link.inputValue();
}

const rowOf = (page: Page, name: string) =>
  page.getByRole("row").filter({ hasText: name });

test("the owner invites a technician, who starts on a phone", async ({
  page,
  browser,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  await expect(rowOf(page, "Luis Ramos")).toContainText("Active");
  await expect(rowOf(page, "Jay")).toContainText("Invite sent");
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

test("the owner changes a person and makes a password link", async ({
  page,
  browser,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/settings");
  const email = newEmail();
  const name = `Kim ${crypto.randomUUID().slice(0, 6)}`;
  const link = await invite(page, name, email, "Office");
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
  // Office staff see the list, without any way to change it.
  await expect(rowOf(desk, "Luis Ramos")).toBeVisible();
  await expect(desk.locator("main").getByRole("button")).toHaveCount(0);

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
  await dialog
    .getByLabel("Portal")
    .selectOption({ label: "Office and technician" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rowOf(page, name)).toContainText("Office and technician");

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
  const link = await invite(page, "Pat Lee", email, "Office");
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
