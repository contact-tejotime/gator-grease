import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll } from "vitest";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import type { AppContext } from "../src/context.ts";
import { createDatabase } from "../src/db/client.ts";
import { companies, userRoles, users } from "../src/db/schema/index.ts";
import type { Route } from "../src/http/route.ts";
import { createBox, hashPassword } from "../src/lib/crypto.ts";
import { createLogger } from "../src/lib/logger.ts";
import { homeSite, type Role, type Site } from "../src/lib/roles.ts";
import { createMessenger } from "../src/messages/messenger.ts";
import type {
  OutgoingEmail,
  OutgoingText,
} from "../src/messages/transports.ts";
import { createSession } from "../src/modules/auth/sessions.ts";
import { createLocalStorage } from "../src/storage/local.ts";

export const PASSWORD = "correct horse battery";

export type TestUser = typeof users.$inferSelect & { roles: Role[] };
type Method = "get" | "post" | "put" | "patch" | "delete";

/**
 * Everything one test file needs: an API on the test database, a clock that
 * can be moved, and a mailbox instead of SMTP and Twilio.
 */
export async function createTestApp(
  options: { messagesOn?: boolean; routes?: readonly Route[] } = {},
) {
  const config = loadConfig();
  const { db, pool } = createDatabase(config.databaseUrl, 4);
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), "gator-grease-test-"));

  let time = Date.now();
  const now = () => new Date(time);
  const outbox = { emails: [] as OutgoingEmail[], texts: [] as OutgoingText[] };
  const queued: string[] = [];
  const logger = createLogger(process.env.TEST_LOG ? "error" : "silent");

  const storage = createLocalStorage(uploadDir);
  const messenger = createMessenger({
    db,
    storage,
    queue: {
      send(_executor, name, data) {
        if (name === "deliver-message" && "messageId" in data) {
          queued.push(data.messageId);
        }
        return Promise.resolve();
      },
    },
    transports: options.messagesOn
      ? {
          email: (message) => {
            outbox.emails.push(message);
            return Promise.resolve();
          },
          text: (message) => {
            outbox.texts.push(message);
            return Promise.resolve();
          },
        }
      : { email: null, text: null },
    box: createBox(config.appSecret, "messages"),
    logger,
    now,
  });

  const context: AppContext = {
    config,
    db,
    storage,
    messenger,
    logger,
    now,
  };
  const app: Express = createApp(context, options.routes);
  const passwordHash = await hashPassword(PASSWORD);

  afterAll(async () => {
    await pool.end();
    await rm(uploadDir, { recursive: true, force: true });
  });

  async function createCompany(name = "Test Grease") {
    const [company] = await db.insert(companies).values({ name }).returning();
    if (!company) throw new Error("no company");
    return company;
  }

  async function createUser(
    companyId: string,
    roles: Role[],
    details: Partial<typeof users.$inferInsert> = {},
  ): Promise<TestUser> {
    const [user] = await db
      .insert(users)
      .values({
        companyId,
        name: "Test Person",
        initials: "TP",
        email: `${randomUUID()}@example.com`,
        status: "active",
        passwordHash: details.status === "invited" ? null : passwordHash,
        ...details,
      })
      .returning();
    if (!user) throw new Error("no user");
    await db
      .insert(userRoles)
      .values(roles.map((role) => ({ companyId, userId: user.id, role })));
    return { ...user, roles };
  }

  /** A caller without a login, on one of the two sites. */
  function guest(site: Site | null, cookie?: string) {
    return (method: Method, url: string, body?: object) => {
      let call = request(app)[method](`/api/v1${url}`);
      if (site) call = call.set("x-gg-site", site);
      if (cookie) call = call.set("cookie", cookie);
      return body ? call.send(body) : call;
    };
  }

  /** A caller who is logged in as this person. */
  async function as(user: TestUser, site: Site = homeSite(user.roles)) {
    const token = await createSession(context, db, user, site);
    return guest(site, `gg_${site}=${token}`);
  }

  return {
    app,
    context,
    db,
    outbox,
    createCompany,
    createUser,
    guest,
    as,
    /** Runs the messages that wait in the background. */
    async deliverMessages() {
      for (const id of queued.splice(0)) await messenger.deliver(id, true);
    },
    moveClock(milliseconds: number) {
      time += milliseconds;
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

/** The cookie of an answer, ready to send back. Null when there is none. */
export function cookieOf(response: request.Response): string | null {
  const header = response.get("set-cookie")?.[0];
  return header?.split(";")[0] ?? null;
}

/** The secret at the end of an invite or reset link. */
export const tokenOf = (url: string) => url.split("/").at(-1) ?? "";

/** The error part of an answer. */
export type ErrorBody = {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    details?: Record<string, unknown>;
  };
};
export const errorOf = (response: request.Response) =>
  (response.body as ErrorBody).error;
