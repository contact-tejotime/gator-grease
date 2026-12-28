import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  imapClient,
  sanitizeConnectionError,
  smtpSend,
  testImapConnection,
} from "../../src/modules/mailcrm/mail/smtp.ts";
import { standInInbox } from "./stand-in-inbox.ts";

/**
 * MailCRM through the project's own Gmail login (docs/mailcrm.md §4). First which mailbox and servers
 * the settings give, then what Gmail's answers mean for a lead. Needs no database and no network.
 */

const LOGIN = {
  NODE_ENV: "production",
  SMTP_HOST: "smtp.gmail.com",
  SMTP_PORT: "587",
  SMTP_USER: "Office@example.com",
  SMTP_PASSWORD: "sample app password",
  MAIL_FROM: "Gator Grease <office@example.com>",
  MAILCRM_MAILBOXES: "",
  MAILCRM_TEST_TO: "",
  MAILCRM_SMTP_HOST: "",
  MAILCRM_SMTP_PORT: "",
  MAILCRM_IMAP_HOST: undefined,
  MAILCRM_IMAP_PORT: "",
};
const OTHERS = JSON.stringify([
  { email: "sales@example.com", password: "another app password" },
]);

async function settings(changes: Record<string, string | undefined> = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries({ ...LOGIN, ...changes }))
    vi.stubEnv(name, value);
  const { env } = await import("../../src/modules/mailcrm/platform/env.ts");
  const config = await import("../../src/modules/mailcrm/config.ts");
  return {
    mailboxes: config.envMailboxes(),
    servers: config.mailServers(),
    testTo: env.MAILCRM_TEST_TO,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the project's own email login", () => {
  it("is MailCRM's mailbox, at Gmail's servers, with nothing else to set", async () => {
    const { mailboxes, servers } = await settings();
    expect(mailboxes).toEqual([
      {
        email: "office@example.com",
        password: "sample app password",
        initialName: "Gator Grease",
      },
    ]);
    expect(servers).toEqual({
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      smtpSecure: false,
      smtpStartTls: true,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapSsl: true,
    });
  });

  it("gives no mailbox while the project's email is off, or its login is no address", async () => {
    for (const off of [
      { SMTP_HOST: "" },
      { SMTP_USER: "" },
      { SMTP_PASSWORD: "" },
      { SMTP_USER: "apikey" },
    ])
      expect((await settings(off)).mailboxes).toEqual([]);
  });

  it("takes the first sender name from MAIL_FROM, when there is one", async () => {
    const name = async (MAIL_FROM: string) =>
      (await settings({ MAIL_FROM })).mailboxes[0]!.initialName;
    expect(await name('"Gator Grease, Inc." <office@example.com>')).toBe(
      "Gator Grease, Inc.",
    );
    expect(await name("office@example.com")).toBeUndefined();
    expect(await name(" <office@example.com>")).toBeUndefined();
  });

  it("only ever goes to its own server", async () => {
    const { servers } = await settings({
      MAILCRM_SMTP_HOST: "smtp.other.example",
      MAILCRM_SMTP_PORT: "465",
    });
    expect(servers).toMatchObject({
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
    });
  });

  it("gives way to MAILCRM_MAILBOXES, on the same server unless another is set", async () => {
    const same = await settings({ MAILCRM_MAILBOXES: OTHERS });
    expect(same.mailboxes.map((m) => m.email)).toEqual(["sales@example.com"]);
    expect(same.servers).toMatchObject({
      smtpHost: "smtp.gmail.com",
      smtpPort: 587,
      imapHost: "imap.gmail.com",
    });
    const other = await settings({
      MAILCRM_MAILBOXES: OTHERS,
      MAILCRM_SMTP_HOST: "smtp.other.example",
    });
    // Nobody can guess where another provider keeps its replies: send only, until it is set.
    expect(other.servers).toMatchObject({
      smtpHost: "smtp.other.example",
      smtpPort: 465,
      imapHost: "",
    });
    expect((await settings({ MAILCRM_MAILBOXES: "[]" })).mailboxes).toEqual([]);
  });

  it("reads no replies when MAILCRM_IMAP_HOST is set but empty", async () => {
    const { servers } = await settings({ MAILCRM_IMAP_HOST: "" });
    expect(servers.imapHost).toBe("");
  });

  it("writes to leads unless MAILCRM_TEST_TO is set, whatever NODE_ENV says", async () => {
    const testTo = async (changes: Record<string, string | undefined>) =>
      (await settings(changes)).testTo;
    const MAILCRM_TEST_TO = "me@example.com";
    for (const NODE_ENV of ["production", "development", "test", undefined]) {
      expect(await testTo({ NODE_ENV })).toBe("");
      expect(await testTo({ NODE_ENV, MAILCRM_TEST_TO })).toBe(MAILCRM_TEST_TO);
    }
  });
});

