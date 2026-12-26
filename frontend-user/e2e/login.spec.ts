import { expect } from "@playwright/test";
import {
  emailIn,
  expectGoodLayout,
  logInAs,
  OFFICE_SITE,
  PASSWORD,
  test,
} from "./helpers";

test("a technician logs in and sees today", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/login");
  await expectGoodLayout(page, "login");
  await emailIn(page).fill("luis@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page).toHaveURL("/tech");
  await expect(page.getByRole("heading", { name: "Hi Luis" })).toBeVisible();
  // The date in Florida, whatever the clock of this computer says.
  const today = new Date().toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
  });
  await expect(page.locator(".mobile__header")).toContainText(today);
  await expectGoodLayout(page, "tech");

  await page.getByRole("link", { name: "Your account, Luis Ramos" }).click();
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await expectGoodLayout(page, "account");
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL("/tech");
});

test("a customer logs in and sees the portal", async ({ page }) => {
  await page.goto("/login");
  await emailIn(page).fill("maria@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/portal");
  await expect(
    page.getByRole("heading", { name: "Your locations" }),
  ).toBeVisible();
  await expect(
    page.getByText("Maria Lopez").filter({ visible: true }),
  ).toBeVisible();
  await expectGoodLayout(page, "portal-login");
});

test("each role opens only its own pages", async ({ page }) => {
  const missing = page.getByRole("heading", {
    name: "This page does not exist",
  });
  await logInAs(page, "luis@example.com");
  await page.goto("/portal");
  await expect(missing).toBeVisible();
  await expectGoodLayout(page, "not-found");

  await logInAs(page, "maria@example.com");
  await page.goto("/tech");
  await expect(missing).toBeVisible();
});

test("an admin logs in here too, as a technician", async ({ page }) => {
  await page.goto("/login");
  await emailIn(page).fill("mitul@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/tech");
  await expect(page.getByRole("heading", { name: "Hi Mitul" })).toBeVisible();
});

test("a login from the office site does not open this one", async ({
  page,
}) => {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  await page.goto("/tech");
  await expect(page).toHaveURL("/login?next=%2Ftech");
});

test("log out ends the login", async ({ page }) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/account");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/tech");
  await expect(page).toHaveURL("/login?next=%2Ftech");
});

test("forgot password and dead links work here too", async ({ page }) => {
  await page.goto("/forgot-password");
  await expectGoodLayout(page, "forgot-password");
  await emailIn(page).fill("luis@example.com");
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If this email has a login",
  );

  await page.goto("/invite/" + "x".repeat(43));
  await expect(
    page.getByRole("heading", { name: "This link does not work anymore" }),
  ).toBeVisible();
  await expectGoodLayout(page, "dead-link");
});
