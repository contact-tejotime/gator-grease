import { expect } from "@playwright/test";
import { expectGoodLayout, logInAs, test, unique } from "./helpers";

test("an admin builds a form; once removed it is only read", async ({
  page,
}) => {
  await logInAs(page, "mitul@example.com");
  await page.goto("/forms");
  await expect(
    page.getByRole("heading", { name: "Forms", level: 1 }),
  ).toBeVisible();
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: "Grease trap service report" }),
  ).toBeVisible();
  await expectGoodLayout(page, "forms");

  // A new form starts with the 23 questions of the design.
  const name = unique("Interceptor report");
  await page.getByRole("button", { name: "Add form" }).click();
  await page.getByRole("textbox", { name: "Form name" }).fill(name);
  await page.getByRole("button", { name: "Add form" }).last().click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const table = page.locator("main table:visible");
  await expect(table.locator("tbody tr")).toHaveCount(23);
  await expectGoodLayout(page, "form-builder");

  // A system question keeps its type; it can go like any other.
  await table.getByRole("button", { name: "Trap 1 gallons removed" }).click();
  await expect(
    page.getByRole("combobox", { name: "Answer type" }),
  ).toBeDisabled();
  await table.getByRole("button", { name: "Driver name" }).click();
  await page.getByRole("button", { name: "Remove question" }).click();
  await expect(table.locator("tbody tr")).toHaveCount(22);
  await expect(table.getByRole("button", { name: "Driver name" })).toHaveCount(
    0,
  );

  // A new question with options, after question 17.
  await table.getByRole("button", { name: "Service result" }).click();
  await page.getByRole("button", { name: "Add question" }).click();
  await page
    .getByRole("textbox", { name: "Question text" })
    .fill("Grease color");
  await page
    .getByRole("combobox", { name: "Answer type" })
    .selectOption("single_choice");
  await page
    .getByRole("textbox", { name: "Options, one on each line" })
    .fill("Light\nDark\nBlack");
  await page.getByRole("checkbox", { name: "Answer is required" }).uncheck();
  await page.getByRole("button", { name: "Save form" }).click();
  await expect(page.getByText("Saved as version 2.")).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(23);
  await expect(table.locator("tbody tr").nth(17)).toContainText("Grease color");

  // An empty option list is refused, at the question.
  await table.getByRole("button", { name: "Grease color" }).click();
  await page
    .getByRole("textbox", { name: "Options, one on each line" })
    .fill("");
  await page.getByRole("button", { name: "Save form" }).click();
  await expect(page.getByText("Add the options to choose from.")).toBeVisible();

  // Reports made with a removed form still show it. Nothing changes it.
  const url = page.url();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Remove form" }).click();
  await expect(page).toHaveURL("/forms");
  await page.goto(url);
  await expect(page.getByText("This form was removed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save form" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Form name" })).toBeDisabled();
});