type Step = "auth" | "from" | "to" | "data" | "message";

/** A mail server that takes everything, except that it gives `answer` at one step. */
async function sendTo(step: Step, answer: string) {
  const say: Record<Step, string> = {
    auth: "235 2.7.0 Accepted",
    from: "250 2.1.0 OK",
    to: "250 2.1.5 OK",
    data: "354 Go ahead",
    message: "250 2.0.0 OK",
  };
  say[step] = answer;
  const server = net.createServer((socket) => {
    let buffer = "";
    let inMessage = false;
    const reply = (text: string) => socket.write(`${text}\r\n`);
    reply("220 smtp.test ESMTP");
    socket.on("error", () => undefined);
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let end: number;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end).toUpperCase();
        buffer = buffer.slice(end + 2);
        if (inMessage) {
          if (line !== ".") continue;
          inMessage = false;
          reply(say.message);
        } else if (line.startsWith("EHLO"))
          reply("250-smtp.test\r\n250 AUTH PLAIN");
        else if (line.startsWith("AUTH")) reply(say.auth);
        else if (line.startsWith("MAIL FROM")) reply(say.from);
        else if (line.startsWith("RCPT TO")) reply(say.to);
        else if (line === "DATA") {
          inMessage = say.data.startsWith("354");
          reply(say.data);
        } else if (line === "QUIT") socket.end("221 bye\r\n");
        else reply("250 OK");
      }
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  try {
    return await smtpSend(
      {
        from: "office@example.com",
        fromName: "",
        to: "lead@example.org",
        subject: "Hi",
        raw: Buffer.from("Subject: Hi\r\n\r\nHello\r\n"),
        messageId: "<1@example.com>",
      },
      {
        host: "127.0.0.1",
        port: (server.address() as net.AddressInfo).port,
        secure: false,
        startTls: false,
        username: "office@example.com",
        password: "sample app password",
      },
      { allowPrivateHosts: true, allowPlain: true, timeoutSeconds: 3 },
    );
  } finally {
    server.close();
  }
}

/** Word for word from Google's list of Gmail's SMTP answers, 2026-12-28. */
const DAY_LIMIT =
  "550-5.4.5 Daily user sending limit exceeded. For more information on Gmail\r\n550 5.4.5 sending limits go to https://support.google.com/a/answer/166852";

