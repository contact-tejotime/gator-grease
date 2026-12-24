import { expect, type Page } from "@playwright/test";
import {
  expectGoodLayout,
  logInAs,
  OFFICE_SITE,
  test,
  unique,
} from "./helpers";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

/** The office makes a customer and sends a quote. Gives its link. */
async function sendQuote(page: Page) {
  await logInAs(page, "drashya@example.com", OFFICE_SITE);
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`${OFFICE_SITE}/api/v1${path}`, {
      data,
    });
    expect(answer.ok(), await answer.text()).toBe(true);
    return (await answer.json()) as Record<string, unknown>;
  };
  const name = unique("Heron Diner");
  const { locationId } = await post("/customers", {
    name,
    documentsEmail: "lin@heron.example",
    location: {
      name,
      address: "9 Beach Rd",
      city: "Naples",
      county: "Collier",
      traps: [{ kind: "inside_trap", capacityGallons: 100 }],
    },
  });
  const { job } = await post("/jobs", { locationId, frequency: "monthly" });
  const { id } = job as { id: string };
  const { url } = await post(`/jobs/${id}/send-quote`, {
    email: null,
    mobile: null,
  });
  return { name, path: new URL(url as string).pathname };
}

test("a customer asks, accepts and picks a time, without a login", async ({
  page,
}) => {
  const { name, path } = await sendQuote(page);
  await page.context().clearCookies();
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: `Quote for ${name}` }),
  ).toBeVisible();
  await expect(page.getByText("Each visit, tax included")).toBeVisible();
  await expect(page.getByText("$220.00").last()).toBeVisible();
  await expectGoodLayout(page, "quote");

  const pdf = await page.request.get(
    (await page
      .getByRole("link", { name: "Download the PDF" })
      .getAttribute("href")) ?? "",
  );
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  await button(page, "Ask a question").click();
  await page
    .getByRole("textbox", { name: "Your question" })
    .fill("Can you come on Sundays?");
  await expectGoodLayout(page, "quote-question");
  await button(page, "Send").click();
  await expect(page.getByText("Your question is with us.")).toBeVisible();

  await button(page, "Accept quote").click();
  await expect(page.getByText("Type your full name.")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Type your full name to accept" })
    .fill("Lin Chen");
  await button(page, "Accept quote").click();
  await expect(page).toHaveURL(`${path}/accepted`);
  await expect(page.getByText("Thank you, Lin.")).toBeVisible();
  await button(page, "Mornings").click();
  await expect(button(page, "Mornings")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expectGoodLayout(page, "quote-accepted");

  // The first link now leads to the answer, and the choice was kept.
  await page.goto(path);
  await expect(page).toHaveURL(`${path}/accepted`);
  await expect(button(page, "Mornings")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a wrong link says so", async ({ page }) => {
  await page.goto(`/quote/${"x".repeat(43)}`);
  await expect(
    page.getByRole("heading", { name: "This link does not work anymore" }),
  ).toBeVisible();
  await expectGoodLayout(page, "quote-dead");
});
