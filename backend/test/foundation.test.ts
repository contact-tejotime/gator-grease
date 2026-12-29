import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { loadConfig } from "../src/config.ts";
import {
  SAMPLE_COMPANY,
  SAMPLE_PEOPLE,
  samplePeople,
  seed,
} from "../src/db/seed.ts";
import {
  companies,
  sessions,
  userRoles,
  users,
} from "../src/db/schema/index.ts";
import { mobileNumber } from "../src/http/validation.ts";
import { takeNumber } from "../src/lib/counters.ts";
import { createBox, hashPassword, verifyPassword } from "../src/lib/crypto.ts";
import { removeExpiredLogins } from "../src/modules/auth/sessions.ts";
import { initialsOf } from "../src/modules/staff/service.ts";
import { createTestApp } from "./helpers.ts";

const test = await createTestApp();
let companyId: string;
beforeAll(async () => {
  companyId = (await test.createCompany()).id;
});

describe("settings", () => {
  const good = {
    DATABASE_URL: "postgresql://localhost/x",
    APP_SECRET: "x".repeat(32),
    ADMIN_URL: "http://localhost:3000/",
    USER_URL: "http://localhost:3001",
    UPLOAD_DIR: "/data",
  };

  it("fill in the usual values and switch messages off", () => {
    expect(
      loadConfig({ ...good, SMTP_HOST: "", TWILIO_FROM: "" }),
    ).toMatchObject({
      env: "development",
      port: 4000,
      adminUrl: "http://localhost:3000",
      sessionDays: 30,
      smtp: null,
      twilio: null,
      stripe: null,
    });
  });

  it("take test keys everywhere and real ones only in production", () => {
    const secret = { STRIPE_WEBHOOK_SECRET: "whsec_x" };
    const load = (key: string, more: object = {}) =>
      loadConfig({ ...good, STRIPE_SECRET_KEY: key, ...more });
    expect(load("sk_test_1").stripe).toEqual({
      secretKey: "sk_test_1",
      webhookSecret: null,
      live: false,
    });
    expect(load("rkcs_test_1").stripe?.live).toBe(false);
    const production = { NODE_ENV: "production", ...secret };
    expect(load("rk_test_1", production).stripe?.live).toBe(false);
    expect(load("rk_live_1", production).stripe).toMatchObject({
      webhookSecret: "whsec_x",
      live: true,
    });
    expect(() => load("rk_live_1", secret)).toThrow(/moves real money/);
    for (const key of ["pk_test_1", "pk_live_1", "whsec_1", "mk_1"]) {
      expect(() => load(key)).toThrow(/must be a secret key from Stripe/);
      expect(() => load(key)).not.toThrow(new RegExp(key));
    }
    expect(() => load("sk_test_1", { NODE_ENV: "production" })).toThrow(
      /STRIPE_WEBHOOK_SECRET is needed/,
    );
    expect(() =>
      load("sk_test_1", { STRIPE_WEBHOOK_SECRET: "sk_test_1" }),
    ).toThrow(/must start with whsec_/);
  });

  it("put Stripe's page in the place of the demo payment", () => {
    const demo = { ...good, DEMO_PAYMENTS: "on" };
    expect(loadConfig(demo).demoPayments).toBe(true);
    expect(
      loadConfig({ ...demo, STRIPE_SECRET_KEY: "sk_test_1" }).demoPayments,
    ).toBe(false);
  });

  it("name what is missing without printing any value", () => {
    const bad = {
      ...good,
      APP_SECRET: "too-short-secret",
      DATABASE_URL: undefined,
    };
    expect(() => loadConfig(bad)).toThrow(/DATABASE_URL/);
    expect(() => loadConfig(bad)).toThrow(/APP_SECRET must be at least 32/);
    expect(() => loadConfig(bad)).not.toThrow(/too-short-secret/);
  });

  it("refuse half a set of message keys", () => {
    expect(() =>
      loadConfig({ ...good, SMTP_HOST: "smtp.example.com" }),
    ).toThrow(/MAIL_FROM/);
    expect(() =>
      loadConfig({ ...good, NODE_ENV: "production", DEMO_PAYMENTS: "on" }),
    ).toThrow(/DEMO_PAYMENTS must be off in production/);
    expect(() => loadConfig({ ...good, TWILIO_ACCOUNT_SID: "AC1" })).toThrow(
      /TWILIO_AUTH_TOKEN/,
    );
  });
});

describe("passwords and sealed text", () => {
  it("only match the right password, with a new salt every time", async () => {
    const [first, second] = await Promise.all([
      hashPassword("pässword 123"),
      hashPassword("pässword 123"),
    ]);
    expect(first).not.toBe(second);
    // The same letters typed as "a" plus a separate accent.
    expect(await verifyPassword("pässword 123".normalize("NFD"), first)).toBe(
      true,
    );
    expect(await verifyPassword("password 123", first)).toBe(false);
    expect(await verifyPassword("anything", "not a hash")).toBe(false);
  });

  it("open only with the same secret, unchanged", () => {
    const box = createBox("a".repeat(32), "messages");
    const sealed = box.seal("hello");
    expect(box.open(sealed)).toBe("hello");
    expect(() => createBox("b".repeat(32), "messages").open(sealed)).toThrow();
    expect(() => createBox("a".repeat(32), "other").open(sealed)).toThrow();
    const changed = Buffer.from(sealed, "base64");
    changed[changed.length - 1]! ^= 1;
    expect(() => box.open(changed.toString("base64"))).toThrow();
  });
});

