import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { authTokens, sessions, users } from "../src/db/schema/index.ts";
import {
  cookieOf,
  createTestApp,
  errorOf,
  PASSWORD,
  tokenOf,
  type TestApp,
  type TestUser,
} from "./helpers.ts";

const DAY = 24 * 60 * 60 * 1000;

const test: TestApp = await createTestApp({ messagesOn: true });
let companyId: string;
let owner: TestUser;
let technician: TestUser;

const admin = test.guest("admin");
const phone = test.guest("user");

/** Asks for a reset link and takes the token out of the email. */
async function requestReset(user: TestUser, site = admin): Promise<string> {
  await site("post", "/auth/forgot-password", { email: user.email }).expect(
    204,
  );
  await test.deliverMessages();
  const email = test.outbox.emails.at(-1);
  expect(email?.to).toBe(user.email);
  return tokenOf(/http\S+/.exec(email?.text ?? "")?.[0] ?? "");
}

beforeAll(async () => {
  companyId = (await test.createCompany("Gator Test")).id;
  owner = await test.createUser(companyId, ["admin"], { name: "Olive Owner" });
  technician = await test.createUser(companyId, ["technician"]);
});

describe("log in", () => {
  it("sets a safe cookie that works on the next request", async () => {
    const answer = await admin("post", "/auth/login", {
      email: `  ${owner.email.toUpperCase()} `,
      password: PASSWORD,
    });
    expect(answer.status).toBe(204);
    const header = answer.get("set-cookie")?.[0] ?? "";
    expect(header).toMatch(/^gg_admin=[\w-]{43};/);
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");

    const me = await test.guest("admin", cookieOf(answer) ?? "")(
      "get",
      "/auth/me",
    );
    expect(me.body).toEqual({
      id: owner.id,
      name: "Olive Owner",
      initials: "TP",
      email: owner.email,
      mobile: null,
      roles: ["admin"],
      company: {
        name: "Gator Test",
        phone: null,
        timeZone: "America/New_York",
      },
      customer: null,
      readOnly: false,
    });
  });

  it("stores only a hash of the token", async () => {
    const answer = await admin("post", "/auth/login", {
      email: owner.email,
      password: PASSWORD,
    });
    const token = cookieOf(answer)?.split("=")[1] ?? "";
    const rows = await test.db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, owner.id));
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await admin("post", "/auth/login", {
      email: owner.email,
      password: "not the password",
    });
    const unknown = await admin("post", "/auth/login", {
      email: "nobody-here@example.com",
      password: PASSWORD,
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("points to the other site when the login belongs there", async () => {
    const answer = await admin("post", "/auth/login", {
      email: technician.email,
      password: PASSWORD,
    });
    expect(answer.status).toBe(403);
    expect(errorOf(answer)).toMatchObject({
      code: "wrong_site",
      details: { url: "http://users.test/login" },
    });
    expect(cookieOf(answer)).toBeNull();
  });

  it("lets an admin log in on the other site too, as a technician", async () => {
    const answer = await test.guest("user")("post", "/auth/login", {
      email: owner.email,
      password: PASSWORD,
    });
    expect(answer.status).toBe(204);
    const me = await test.guest("user", cookieOf(answer) ?? "")(
      "get",
      "/auth/me",
    );
    expect(me.body).toMatchObject({ id: owner.id, roles: ["technician"] });
  });

  it("refuses someone whose access was revoked", async () => {
    const gone = await test.createUser(companyId, ["admin"], {
      status: "revoked",
    });
    const answer = await admin("post", "/auth/login", {
      email: gone.email,
      password: PASSWORD,
    });
    expect(answer.status).toBe(403);
    expect(errorOf(answer).code).toBe("access_revoked");
  });

  it("refuses someone who has not accepted the invite", async () => {
    const invited = await test.createUser(companyId, ["admin"], {
      status: "invited",
    });
    const answer = await admin("post", "/auth/login", {
      email: invited.email,
      password: PASSWORD,
    });
    expect(answer.status).toBe(401);
  });

  it("checks the input", async () => {
    const answer = await admin("post", "/auth/login", {
      email: "not an email",
      extra: true,
    });
    expect(answer.status).toBe(400);
    expect(errorOf(answer).fields).toEqual({
      email: "Enter an email like name@example.com.",
      password: "Fill this in.",
      form: "Unknown field: extra.",
    });

    const noSite = await test.guest(null)("post", "/auth/login", {
      email: owner.email,
      password: PASSWORD,
    });
    expect(noSite.status).toBe(400);
  });

  it("stops after ten wrong tries, without locking out other people", async () => {
    const target = await test.createUser(companyId, ["admin"]);
    const attempt = (password: string) =>
      admin("post", "/auth/login", { email: target.email, password });
    for (let count = 0; count < 10; count += 1) {
      expect((await attempt("wrong password")).status).toBe(401);
    }
    const blocked = await attempt(PASSWORD);
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked).code).toBe("too_many_tries");

    await admin("post", "/auth/login", {
      email: owner.email,
      password: PASSWORD,
    }).expect(204);
  });
});

