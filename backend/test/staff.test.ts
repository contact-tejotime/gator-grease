import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  bookings,
  messages,
  userRoles,
  users,
} from "../src/db/schema/index.ts";
import { addDays, localDate, weekday } from "../src/lib/dates.ts";
import type { StaffMember } from "../src/modules/staff/service.ts";
import {
  createTestApp,
  errorOf,
  PASSWORD,
  tokenOf,
  type TestUser,
} from "./helpers.ts";
import { addPlace, addPrices } from "./records.ts";

const test = await createTestApp({ messagesOn: true });
type Caller = Awaited<ReturnType<typeof test.as>>;

let companyId: string;
let admin: TestUser;
let call: Caller;

type InviteAnswer = { member: StaffMember; inviteUrl: string };

const newEmail = () => `${randomUUID()}@example.com`;
const invite = async (details: object = {}) => {
  const answer = await call("post", "/staff", {
    name: "Jay Patel",
    email: newEmail(),
    roles: ["technician"],
    ...details,
  }).expect(201);
  return answer.body as InviteAnswer;
};

beforeAll(async () => {
  companyId = (await test.createCompany("Gator Test")).id;
  admin = await test.createUser(companyId, ["admin"], { name: "Olive" });
  call = await test.as(admin);
});

describe("invite", () => {
  it("adds the person, emails and texts the link, and lets them in", async () => {
    const email = newEmail();
    const { member, inviteUrl } = await invite({
      name: "  Jay Patel ",
      email: email.toUpperCase(),
      mobile: "(239) 555-0104",
    });
    expect(member).toMatchObject({
      name: "Jay Patel",
      initials: "JP",
      email,
      mobile: "+12395550104",
      roles: ["technician"],
      status: "invited",
      invite: { state: "sending", expired: false },
    });
    expect(inviteUrl).toMatch(/^http:\/\/users\.test\/invite\/[\w-]{43}$/);

    await test.deliverMessages();
    expect(test.outbox.emails.at(-1)).toMatchObject({
      to: email,
      subject: "Your Gator Test login",
    });
    expect(test.outbox.emails.at(-1)?.html).toContain(inviteUrl);
    expect(test.outbox.texts.at(-1)?.to).toBe("+12395550104");
    expect(test.outbox.texts.at(-1)?.text).toContain(inviteUrl);

    const phone = test.guest("user");
    const accepted = await phone("post", "/auth/accept-invite", {
      token: tokenOf(inviteUrl),
      password: PASSWORD,
    });
    expect(accepted.body).toEqual({ loggedIn: true });
    await phone("post", "/auth/login", { email, password: PASSWORD }).expect(
      204,
    );
  });

  it("keeps the secret link out of the stored message", async () => {
    const { member, inviteUrl } = await invite({ mobile: "239 555 0105" });
    await test.deliverMessages();
    const stored = await test.db
      .select()
      .from(messages)
      .where(eq(messages.userId, member.id));
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain(tokenOf(inviteUrl));
    for (const message of stored) {
      expect(message.status).toBe("sent");
      expect(message.sealedBody).toBeNull();
      expect(message.body).toContain("[private link]");
    }
  });

  it("sends an admin to the office site", async () => {
    const { member, inviteUrl } = await invite({ roles: ["admin"] });
    expect(member.roles).toEqual(["admin"]);
    expect(inviteUrl).toContain("http://admin.test/invite/");
  });

  it("refuses an email that already has a login, also in another company", async () => {
    const other = await test.createCompany("Other");
    const taken = await test.createUser(other.id, ["admin"]);
    const answer = await call("post", "/staff", {
      name: "Copy",
      email: taken.email,
      roles: ["admin"],
    });
    expect(answer.status).toBe(409);
    expect(errorOf(answer).fields).toHaveProperty("email");
  });

  it.each([
    ["no roles", { roles: [] }, "roles"],
    ["two roles", { roles: ["admin", "technician"] }, "roles"],
    ["the old owner role", { roles: ["owner"] }, "roles.0"],
    ["the old office role", { roles: ["office"] }, "roles.0"],
    ["the customer role", { roles: ["customer"] }, "roles.0"],
    ["a bad email", { email: "jay" }, "email"],
    ["no name", { name: "  " }, "name"],
    ["a bad mobile", { mobile: "12345" }, "mobile"],
    ["a company id", { companyId: randomUUID() }, "form"],
    ["a status", { status: "active" }, "form"],
  ])("refuses %s", async (_name, details, field) => {
    const answer = await call("post", "/staff", {
      name: "Jay",
      email: newEmail(),
      roles: ["technician"],
      ...details,
    });
    expect(answer.status).toBe(400);
    expect(errorOf(answer).fields).toHaveProperty([field]);
  });

  it("can be sent again, which voids the first link", async () => {
    const { member, inviteUrl } = await invite();
    const again = await call("post", `/staff/${member.id}/resend-invite`);
    expect(again.status).toBe(200);
    const check = (url: string) =>
      test.guest("user")("post", "/auth/check-link", {
        token: tokenOf(url),
        purpose: "invite",
      });
    expect((await check(inviteUrl)).status).toBe(410);
    expect((await check((again.body as InviteAnswer).inviteUrl)).status).toBe(
      200,
    );
  });

  it("is not sent again to someone who already accepted", async () => {
    await call("post", `/staff/${admin.id}/resend-invite`).expect(409);
  });
});

