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
import type { StripeGateway } from "../src/modules/online/stripe.ts";
import { createJobHandlers } from "../src/queue/handlers.ts";
import type { JobName, JobQueue } from "../src/queue/queue.ts";
import { createLocalStorage } from "../src/storage/local.ts";

export const PASSWORD = "correct horse battery";
/** Signs the messages of the Stripe stand-in. */
export const WEBHOOK_SECRET = "whsec_for_the_tests";

export type TestUser = typeof users.$inferSelect & { roles: Role[] };
type Method = "get" | "post" | "put" | "patch" | "delete";

/**
 * Everything one test file needs: an API on the test database, a clock that
 * can be moved, and a mailbox instead of SMTP and Twilio.
 */
export async function createTestApp(
  options: {
    messagesOn?: boolean;
    routes?: readonly Route[];
    /** The stand-in from fake-stripe.ts. Without it, online payment is off. */
    stripe?: StripeGateway;
  } = {},
) {
  const config = loadConfig();
  if (options.stripe) {
    config.stripe = {
      secretKey: "sk_test_nothing",
      webhookSecret: WEBHOOK_SECRET,
      live: options.stripe.live,
    };
  }
  const { db, pool } = createDatabase(config.databaseUrl, 4);
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), "gator-grease-test-"));

  let time = Date.now();
  const now = () => new Date(time);
  const outbox = { emails: [] as OutgoingEmail[], texts: [] as OutgoingText[] };
  let jobs: { name: JobName; data: unknown }[] = [];
  const queue: JobQueue = {
    send(_executor, name, data) {
      jobs.push({ name, data });
      return Promise.resolve();
    },
  };
  /** Takes the jobs of these names out of the line. */
  const takeJobs = (wanted: (name: JobName) => boolean) => {
    const taken = jobs.filter((job) => wanted(job.name));
    jobs = jobs.filter((job) => !wanted(job.name));
    return taken;
  };
  const logger = createLogger(process.env.TEST_LOG ? "error" : "silent");

  const storage = createLocalStorage(uploadDir);
  const messenger = createMessenger({
    db,
    storage,
    queue,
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
    queue,
    stripe: options.stripe ?? null,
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
      for (const { data } of takeJobs((name) => name === "deliver-message")) {
        const { messageId } = data as { messageId: string };
        await messenger.deliver(messageId, true);
      }
    },
    /**
     * Runs the other jobs that wait in the background, and those they make. A
     * job that fails goes back in line, for the next call. Answers how many.
     */
    async runJobs(): Promise<{ done: number; failed: number }> {
      const handlers = createJobHandlers(context) as Record<
        JobName,
        (data: unknown, run: { lastTry: boolean }) => Promise<void>
      >;
      const again: typeof jobs = [];
      let done = 0;
      for (;;) {
        const taken = takeJobs((name) => name !== "deliver-message");
        if (taken.length === 0) break;
        for (const job of taken) {
          try {
            await handlers[job.name](job.data, { lastTry: false });
            done += 1;
          } catch {
            again.push(job);
          }
        }
      }
      jobs.push(...again);
      return { done, failed: again.length };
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