describe("sessions", () => {
  it("ends on log out", async () => {
    const call = await test.as(owner);
    const answer = await call("post", "/auth/logout");
    expect(answer.status).toBe(204);
    expect(answer.get("set-cookie")?.[0]).toContain("gg_admin=;");
    await call("get", "/auth/me").expect(401);
  });

  it("does not accept a made-up cookie", async () => {
    await test
      .guest("admin", "gg_admin=made-up")("get", "/auth/me")
      .expect(401);
  });

  it("does not accept a cookie on the other site", async () => {
    const both = await test.createUser(companyId, ["admin"]);
    const answer = await admin("post", "/auth/login", {
      email: both.email,
      password: PASSWORD,
    });
    const token = cookieOf(answer)?.split("=")[1] ?? "";
    await test.guest("user", `gg_user=${token}`)("get", "/auth/me").expect(401);
  });

  it("stays alive while used and runs out after 30 days without use", async () => {
    // Its own clock: other tests here must not see their logins run out.
    const other = await createTestApp();
    const person = await other.createUser((await other.createCompany()).id, [
      "admin",
    ]);
    const call = await other.as(person);

    // Two visits, each within 30 days, reach far past the first 30 days.
    other.moveClock(20 * DAY);
    await call("get", "/auth/me").expect(200);
    other.moveClock(29 * DAY);
    await call("get", "/auth/me").expect(200);
    other.moveClock(31 * DAY);
    await call("get", "/auth/me").expect(401);
  });
});

describe("change password", () => {
  it("needs the current password and logs out other devices", async () => {
    const user = await test.createUser(companyId, ["technician"]);
    const here = await test.as(user);
    const elsewhere = await test.as(user);

    const wrong = await here("post", "/auth/change-password", {
      currentPassword: "not this one",
      newPassword: "a brand new password",
    });
    expect(wrong.status).toBe(400);
    expect(errorOf(wrong).fields).toHaveProperty("currentPassword");

    await here("post", "/auth/change-password", {
      currentPassword: PASSWORD,
      newPassword: "a brand new password",
    }).expect(204);
    await here("get", "/auth/me").expect(200);
    await elsewhere("get", "/auth/me").expect(401);

    await phone("post", "/auth/login", {
      email: user.email,
      password: PASSWORD,
    }).expect(401);
    await phone("post", "/auth/login", {
      email: user.email,
      password: "a brand new password",
    }).expect(204);
  });

  it("refuses a short password", async () => {
    const call = await test.as(owner);
    const answer = await call("post", "/auth/change-password", {
      currentPassword: PASSWORD,
      newPassword: "short",
    });
    expect(answer.status).toBe(400);
    expect(errorOf(answer).fields?.newPassword).toBe(
      "Use at least 10 characters.",
    );
  });
});