describe("Gmail's answers", () => {
  it.each<[string, Step, string]>([
    ["the day's limit", "data", DAY_LIMIT],
    ["the day's limit after the text", "message", DAY_LIMIT],
    ["the day's limit at the address", "to", DAY_LIMIT],
    [
      "too many sign-ins",
      "auth",
      "454 4.7.0 Too many sign-in attempts, try again later.",
    ],
    [
      "sending too fast",
      "from",
      "421 4.7.28 Gmail has detected an unusual rate of email. To protect our users from spam, email has been temporarily rate limited.",
    ],
    [
      "a relay's limit",
      "message",
      "550 5.7.1 Daily SMTP relay sending limit exceeded for this customer.",
    ],
  ])(
    "%s: the lead stays and the mailbox waits an hour",
    async (...[, step, answer]) => {
      const refused = await sendTo(step, answer).catch((e: unknown) => e);
      expect(refused).toMatchObject({
        kind: "transient",
        retryAfterMs: 60 * 60_000,
      });
      expect(sanitizeConnectionError((refused as Error).message)).toBe(
        "Sending limit reached at the mail server — MailCRM tries again every hour",
      );
    },
  );

  it.each<[string, Step, string]>([
    [
      "a lead who gets too much mail right now",
      "to",
      "450 4.2.1 The user you are trying to contact is receiving email too quickly.",
    ],
    [
      "a fault at Gmail",
      "message",
      "451 4.3.0 Mail server temporarily rejected message.",
    ],
  ])("%s: only this email waits", async (...[, step, answer]) => {
    const refused = await sendTo(step, answer).catch((e: unknown) => e);
    expect(refused).toMatchObject({
      kind: "transient",
      retryAfterMs: undefined,
    });
  });

  it.each<[string, Step, string]>([
    [
      "spam",
      "message",
      "550 5.7.1 This message is likely unsolicited email. To reduce the amount of spam sent to Gmail, this message has been blocked.",
    ],
    [
      "a risky text",
      "message",
      "552 5.7.0 This message was blocked because its content presents a potential security issue.",
    ],
    ["a blocked account", "from", "550 5.7.0 Email sending denied."],
  ])("%s: the mailbox stops, no lead is lost", async (...[, step, answer]) => {
    const refused = await sendTo(step, answer).catch((e: unknown) => e);
    expect(refused).toMatchObject({ kind: "permission" });
    expect(sanitizeConnectionError((refused as Error).message)).toContain(
      "blocked the email",
    );
  });

  it.each<[string, Step, string, string]>([
    [
      "a wrong password",
      "auth",
      "535 5.7.8 Username and Password not accepted.",
      "auth",
    ],
    [
      "an address that does not exist",
      "to",
      "550 5.1.1 The email account that you tried to reach does not exist.",
      "invalid_recipient",
    ],
    // The LEAD's mailbox is full: that must not make ours wait.
    [
      "a lead whose mailbox is full",
      "to",
      "552 5.2.2 Mailbox quota exceeded.",
      "invalid_recipient",
    ],
    [
      "a refused message",
      "message",
      "554 5.6.0 Mail message is malformed. Not accepted.",
      "bounce",
    ],
  ])("%s still counts as before", async (...[, step, answer, kind]) => {
    await expect(sendTo(step, answer)).rejects.toMatchObject({ kind });
  });
});

/** On 2026-12-28 Gmail once took 3.5 minutes for a login that is usually done in 4 seconds. */
describe("Gmail's inbox", () => {
  const check = async (
    how: { quietAt?: string; slowMs?: number },
    timeoutSeconds = 0,
  ) =>
    testImapConnection(await standInInbox(how), {
      allowPrivateHosts: true,
      allowPlain: true,
      timeoutSeconds,
    });

  it("passes the test once it is open, with or without an answer to the goodbye", async () => {
    expect(await check({ quietAt: "LOGOUT" })).toMatchObject({ ok: true });
  });

  it("fails the test in good time when it answers too slowly", async () => {
    const { ok, error } = await check({ slowMs: 150 }, 0.2);
    expect(ok).toBe(false);
    expect(sanitizeConnectionError(error)).toBe("Connection timed out");
  });

  it("ends one check when it goes quiet, not the whole backend", async () => {
    const client = imapClient(
      await standInInbox({ quietAt: "NOOP" }),
      null,
      50,
    );
    await client.connect();
    await client.noop().catch(() => undefined);
    expect(client.usable).toBe(false);
  });
});
