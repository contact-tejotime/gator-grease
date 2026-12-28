import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "../../src/db/schema/index.ts";
import { mailcrmRouter } from "../../src/modules/mailcrm/index.ts";
import { setMailcrmCompany } from "../../src/modules/mailcrm/platform/company.ts";
import { createTestApp, errorOf, type TestUser } from "../helpers.ts";

/*
 * Every MailCRM address against every kind of caller. test/access.test.ts only knows the routes
 * that app.ts exports; MailCRM has its own router behind one gate (mount.ts).
 */

type Method = "get" | "post" | "put" | "patch" | "delete";

const test = await createTestApp();
let admin: TestUser,
  otherAdmin: TestUser,
  technician: TestUser,
  customer: TestUser;

beforeAll(async () => {
  const company = await test.createCompany();
  setMailcrmCompany(company);
  admin = await test.createUser(company.id, ["admin"]);
  technician = await test.createUser(company.id, ["technician"]);
  customer = await test.createUser(company.id, ["customer"]);
  otherAdmin = await test.createUser(
    (await test.createCompany("Other Grease")).id,
    ["admin"],
  );
});

const routes = mailcrmRouter.stack.flatMap(({ route }) =>
  route
    ? route.stack.slice(0, 1).map(({ method }) => ({
        method: method as Method,
        url: `/mailcrm${route.path.replaceAll(/:\w+/g, "00000000-0000-4000-8000-000000000000")}`,
      }))
    : [],
);

it("has all of MailCRM's addresses", () => {
  expect(routes.length).toBeGreaterThan(150);
});

describe.each(routes)("$method $url", ({ method, url }) => {
  it("is for this company's admins only", async () => {
    for (const site of ["admin", "user", null] as const)
      expect((await test.guest(site)(method, url)).status).toBe(401);
    for (const [caller, status] of [
      [technician, 403],
      [customer, 403],
      [otherAdmin, 404],
    ] as const)
      expect((await (await test.as(caller))(method, url)).status).toBe(status);
  });
});

it("lets an admin in", async () => {
  const call = await test.as(admin);
  for (const url of [
    "/campaigns",
    "/mailboxes",
    "/leads",
    "/unibox",
    "/notifications",
    "/health",
    "/settings/server-info",
  ])
    expect((await call("get", `/mailcrm${url}`)).status, url).toBe(200);
  const missing = await call("get", "/mailcrm/no-such-address");
  expect(missing.status).toBe(404);
  expect(errorOf(missing).code).toBe("NOT_FOUND");
});

it("stops an API key when its admin loses access", async () => {
  const call = await test.as(admin);
  const made = await call("post", "/mailcrm/settings/api-keys", {
    name: "n8n",
    scopes: ["campaigns:read"],
  });
  expect(made.status).toBe(201);
  const { key } = made.body as { key: string };
  const withKey = () =>
    test.guest("user")("get", "/mailcrm-api/campaigns").set("x-api-key", key);
  expect((await withKey()).status).toBe(200);
  expect(
    (await test.guest("user")("get", "/mailcrm-api/campaigns")).status,
  ).toBe(401);
  await test.db
    .update(users)
    .set({ status: "revoked" })
    .where(eq(users.id, admin.id));
  expect((await withKey()).status).toBe(401);
});

it("keeps the public addresses open", async () => {
  const page = await test.guest(null)("get", "/public/mailcrm/u/preview");
  expect(page.status).toBe(200);
  expect(page.text).toContain("Preview link");
});
