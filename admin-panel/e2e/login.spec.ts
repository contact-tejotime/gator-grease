import { expect } from "@playwright/test";
import {
  emailIn,
  errorIn,
  expectGoodLayout,
  logInAs,
  PASSWORD,
  test,
  USER_SITE,
} from "./helpers";

test("a visitor logs in and lands on the page they asked for", async ({
  page,
}) => {
  await page.goto("/account?tab=1");
  await expect(page).toHaveURL("/login?next=%2Faccount%3Ftab%3D1");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expectGoodLayout(page, "login");

  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Enter your password.")).toBeVisible();

  await emailIn(page).fill("mitul@example.com");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(errorIn(page)).toHaveText(
    "The email or the password is not right.",
  );

  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/account?tab=1");
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await expectGoodLayout(page, "account");

  await page.goto("/login");
  await expect(page).toHaveURL("/settings");
});

test("a technician is sent to the other site", async ({ page }) => {
  await page.goto("/login");
  await emailIn(page).fill("luis@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("link", { name: "Go there" })).toHaveAttribute(
    "href",
    `${USER_SITE}/login`,
  );
});

test("a link never leads to another web site", async ({ page }) => {
  for (const next of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
  ]) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await emailIn(page).fill("mitul@example.com");
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL("/settings");
    await page.context().clearCookies();
  }
});

test("a lost connection shows a message and keeps the form", async ({
  page,
}) => {
  await page.goto("/login");
  await page.route("**/api/v1/auth/login", (route) => route.abort());
  await emailIn(page).fill("mitul@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(errorIn(page)).toContainText("No connection");
  await expect(emailIn(page)).toHaveValue("mitul@example.com");
});

test("forgot password gives the same answer for every email", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page).toHaveURL("/forgot-password");
  await expectGoodLayout(page, "forgot-password");
  await emailIn(page).fill("nobody@example.com");
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If this email has a login",
  );
});

test("a link that does not work says so", async ({ page }) => {
  for (const path of ["/invite/", "/reset-password/"]) {
    await page.goto(path + "x".repeat(43));
    await expect(
      page.getByRole("heading", { name: "This link does not work anymore" }),
    ).toBeVisible();
  }
  await expectGoodLayout(page, "dead-link");
});

test("log out ends the login", async ({ page }) => {
  await logInAs(page, "drashya@example.com");
  await page.goto("/settings");
  await page.getByRole("link", { name: "Your account, Drashya" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/settings");
  await expect(page).toHaveURL("/login?next=%2Fsettings");
});

test("an unknown address shows the not found page", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/nothing-here");
  await expect(
    page.getByRole("heading", { name: "This page does not exist" }),
  ).toBeVisible();
  await expectGoodLayout(page, "not-found");
});

test("a post from another web site is refused", async ({ page }) => {
  await logInAs(page, "mitul@example.com");
  const answer = await page.request.post("/api/v1/auth/logout", {
    headers: { origin: "https://evil.example" },
  });
  expect(answer.status()).toBe(403);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});