describe("without email and text keys", () => {
  it("still works and says that nothing was sent", async () => {
    const quiet = await createTestApp();
    const company = await quiet.createCompany();
    const boss = await quiet.as(await quiet.createUser(company.id, ["admin"]));
    const answer = await boss("post", "/staff", {
      name: "Jay",
      email: newEmail(),
      mobile: "2395550104",
      roles: ["technician"],
    });
    expect(answer.status).toBe(201);
    const { member, inviteUrl } = answer.body as InviteAnswer;
    expect(member.invite?.state).toBe("not_sent");
    await quiet
      .guest("user")("post", "/auth/accept-invite", {
        token: tokenOf(inviteUrl),
        password: PASSWORD,
      })
      .expect(200);
  });
});

describe("list", () => {
  it("shows staff of this company only, and no customers", async () => {
    const company = await test.createCompany();
    const boss = await test.createUser(company.id, ["admin"], { name: "Boss" });
    await test.createUser(company.id, ["admin"], { name: "Desk" });
    await test.createUser(company.id, ["customer"], { name: "Restaurant" });
    const answer = await (await test.as(boss))("get", "/staff");
    const { staff } = answer.body as { staff: StaffMember[] };
    expect(staff.map((member) => member.name)).toEqual(["Boss", "Desk"]);
    expect(JSON.stringify(staff)).not.toMatch(/password|scrypt/i);
  });
});

describe("change", () => {
  it("changes details and roles at once, without a new login", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const theirs = await test.as(user);
    await theirs("get", "/staff").expect(200);

    const answer = await call("patch", `/staff/${user.id}`, {
      name: "Luis Ramos",
      mobile: "",
      roles: ["technician"],
    });
    expect(answer.body).toMatchObject({
      member: { name: "Luis Ramos", initials: "LR", mobile: null },
      inviteUrl: null,
    });
    await theirs("get", "/staff").expect(401);
  });

  it("explains what is wrong with a mobile number", async () => {
    const answer = await call("patch", `/staff/${admin.id}`, { mobile: "123" });
    expect(answer.status).toBe(400);
    expect(errorOf(answer).fields?.mobile).toMatch(/^Enter a 10-digit number/);
  });

  it("invites again when a waiting person gets another email", async () => {
    const { member } = await invite();
    const email = newEmail();
    const answer = await call("patch", `/staff/${member.id}`, { email });
    const { inviteUrl } = answer.body as InviteAnswer;
    expect(inviteUrl).toContain("/invite/");
    await test.deliverMessages();
    expect(test.outbox.emails.at(-1)?.to).toBe(email);
  });

  it("does not let admins lock themselves out", async () => {
    const answer = await call("patch", `/staff/${admin.id}`, {
      roles: ["technician"],
    });
    expect(answer.status).toBe(409);
    expect(errorOf(answer).fields).toHaveProperty("roles");
    await call("post", `/staff/${admin.id}/revoke`).expect(409);
  });

  it.each([
    ["revoke", "post", "/revoke", undefined],
    ["demote", "patch", "", { roles: ["technician"] }],
  ] as const)(
    "keeps one admin when two admins %s each other at once",
    async (_name, method, action, body) => {
      const company = await test.createCompany();
      const first = await test.createUser(company.id, ["admin"]);
      const second = await test.createUser(company.id, ["admin"]);
      const [callFirst, callSecond] = [
        await test.as(first),
        await test.as(second),
      ];
      await Promise.all([
        callFirst(method, `/staff/${second.id}${action}`, body),
        callSecond(method, `/staff/${first.id}${action}`, body),
      ]);
      const left = await test.db
        .select({ id: users.id })
        .from(users)
        .innerJoin(userRoles, eq(userRoles.userId, users.id))
        .where(
          and(
            eq(users.companyId, company.id),
            eq(users.status, "active"),
            eq(userRoles.role, "admin"),
          ),
        );
      expect(left).toHaveLength(1);
    },
  );

  it("refuses an empty change", async () => {
    await call("patch", `/staff/${admin.id}`, {}).expect(400);
  });
});

