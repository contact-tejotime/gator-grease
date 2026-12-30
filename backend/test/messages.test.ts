import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "../src/db/client.ts";
import { messages } from "../src/db/schema/index.ts";
import { createBox } from "../src/lib/crypto.ts";
import { createLogger } from "../src/lib/logger.ts";
import { createMessenger } from "../src/messages/messenger.ts";
import { emailHtml } from "../src/messages/render.ts";
import type { MessageContent } from "../src/messages/templates.ts";
import {
  createTransports,
  type Transports,
} from "../src/messages/transports.ts";
import { createPgBossQueue } from "../src/queue/queue.ts";
import { createTestApp } from "./helpers.ts";

const test = await createTestApp();
const { config, db, storage } = test.context;
const logger = createLogger("silent");
let companyId: string;

const content: MessageContent = {
  template: "test",
  subject: "Hello",
  lines: ["Hi <b>Jay</b>,"],
  button: { label: "Open", url: "https://example.com/invite/secret-token" },
  text: "Open {link}",
};

beforeAll(async () => {
  companyId = (await test.createCompany()).id;
});

function setUp(transports: Transports) {
  const sent: string[] = [];
  const messenger = createMessenger({
    db,
    transports,
    queue: {
      send(_executor, _name, data) {
        if ("messageId" in data) sent.push(data.messageId);
        return Promise.resolve();
      },
    },
    box: createBox(config.appSecret, "messages"),
    storage,
    logger,
    now: () => new Date(),
  });
  const send = (channel: "email" | "text", to: string) =>
    messenger.send(db, { companyId, company: "Gator", channel, to, content });
  const find = async (recipient: string) => {
    const [row] = await db
      .select()
      .from(messages)
      .where(eq(messages.recipient, recipient));
    if (!row) throw new Error("no message");
    return row;
  };
  return { messenger, sent, send, find };
}

describe("messenger", () => {
  it("stores a message that cannot be sent, and queues nothing", async () => {
    const { sent, send, find } = setUp({ email: null, text: null });
    await send("email", "off@example.com");
    expect(await find("off@example.com")).toMatchObject({
      status: "not_configured",
      sealedBody: null,
      subject: "Hello",
    });
    expect(sent).toEqual([]);
  });

  it("tries again after an error, and gives up on the last try", async () => {
    const email = vi.fn().mockRejectedValue(new Error("mail server down"));
    const { messenger, sent, send, find } = setUp({ email, text: null });
    await send("email", "down@example.com");
    const id = sent[0] ?? "";

    await expect(messenger.deliver(id, false)).rejects.toThrow("down");
    expect(await find("down@example.com")).toMatchObject({
      status: "queued",
      error: "mail server down",
    });
    await messenger.deliver(id, true);
    expect(await find("down@example.com")).toMatchObject({
      status: "failed",
      sealedBody: null,
    });
  });

  it("sends a message once", async () => {
    const text = vi.fn().mockResolvedValue(undefined);
    const { messenger, sent, send, find } = setUp({ email: null, text });
    await send("text", "+12395550199");
    const waiting = await find("+12395550199");
    expect(waiting.sealedBody).not.toContain("secret-token");
    expect(waiting.body).toBe("Open [private link]");

    await messenger.deliver(sent[0] ?? "", false);
    await messenger.deliver(sent[0] ?? "", false);
    expect(text).toHaveBeenCalledExactlyOnceWith({
      to: "+12395550199",
      text: "Open https://example.com/invite/secret-token",
    });
  });

  it("escapes names in the email", () => {
    const html = emailHtml(content, "Gator & Co");
    expect(html).toContain("Hi &#60;b&#62;Jay");
    expect(html).toContain("Gator &#38; Co");
  });
});

describe("transports", () => {
  it("are off without keys", () => {
    expect(createTransports({ smtp: null, twilio: null })).toMatchObject({
      email: null,
      text: null,
    });
  });

  it("call Twilio the way its API asks for, and report its reason", async () => {
    const answers = [
      new Response("{}", { status: 201 }),
      Response.json(
        { code: 21211, message: "Invalid number" },
        { status: 400 },
      ),
    ];
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockImplementation(() => Promise.resolve(answers.shift() as Response));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { text } = createTransports({
        smtp: null,
        twilio: { accountSid: "AC1", authToken: "t", from: "MG9" },
      });
      await text?.({ to: "+12395550199", text: "Hi" });
      const [url, init] = fetchMock.mock.calls[0] ?? [];
      expect(url).toBe(
        "https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json",
      );
      expect(String(init?.body as URLSearchParams)).toBe(
        "To=%2B12395550199&Body=Hi&MessagingServiceSid=MG9",
      );
      await expect(text?.({ to: "+1", text: "Hi" })).rejects.toThrow(
        "Twilio answered 400, code 21211: Invalid number",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("job queue on PostgreSQL", () => {
  it("runs a job only when its transaction was saved", async () => {
    const queue = createPgBossQueue(config.databaseUrl, logger);
    const { db: own, pool } = createDatabase(config.databaseUrl, 2);
    const done: string[] = [];
    await queue.start({
      "deliver-message": ({ messageId }) => {
        done.push(messageId);
        return Promise.resolve();
      },
      "clean-up": () => Promise.resolve(),
      "contract-visits": () => Promise.resolve(),
      "visit-reminders": () => Promise.resolve(),
      "held-invoices": () => Promise.resolve(),
      "stripe-news": () => Promise.resolve(),
      "check-online-payments": () => Promise.resolve(),
      "close-pay-pages": () => Promise.resolve(),
      "charge-saved-card": () => Promise.resolve(),
      "payment-declined": () => Promise.resolve(),
      "forget-card": () => Promise.resolve(),
    });
    try {
      await own
        .transaction(async (tx) => {
          await queue.send(tx, "deliver-message", { messageId: "undone" });
          throw new Error("roll back");
        })
        .catch(() => undefined);
      await queue.send(
        own,
        "deliver-message",
        { messageId: "much later" },
        { afterSeconds: 3600 },
      );
      await own.transaction((tx) =>
        queue.send(tx, "deliver-message", { messageId: "saved" }),
      );
      await vi.waitFor(() => expect(done).toEqual(["saved"]), {
        timeout: 10_000,
        interval: 200,
      });
    } finally {
      await queue.stop();
      await pool.end();
    }
  });
});