describe("forgot password", () => {
  it("answers the same for an unknown email and sends nothing", async () => {
    const before = test.outbox.emails.length;
    const answer = await admin("post", "/auth/forgot-password", {
      email: "nobody-at-all@example.com",
    });
    await test.deliverMessages();
    expect(answer.status).toBe(204);
    expect(test.outbox.emails.length).toBe(before);
  });

  it("sends a link that sets a new password once and logs in", async () => {
    const user = await test.createUser(companyId, ["admin"], { name: "Ana" });
    const oldLogin = await test.as(user);
    const token = await requestReset(user);

    const check = await admin("post", "/auth/check-link", {
      token,
      purpose: "reset",
    });
    expect(check.body).toEqual({ name: "Ana", email: user.email });

    const answer = await admin("post", "/auth/reset-password", {
      token,
      password: "another good password",
    });
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ loggedIn: true });
    await test
      .guest("admin", cookieOf(answer) ?? "")("get", "/auth/me")
      .expect(200);
    await oldLogin("get", "/auth/me").expect(401);

    const again = await admin("post", "/auth/reset-password", {
      token,
      password: "yet another password",
    });
    expect(again.status).toBe(410);
    expect(errorOf(again).code).toBe("link_expired");
  });

  it("uses a link once even when it is sent twice at the same moment", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const token = await requestReset(user);
    const answers = await Promise.all(
      ["first good password", "second good password"].map((password) =>
        admin("post", "/auth/reset-password", { token, password }),
      ),
    );
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 410]);
  });

  it("voids the old link when a new one is asked for", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const first = await requestReset(user);
    const second = await requestReset(user);
    const check = (token: string) =>
      admin("post", "/auth/check-link", { token, purpose: "reset" });
    expect((await check(first)).status).toBe(410);
    expect((await check(second)).status).toBe(200);
  });

  it("does not let a reset link pass as an invite", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const token = await requestReset(user);
    await admin("post", "/auth/accept-invite", {
      token,
      password: "another good password",
    }).expect(410);
  });

  it("links to the site the person can use", async () => {
    const user = await test.createUser(companyId, ["technician"]);
    await requestReset(user, admin);
    expect(test.outbox.emails.at(-1)?.text).toContain(
      "http://users.test/reset-password/",
    );
  });

  it("stops working after two hours", async () => {
    const other = await createTestApp({ messagesOn: true });
    const user = await other.createUser((await other.createCompany()).id, [
      "admin",
    ]);
    await other
      .guest("admin")("post", "/auth/forgot-password", { email: user.email })
      .expect(204);
    await other.deliverMessages();
    const token = tokenOf(
      /http\S+/.exec(other.outbox.emails[0]?.text ?? "")?.[0] ?? "",
    );
    other.moveClock(2 * 60 * 60 * 1000 + 1000);
    await other
      .guest("admin")("post", "/auth/check-link", { token, purpose: "reset" })
      .expect(410);
  });

  it("does nothing for a revoked login", async () => {
    const user = await test.createUser(companyId, ["admin"], {
      status: "revoked",
    });
    await admin("post", "/auth/forgot-password", {
      email: user.email,
    }).expect(204);
    const links = await test.db
      .select()
      .from(authTokens)
      .where(eq(authTokens.userId, user.id));
    expect(links).toEqual([]);
  });

  it("sends a new invite to someone who never accepted the first", async () => {
    const user = await test.createUser(companyId, ["technician"], {
      status: "invited",
    });
    const token = await requestReset(user, phone);
    const answer = await phone("post", "/auth/accept-invite", {
      token,
      password: "my very first password",
    });
    expect(answer.body).toEqual({ loggedIn: true });
    const [saved] = await test.db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    expect(saved?.status).toBe("active");
  });
});