describe("revoke and restore", () => {
  it("ends every login at once and can be undone", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const office = await test.as(user, "admin");
    const phone = await test.as(user, "user");

    const revoked = await call("post", `/staff/${user.id}/revoke`);
    expect(revoked.body).toMatchObject({ member: { status: "revoked" } });
    await office("get", "/auth/me").expect(401);
    await phone("get", "/auth/me").expect(401);

    const restored = await call("post", `/staff/${user.id}/restore`);
    expect(restored.body).toMatchObject({
      member: { status: "active" },
      inviteUrl: null,
    });
    await test
      .guest("admin")("post", "/auth/login", {
        email: user.email,
        password: PASSWORD,
      })
      .expect(204);
    await call("post", `/staff/${user.id}/restore`).expect(409);
  });

  it("voids an open invite, and restoring sends a new one", async () => {
    const { member, inviteUrl } = await invite();
    await call("post", `/staff/${member.id}/revoke`).expect(200);
    const accept = (url: string) =>
      test.guest("user")("post", "/auth/accept-invite", {
        token: tokenOf(url),
        password: PASSWORD,
      });
    expect((await accept(inviteUrl)).status).toBe(410);

    const restored = await call("post", `/staff/${member.id}/restore`);
    expect(
      (await accept((restored.body as InviteAnswer).inviteUrl)).status,
    ).toBe(200);
  });
});

describe("delete", () => {
  const listed = async () =>
    ((await call("get", "/staff")).body as { staff: StaffMember[] }).staff.map(
      (member) => member.id,
    );
  const rowOf = async (id: string) =>
    (await test.db.select().from(users).where(eq(users.id, id)))[0];

  it("removes someone without records completely", async () => {
    const email = newEmail();
    const { member, inviteUrl } = await invite({ email });

    const answer = await call("delete", `/staff/${member.id}`);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ keptOnRecords: false });
    expect(await rowOf(member.id)).toBeUndefined();
    expect(await listed()).not.toContain(member.id);

    // The open invite is void, and the email can be invited again.
    const accepted = await test.guest("user")("post", "/auth/accept-invite", {
      token: tokenOf(inviteUrl),
      password: PASSWORD,
    });
    expect(accepted.status).toBe(410);
    await invite({ email });
    await call("delete", `/staff/${member.id}`).expect(404);
  });

  it("keeps the name on past records, and ends every login", async () => {
    const user = await test.createUser(companyId, ["technician"], {
      name: "Luis Ramos",
    });
    const phone = await test.as(user, "user");
    const { cleaningId } = await addPrices(call);
    const truck = await call("post", "/trucks", {
      name: "Truck of Luis",
      tankGallons: [500],
      defaultDriverId: user.id,
    }).expect(201);
    const place = await addPlace(call, [100]);
    const made = await call("post", "/jobs", {
      locationId: place.locationId,
      templateId: cleaningId,
    }).expect(201);
    const jobId = (made.body as { job: { id: string } }).job.id;
    await call("post", `/jobs/${jobId}/make-work-order`).expect(204);
    let date = addDays(localDate(test.context.now(), "America/New_York"), 1);
    if (weekday(date) === 7) date = addDays(date, 1);
    const booked = await call("post", "/bookings", {
      jobId,
      technicianId: user.id,
      truckId: (truck.body as { id: string }).id,
      date,
      time: "09:00",
    }).expect(201);
    const bookingId = (booked.body as { booking: { id: string } }).booking.id;

    // Nobody would show up for this visit: the office moves it first.
    const refused = await call("delete", `/staff/${user.id}`);
    expect(refused.status).toBe(409);
    expect(errorOf(refused)).toMatchObject({
      code: "has_open_work",
      message:
        "Luis Ramos still has 1 open booking on the dispatch board. Give it to someone else first, then delete.",
    });
    expect(await listed()).toContain(user.id);
    await phone("get", "/auth/me").expect(200);

    await call("post", `/bookings/${bookingId}/cancel`, {}).expect(200);
    const answer = await call("delete", `/staff/${user.id}`);
    expect(answer.body).toEqual({ keptOnRecords: true });
    expect(await listed()).not.toContain(user.id);
    await phone("get", "/auth/me").expect(401);
    const login = () =>
      test.guest("user")("post", "/auth/login", {
        email: user.email,
        password: PASSWORD,
      });
    expect((await login()).status).toBe(401);

    const [booking] = await test.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId));
    expect(booking?.technicianId).toBe(user.id);
    expect(await rowOf(user.id)).toMatchObject({
      name: "Luis Ramos",
      status: "revoked",
    });
    const trucks = (await call("get", "/trucks")).body as {
      trucks: { name: string; defaultDriverId: string | null }[];
    };
    expect(
      trucks.trucks.find((item) => item.name === "Truck of Luis"),
    ).toMatchObject({ defaultDriverId: null });

    // Deleted for good: nothing brings this login back.
    await call("post", `/staff/${user.id}/restore`).expect(404);
    await call("patch", `/staff/${user.id}`, { name: "Changed" }).expect(404);
    // Their email can be invited again, as a new person with its own login.
    const again = await invite({ name: "Luis Junior", email: user.email });
    expect(again.member.id).not.toBe(user.id);
    await test
      .guest("user")("post", "/auth/accept-invite", {
        token: tokenOf(again.inviteUrl),
        password: PASSWORD,
      })
      .expect(200);
    expect((await login()).status).toBe(204);
    expect(await rowOf(user.id)).toMatchObject({ name: "Luis Ramos" });
  });

  it("waits for offered times only while the customer can pick them", async () => {
    const user = await test.createUser(companyId, ["technician"], {
      name: "Drew Offers",
    });
    const place = await addPlace(call, [100]);
    const templates = (await call("get", "/job-templates")).body as {
      templates: { id: string }[];
    };
    const made = await call("post", "/jobs", {
      locationId: place.locationId,
      templateId: templates.templates[0]?.id,
    }).expect(201);
    const jobId = (made.body as { job: { id: string } }).job.id;
    await call("post", `/jobs/${jobId}/make-work-order`).expect(204);
    const today = localDate(test.context.now(), "America/New_York");
    const option = { technicianId: user.id, truckId: null, time: "10:00" };
    await call("post", `/jobs/${jobId}/time-offers`, {
      options: [
        { ...option, date: addDays(today, 2) },
        { ...option, date: addDays(today, 3) },
      ],
    }).expect(200);

    const refused = await call("delete", `/staff/${user.id}`);
    expect(refused.status).toBe(409);
    expect(errorOf(refused).message).toBe(
      "Drew Offers still has 1 job with times offered to the customer. Give it to someone else first, then delete.",
    );

    // The job is cancelled: the offers are over, though nobody closed them.
    await call("post", `/jobs/${jobId}/cancel`, { reason: null });
    const answer = await call("delete", `/staff/${user.id}`);
    expect(answer.body).toEqual({ keptOnRecords: true });
  });

  it("keeps one admin when two admins delete each other at once", async () => {
    const company = await test.createCompany();
    const first = await test.createUser(company.id, ["admin"]);
    const second = await test.createUser(company.id, ["admin"]);
    const [callFirst, callSecond] = [
      await test.as(first),
      await test.as(second),
    ];
    await Promise.all([
      callFirst("delete", `/staff/${second.id}`),
      callSecond("delete", `/staff/${first.id}`),
    ]);
    const left = await test.db
      .select()
      .from(users)
      .where(eq(users.companyId, company.id));
    expect(left.map((user) => user.status)).toEqual(["active"]);
  });

  it("refuses your own login", async () => {
    const answer = await call("delete", `/staff/${admin.id}`);
    expect(answer.status).toBe(409);
    expect(errorOf(answer).message).toBe("You cannot delete yourself.");
  });
});

