import { beforeAll, describe, expect, it } from "vitest";
import { routes } from "../src/app.ts";
import { customers } from "../src/db/schema/index.ts";
import { access, route, type Route } from "../src/http/route.ts";
import { homeSite, ROLES, type Role } from "../src/lib/roles.ts";
import { createTestApp, type TestUser } from "./helpers.ts";

/*
 * Tries every route of the API with every role. A new route is covered as
 * soon as it exists.
 */

const test = await createTestApp();
const people = {} as Record<Role, TestUser>;

/** An address with made-up ids: enough to get past the router. */
const sampleUrl = (path: string) =>
  path.replaceAll(/:\w+/g, "00000000-0000-4000-8000-000000000000");

beforeAll(async () => {
  const company = await test.createCompany();
  // A portal login belongs to a customer.
  const [customer] = await test.db
    .insert(customers)
    .values({ companyId: company.id, name: "Access Diner" })
    .returning();
  for (const role of ROLES) {
    people[role] = await test.createUser(company.id, [role], {
      customerId: role === "customer" ? customer?.id : null,
    });
  }
});

const guarded = routes.flatMap((item) =>
  item.access.kind === "roles" ? [{ ...item, roles: item.access.roles }] : [],
);

describe.each(guarded)("$method $path", ({ method, path, roles }) => {
  it("refuses a visitor without a login", async () => {
    for (const site of ["admin", "user", null] as const) {
      const answer = await test.guest(site)(method, sampleUrl(path));
      expect(answer.status).toBe(401);
    }
  });

  it.each([...ROLES])("treats %s as declared", async (role) => {
    const call = await test.as(people[role]);
    const answer = await call(method, sampleUrl(path));
    if (roles.includes(role)) {
      expect([401, 403]).not.toContain(answer.status);
    } else {
      expect(answer.status).toBe(403);
    }
  });
});

