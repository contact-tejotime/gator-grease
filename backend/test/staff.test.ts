import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { messages, users } from "../src/db/schema/index.ts";
import type { StaffMember } from "../src/modules/staff/service.ts";
import {
  createTestApp,
  errorOf,
  PASSWORD,
  tokenOf,
  type TestUser,
} from "./helpers.ts";

const test = await createTestApp({ messagesOn: true });
type Caller = Awaited<ReturnType<typeof test.as>>;

let companyId: string;
let owner: TestUser;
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
  owner = await test.createUser(companyId, ["owner"], { name: "Olive" });
  call = await test.as(owner);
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

    const phone = test.guest("userside");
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

  it("sends office staff to the office site", async () => {
    const { member, inviteUrl } = await invite({
      roles: ["technician", "office", "office"],
    });
    expect(member.roles).toEqual(["office", "technician"]);
    expect(inviteUrl).toContain("http://admin.test/invite/");
  });

  it("refuses an email that already has a login, also in another company", async () => {
    const other = await test.createCompany("Other");
    const taken = await test.createUser(other.id, ["owner"]);
    const answer = await call("post", "/staff", {
      name: "Copy",
      email: taken.email,
      roles: ["office"],
    });
    expect(answer.status).toBe(409);
    expect(errorOf(answer).fields).toHaveProperty("email");
  });

  it.each([
    ["no roles", { roles: [] }, "roles"],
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
      test.guest("userside")("post", "/auth/check-link", {
        token: tokenOf(url),
        purpose: "invite",
      });
    expect((await check(inviteUrl)).status).toBe(410);
    expect((await check((again.body as InviteAnswer).inviteUrl)).status).toBe(
      200,
    );
  });

  it("is not sent again to someone who already accepted", async () => {
    await call("post", `/staff/${owner.id}/resend-invite`).expect(409);
  });
});

describe("without email and text keys", () => {
  it("still works and says that nothing was sent", async () => {
    const quiet = await createTestApp();
    const company = await quiet.createCompany();
    const boss = await quiet.as(await quiet.createUser(company.id, ["owner"]));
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
      .guest("userside")("post", "/auth/accept-invite", {
        token: tokenOf(inviteUrl),
        password: PASSWORD,
      })
      .expect(200);
  });
});

describe("list", () => {
  it("shows staff of this company only, and no customers", async () => {
    const company = await test.createCompany();
    const boss = await test.createUser(company.id, ["owner"], { name: "Boss" });
    await test.createUser(company.id, ["office"], { name: "Desk" });
    await test.createUser(company.id, ["customer"], { name: "Restaurant" });
    const answer = await (await test.as(boss))("get", "/staff");
    const { staff } = answer.body as { staff: StaffMember[] };
    expect(staff.map((member) => member.name)).toEqual(["Boss", "Desk"]);
    expect(JSON.stringify(staff)).not.toMatch(/password|scrypt/i);
  });
});

describe("change", () => {
  it("changes details and roles at once, without a new login", async () => {
    const user = await test.createUser(companyId, ["office"]);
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
    const answer = await call("patch", `/staff/${owner.id}`, { mobile: "123" });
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

  it("does not let owners lock themselves out", async () => {
    await call("patch", `/staff/${owner.id}`, { roles: ["office"] }).expect(
      409,
    );
    await call("post", `/staff/${owner.id}/revoke`).expect(409);
  });

  it("keeps one owner when two owners remove each other at once", async () => {
    const company = await test.createCompany();
    const first = await test.createUser(company.id, ["owner"]);
    const second = await test.createUser(company.id, ["owner"]);
    const [callFirst, callSecond] = [
      await test.as(first),
      await test.as(second),
    ];
    await Promise.all([
      callFirst("post", `/staff/${second.id}/revoke`),
      callSecond("post", `/staff/${first.id}/revoke`),
    ]);
    const left = await test.db
      .select()
      .from(users)
      .where(eq(users.companyId, company.id));
    expect(left.filter((user) => user.status === "active")).toHaveLength(1);
  });

  it("refuses an empty change", async () => {
    await call("patch", `/staff/${owner.id}`, {}).expect(400);
  });
});

describe("revoke and restore", () => {
  it("ends every login at once and can be undone", async () => {
    const user = await test.createUser(companyId, ["office", "technician"]);
    const office = await test.as(user, "admin");
    const phone = await test.as(user, "userside");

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
      test.guest("userside")("post", "/auth/accept-invite", {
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

describe("password link from the owner", () => {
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
      .guest("userside")("post", "/auth/reset-password", {
        token: tokenOf(resetUrl),
        password: "chosen with the owner",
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
    const stranger = await test.createUser(other.id, ["office"], {
      name: "Stranger",
    });
    const base = `/staff/${stranger.id}`;
    await call("patch", base, { name: "Changed" }).expect(404);
    for (const action of ["resend-invite", "reset-link", "revoke", "restore"]) {
      await call("post", `${base}/${action}`).expect(404);
    }
    const [saved] = await test.db
      .select()
      .from(users)
      .where(eq(users.id, stranger.id));
    expect(saved).toMatchObject({ name: "Stranger", status: "active" });
  });

  it("customers are not staff, even in the same company", async () => {
    const customer = await test.createUser(companyId, ["customer"]);
    await call("post", `/staff/${customer.id}/revoke`).expect(404);
  });

  it("an id that is no id is not found", async () => {
    await call("patch", "/staff/12", { name: "X" }).expect(404);
  });
});