describe("password link from an admin", () => {
  it("lets an active person choose a new password", async () => {
    const user = await test.createUser(companyId, ["technician"]);
    const answer = await call("post", `/staff/${user.id}/reset-link`);
    const { resetUrl, hours } = answer.body as {
      resetUrl: string;
      hours: number;
    };
    expect(hours).toBe(24);
    expect(resetUrl).toContain("http://users.test/reset-password/");
    await test
      .guest("user")("post", "/auth/reset-password", {
        token: tokenOf(resetUrl),
        password: "chosen with the admin",
      })
      .expect(200);
  });

  it("is not made for someone who is still invited", async () => {
    const { member } = await invite();
    await call("post", `/staff/${member.id}/reset-link`).expect(409);
  });
});

describe("other companies", () => {
  it("are out of reach on every staff route", async () => {
    const other = await test.createCompany("Other");
    const stranger = await test.createUser(other.id, ["admin"], {
      name: "Stranger",
    });
    const base = `/staff/${stranger.id}`;
    await call("patch", base, { name: "Changed" }).expect(404);
    for (const action of ["resend-invite", "reset-link", "revoke", "restore"]) {
      await call("post", `${base}/${action}`).expect(404);
    }
    await call("delete", base).expect(404);
    const [saved] = await test.db
      .select()
      .from(users)
      .where(eq(users.id, stranger.id));
    expect(saved).toMatchObject({ name: "Stranger", status: "active" });
  });

  it("customers are not staff, even in the same company", async () => {
    const customer = await test.createUser(companyId, ["customer"]);
    await call("post", `/staff/${customer.id}/revoke`).expect(404);
    await call("delete", `/staff/${customer.id}`).expect(404);
  });

  it("an id that is no id is not found", async () => {
    await call("patch", "/staff/12", { name: "X" }).expect(404);
  });
});
