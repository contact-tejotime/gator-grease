import { expect, test as base, type Page } from "@playwright/test";

export const PASSWORD = "e2e sample password";
export const OFFICE_SITE = "http://localhost:3100";
export const USER_SITE = "http://localhost:3101";

/** Fails a test when the page logs an error or throws one. */
export const test = base.extend<{ noErrors: undefined }>({
  noErrors: [
    async ({ page }, use) => {
      const problems = watchErrors(page);
      await use(undefined);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export function watchErrors(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // Chrome logs every 4xx answer. The tests check those on purpose.
    const expected = message.text().startsWith("Failed to load resource");
    if (message.type() === "error" && !expected) problems.push(message.text());
  });
  return problems;
}

/** Logs in through the API, which sets the cookie of this browser. */
export async function logInAs(page: Page, email: string, site = "") {
  const answer = await page.request.post(`${site}/api/v1/auth/login`, {
    data: { email, password: PASSWORD },
  });
  expect(answer.status()).toBe(204);
}

/** A name no other test uses. */
export const unique = (name: string) =>
  `${name} ${crypto.randomUUID().slice(0, 6)}`;

export const newEmail = () => `${crypto.randomUUID()}@example.com`;

/*
 * Next.js keeps the page someone came from in the document, hidden, and has an
 * alert element of its own. These find the one a person sees.
 */
export const emailIn = (page: Page) =>
  page.getByRole("textbox", { name: "Email" });
export const errorIn = (page: Page) => page.locator(".notice--error:visible");

/** The page must fit the screen, and every control must be easy to tap. */
export async function expectGoodLayout(page: Page, name: string) {
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
  const { width, wide, small } = await page.evaluate(() => {
    const controls = document.querySelectorAll<HTMLElement>(
      "button, input, select, .btn, nav a",
    );
    return {
      width: document.documentElement.clientWidth,
      wide: document.documentElement.scrollWidth,
      small: [...controls]
        .filter((element) => element.offsetParent !== null)
        .filter((element) => element.offsetHeight < 40)
        .map((element) => element.outerHTML.slice(0, 120)),
    };
  });
  expect(wide, "the page scrolls sideways").toBeLessThanOrEqual(width);
  if (width < 720) expect(small, "controls that are hard to tap").toEqual([]);
  await page.screenshot({
    path: `test-results/screens/${name}-${width}.png`,
    fullPage: true,
  });
}