describe("route rules", () => {
  it("lists only the routes that are meant to be open", () => {
    const open = routes
      .filter((item) => item.access.kind !== "roles")
      .map((item) => `${item.access.kind} ${item.method} ${item.path}`);
    expect(open).toEqual([
      "public post /auth/login",
      "public post /auth/forgot-password",
      "public post /auth/check-link",
      "public post /auth/accept-invite",
      "public post /auth/reset-password",
      "link get /public/quotes/:token",
      "link get /public/quotes/:token/pdf",
      "link post /public/quotes/:token/accept",
      "link post /public/quotes/:token/question",
      "link patch /public/quotes/:token/preferred-time",
      "link get /public/visits/:token",
      "link get /public/times/:token",
      "link post /public/times/:token/choose",
      "link get /public/invoices/:token",
      "link get /public/invoices/:token/pdf",
      "link get /public/invoices/:token/report",
      "link get /auth/view-as/:token",
    ]);
  });

  it("gives every role what the approved plan says", () => {
    const table = routes.flatMap((item) =>
      item.access.kind === "roles"
        ? [`${item.method} ${item.path}: ${item.access.roles.join(", ")}`]
        : [],
    );
    const everyone = "owner, office, technician, customer";
    expect(table).toEqual([
      `get /auth/me: ${everyone}`,
      `post /auth/logout: ${everyone}`,
      `post /auth/change-password: ${everyone}`,
      "get /staff: owner, office",
      "post /staff: owner",
      "patch /staff/:id: owner",
      "post /staff/:id/resend-invite: owner",
      "post /staff/:id/reset-link: owner",
      "post /staff/:id/revoke: owner",
      "post /staff/:id/restore: owner",
      "delete /staff/:id: owner",
      `get /files/:id: ${everyone}`,
      ...[
        "get /customers",
        "post /customers",
        "post /customers/import",
        "get /customers/:id",
        "patch /customers/:id",
        "get /customers/:id/portal-users",
        "post /customers/:id/portal-users",
        "post /customers/:id/portal-users/:userId/restore",
        "post /customers/:id/portal-users/:userId/revoke",
        "post /customers/:id/locations",
        "get /locations/:id",
        "patch /locations/:id",
        "post /locations/:id/traps",
        "patch /traps/:id",
        "delete /traps/:id",
        "put /traps/:id/photo",
        "get /authorities",
        "post /authorities",
        "patch /authorities/:id",
        "get /search",
        "get /company",
      ].map((name) => `${name}: owner, office`),
      "patch /company: owner",
      "put /company/logo: owner",
      "get /price-list: owner, office",
      "post /price-list: owner",
      "patch /price-list/:id: owner",
      "delete /price-list/:id: owner",
      "get /job-templates: owner, office",
      "post /job-templates: owner",
      "patch /job-templates/:id: owner",
      ...[
        "post /pricing/estimate",
        "get /jobs",
        "get /jobs/export.csv",
        "post /jobs",
        "get /jobs/:id",
        "patch /jobs/:id",
        "put /jobs/:id/lines",
        "post /jobs/:id/send-quote",
        "post /jobs/:id/quote-link",
        "post /jobs/:id/make-work-order",
        "post /jobs/:id/unsuccessful",
        "post /jobs/:id/cancel",
        "post /jobs/:id/message",
        "post /jobs/:id/documents",
        "get /jobs/:id/diary",
        "post /jobs/:id/diary",
        "get /saved-views",
        "post /saved-views",
        "delete /saved-views/:id",
      ].map((name) => `${name}: owner, office`),
      "get /trucks: owner, office",
      "post /trucks: owner",
      "patch /trucks/:id: owner",
      ...[
        "get /dispatch",
        "get /dispatch/suggestions",
        "post /bookings",
        "patch /bookings/:id",
        "post /bookings/:id/cancel",
        "get /hand-backs/:id",
        "post /hand-backs/:id/reschedule",
        "post /hand-backs/:id/reassign",
        "post /jobs/:id/time-offers",
        "patch /jobs/:id/queue",
        "get /queues",
      ].map((name) => `${name}: owner, office`),
      "post /queues: owner",
      "patch /queues/:id: owner",
      "get /closed-days: owner, office",
      "post /closed-days: owner",
      "delete /closed-days/:id: owner",
      ...[
        "get /tech/today",
        "get /tech/jobs/:id",
        "post /tech/jobs/:id/on-my-way",
        "post /tech/jobs/:id/start",
        "post /tech/jobs/:id/hand-back",
      ].map((name) => `${name}: technician`),
      ...[
        "get /contracts",
        "get /contracts/due",
        "get /contracts/month-load",
        "post /contracts/preview",
        "post /contracts",
        "get /contracts/:id",
        "patch /contracts/:id",
        "post /contracts/:id/renew",
        "post /contracts/:id/cancel-request",
        "post /contracts/:id/end",
        "put /contracts/:id/agreement",
      ].map((name) => `${name}: owner, office`),
      // Forms: the office may read them, only the owner changes them.
      "get /forms: owner, office",
      "post /forms: owner",
      "get /forms/:id: owner, office",
      "put /forms/:id: owner",
      "post /forms/:id/duplicate: owner",
      "delete /forms/:id: owner",
      "get /forms/:id/export: owner, office",
      ...[
        "get /tech/jobs/:id/report",
        "put /tech/jobs/:id/report/answers/:questionId",
        "put /tech/jobs/:id/damage-notes/:stage",
        "post /tech/jobs/:id/photos",
        "patch /tech/photos/:id",
        "delete /tech/photos/:id",
        "post /tech/traps/:id/confirm-size",
        "put /tech/jobs/:id/signatures/:role",
        "post /tech/jobs/:id/complete",
        "get /tech/jobs/:id/summary",
      ].map((name) => `${name}: technician`),
      ...[
        "get /jobs/:id/report",
        "get /jobs/:id/report/pdf",
        "get /jobs/:id/photos",
        "get /jobs/:id/photos.zip",
        "post /jobs/:id/photos",
      ].map((name) => `${name}: owner, office`),
      // Loads and manifests: office work. The disposal run is on the phone.
      ...[
        "get /loads",
        "post /loads",
        "get /loads/:id",
        "put /loads/:id/disposal",
        "put /loads/:id/ticket-photo",
        "post /loads/:id/close",
      ].map((name) => `${name}: owner, office`),
      ...[
        "get /tech/loads/current",
        "get /tech/loads/:id",
        "put /tech/loads/:id/disposal",
        "put /tech/loads/:id/ticket-photo",
        "put /tech/loads/:id/signatures/:role",
      ].map((name) => `${name}: technician`),
      ...[
        "get /manifests",
        "get /manifests/:id",
        "get /manifests/:id/pdf",
        "post /manifests/:id/send",
        "get /disposal-facility",
      ].map((name) => `${name}: owner, office`),
      "patch /disposal-facility: owner",
      "get /manifest-rules: owner, office",
      "patch /manifest-rules/:id: owner",
      // Invoices and payments: office work. On site, only "Take payment".
      ...[
        "get /invoices",
        "get /invoices/ready",
        "post /invoices",
        "get /invoices/:id",
        "patch /invoices/:id",
        "get /invoices/:id/pdf",
        "post /invoices/:id/send",
        "post /invoices/:id/remind",
        "post /invoices/:id/void",
        "post /invoices/:id/payments",
        "post /invoices/:id/release-report",
      ].map((name) => `${name}: owner, office`),
      ...[
        "get /tech/jobs/:id/payment",
        "post /tech/jobs/:id/payment",
        "post /tech/jobs/:id/payment/skip",
      ].map((name) => `${name}: technician`),
      // The portal: the customer's own records. The office handles requests.
      ...[
        "get /portal/overview",
        "get /portal/quotes",
        "get /portal/quotes/:id/open",
        "get /portal/invoices",
        "get /portal/invoices/:id/open",
        "get /portal/invoices/:id/pdf",
        "get /portal/history",
        "get /portal/jobs/:id/report",
        "get /portal/jobs/:id/manifest",
        "get /portal/jobs/:id/times",
        "post /portal/jobs/:id/times",
        "post /portal/service-requests",
      ].map((name) => `${name}: customer`),
      ...[
        "get /service-requests",
        "post /service-requests/:id/convert",
        "post /service-requests/:id/close",
        "post /customers/:id/view-as",
      ].map((name) => `${name}: owner, office`),
      // The dashboard, the sidebar counts and the owner's reports.
      ...[
        "get /dashboard",
        "get /dashboard/needs-you",
        "get /nav-counts",
        ...["revenue", "gallons", "technicians", "receivables"].flatMap(
          (name) => [`get /reports/${name}`, `get /reports/${name}.csv`],
        ),
      ].map((name) => `${name}: owner, office`),
    ]);
  });

  const good = route({
    method: "get",
    path: "/things",
    access: access.roles("owner"),
    handler: () => Promise.resolve({}),
  });

  it("does not start with a route that has no access rule", async () => {
    const forgotten = { ...good, access: undefined } as unknown as Route;
    await expect(createTestApp({ routes: [forgotten] })).rejects.toThrow(
      "GET /things does not say who may call it.",
    );
  });

  it("does not start with a role list that is empty", async () => {
    const empty: Route = { ...good, access: { kind: "roles", roles: [] } };
    await expect(createTestApp({ routes: [empty] })).rejects.toThrow(
      "does not say who may call it",
    );
  });

  it("does not start when one address is defined twice", async () => {
    await expect(createTestApp({ routes: [good, good] })).rejects.toThrow(
      "defined twice",
    );
  });
});

describe("two sites", () => {
  it("does not accept a phone login on the office site", async () => {
    const both = await test.createUser(people.owner.companyId, [
      "office",
      "technician",
    ]);
    expect(homeSite(both.roles)).toBe("admin");

    const phone = await test.as(both, "user");
    expect((await phone("get", "/auth/me")).body).toMatchObject({
      roles: ["technician"],
    });
    expect((await phone("get", "/staff")).status).toBe(403);

    const office = await test.as(both, "admin");
    expect((await office("get", "/auth/me")).body).toMatchObject({
      roles: ["office"],
    });
    expect((await office("get", "/staff")).status).toBe(200);
  });
});