describe("numbers", () => {
  it("never repeat when people save at the same moment", async () => {
    const taken = await Promise.all(
      Array.from({ length: 12 }, () =>
        test.db.transaction((tx) => takeNumber(tx, companyId, "job")),
      ),
    );
    expect(taken.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );
  });

  it("count apart per kind and per company", async () => {
    const other = await test.createCompany();
    await test.db.transaction(async (tx) => {
      expect(await takeNumber(tx, other.id, "job")).toBe(1);
      expect(await takeNumber(tx, other.id, "invoice")).toBe(1);
      expect(await takeNumber(tx, other.id, "job")).toBe(2);
    });
  });
});

describe("database rules", () => {
  it("refuse a row that points into another company", async () => {
    const other = await test.createCompany();
    const user = await test.createUser(companyId, ["admin"]);
    await expect(
      test.db
        .insert(userRoles)
        .values({ companyId: other.id, userId: user.id, role: "admin" }),
    ).rejects.toThrow();
  });

  it("refuse an active login without a password", async () => {
    await expect(
      test.createUser(companyId, ["admin"], { passwordHash: null }),
    ).rejects.toThrow();
  });
});

describe("small helpers", () => {
  it.each([
    ["(239) 555-0104", "+12395550104"],
    ["1 239 555 0104", "+12395550104"],
    ["+44 20 7946 0958", "+442079460958"],
  ])("read the mobile %s", (typed, stored) => {
    expect(mobileNumber.parse(typed)).toBe(stored);
  });

  it.each(["555-0104", "+0123456789", "abc", "239555010x"])(
    "refuse the mobile %s",
    (typed) => {
      expect(z.safeParse(mobileNumber, typed).success).toBe(false);
    },
  );

  it.each([
    ["Luis Ramos", "LR"],
    ["Jay", "JA"],
    ["ana maria de la cruz", "AC"],
    ["J", "J"],
  ])("make the initials of %s", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("daily clean-up", () => {
  it("removes logins that ran out and keeps the others", async () => {
    const user = await test.createUser(companyId, ["admin"]);
    const day = 24 * 60 * 60 * 1000;
    await test.db.insert(sessions).values(
      [-1, 1].map((days) => ({
        companyId,
        userId: user.id,
        site: "admin" as const,
        tokenHash: `clean-up ${days} ${user.id}`,
        expiresAt: new Date(Date.now() + days * day),
      })),
    );
    await removeExpiredLogins(test.context);
    const left = await test.db
      .select({ hash: sessions.tokenHash })
      .from(sessions)
      .where(eq(sessions.userId, user.id));
    expect(left).toEqual([{ hash: `clean-up 1 ${user.id}` }]);
  });
});

describe("sample data", () => {
  it("takes real addresses from SEED_EMAILS, in order", () => {
    expect(samplePeople("")).toEqual(SAMPLE_PEOPLE);
    const people = samplePeople("A@x.com, b@x.com,c@x.com,d@x.com,e@x.com");
    expect(people.map(({ name, email }) => [name, email])).toEqual([
      ["Mitul", "a@x.com"],
      ["Drashya", "b@x.com"],
      ["Luis Ramos", "c@x.com"],
      ["Jay", "d@x.com"],
      ["Maria Lopez", "e@x.com"],
    ]);
    for (const wrong of [
      "a@x.com",
      "a@x.com,b@x.com,c@x.com,d@x.com,not an email",
      "a@x.com,b@x.com,c@x.com,d@x.com,A@x.com",
    ]) {
      expect(() => samplePeople(wrong)).toThrow(/SEED_EMAILS needs 5/);
    }
  });

  it("is added once, with every role", async () => {
    const { storage } = test.context;
    const added = await seed(test.db, "sample password", { storage });
    expect(added.slice(0, 2)).toEqual(["company and people", "customers"]);
    expect(await seed(test.db, "sample password", { storage })).toEqual([]);
    const people = await test.db
      .select({ name: users.name, status: users.status })
      .from(users)
      .innerJoin(companies, eq(companies.id, users.companyId))
      .where(eq(companies.name, SAMPLE_COMPANY));
    expect(people).toHaveLength(SAMPLE_PEOPLE.length);
    const [drashya] = await test.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, "drashya@example.com"));
    const roles = await test.db
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(and(eq(userRoles.userId, drashya?.id ?? "")));
    expect(roles.map(({ role }) => role).sort()).toEqual(["admin"]);
  });
});
