import { randomUUID } from "node:crypto";
import net from "node:net";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { resetConfigCache } from "../../src/modules/mailcrm/config.ts";
import { onMailcrmEvent } from "../../src/modules/mailcrm/events.ts";
import { buildNotification } from "../../src/modules/mailcrm/notifications.service.ts";
import { exec, one } from "../../src/modules/mailcrm/platform/db.ts";
import { env } from "../../src/modules/mailcrm/platform/env.ts";
import { sendSlot } from "../../src/modules/mailcrm/send-worker.ts";
import {
  diagnoseMailbox,
  sendTestEmail,
} from "../../src/modules/mailcrm/smtp.service.ts";
import { processInbound } from "../../src/modules/mailcrm/unibox/inbound.ts";
import { createTestApp } from "../helpers.ts";
import { gmailReport } from "./gmail-report.ts";

/*
 * The sender's checks against the real tables; what is sent goes to a stand-in on this computer.
 * The sending itself: scripts/smoke-mailcrm-send.mjs.
 */

await createTestApp();
afterEach(() => {
  vi.useRealTimers();
});

async function insert(table: string, row: Record<string, unknown>) {
  const columns = Object.keys(row);
  const made = await one<{ id: string }>(
    `insert into ${table} (${columns.join(", ")})
     values (${columns.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    Object.values(row),
  );
  return made!.id;
}

/**
 * After an hour offline, every email of that hour is due at once. The mailbox's wait between two
 * emails holds all but one back, and each of those used to announce it again, every minute.
 */
it("announces a mailbox's wait once a day, however many emails it holds back", async () => {
  const noon = new Date("2026-12-14T12:00:00Z");
  vi.useFakeTimers({ toFake: ["Date"], now: noon });

  const mailbox_id = await insert("mailcrm_mailbox", {
    email: `${randomUUID()}@example.com`,
    wait_minutes: 5,
  });
  const campaign_id = await insert("mailcrm_campaign", { name: "Late" });
  await insert("mailcrm_step", { campaign_id, position: 0 });
  const enroll = async () => {
    const lead_id = await insert("mailcrm_lead", {
      email: `${randomUUID()}@example.com`,
    });
    return {
      lead_id,
      campaign_lead_id: await insert("mailcrm_campaign_lead", {
        campaign_id,
        lead_id,
      }),
    };
  };
  const sent = await enroll();
  const sentAt = (at: string) =>
    insert("mailcrm_email_log", {
      campaign_id,
      lead_id: sent.lead_id,
      mailbox_id,
      step_position: 0,
      message_id: `<${randomUUID()}@example.com>`,
      sent_at: at,
    });
  const late: string[] = [];
  for (let i = 0; i < 3; i++) {
    late.push(
      await insert("mailcrm_queue_slot", {
        campaign_id,
        campaign_lead_id: (await enroll()).campaign_lead_id,
        step_position: 0,
        mailbox_id,
        scheduled_date: "2026-12-14",
        scheduled_at: "2026-12-14T11:00:00Z",
      }),
    );
  }
  const announced: unknown[] = [];
  onMailcrmEvent((event, data) => {
    if (event === "rate_limit" && data.inbox_id === mailbox_id)
      announced.push(data.last_sent);
  });

  await sentAt("2026-12-14T11:59:00Z");
  for (const slot of [...late, ...late])
    expect(await sendSlot(slot)).toBe("kept:rate_limit");
  expect(announced).toEqual(["2026-12-14T11:59:00.000Z"]);

  vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  await sentAt("2026-12-15T11:59:00Z");
  for (const slot of late) expect(await sendSlot(slot)).toBe("kept:rate_limit");
  expect(announced).toEqual([
    "2026-12-14T11:59:00.000Z",
    "2026-12-15T11:59:00.000Z",
  ]);

  await exec("delete from mailcrm_campaign where id = $1", [campaign_id]);
});

const NOON = new Date("2026-12-14T12:00:00Z");

/** A campaign with one email due per lead, from a mailbox that a stand-in mail server knows. */
async function dueEmails(count: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  const email = `${randomUUID()}@example.com`;
  const mailbox_id = await insert("mailcrm_mailbox", { email });
  const campaign_id = await insert("mailcrm_campaign", { name: "Due" });
  await insert("mailcrm_step", { campaign_id, position: 0 });
  const leads = [];
  for (let i = 0; i < count; i++) {
    const address = `${randomUUID()}@example.org`;
    const lead_id = await insert("mailcrm_lead", { email: address });
    const campaign_lead_id = await insert("mailcrm_campaign_lead", {
      campaign_id,
      lead_id,
    });
    const slot = await insert("mailcrm_queue_slot", {
      campaign_id,
      campaign_lead_id,
      step_position: 0,
      mailbox_id,
      scheduled_date: "2026-12-14",
      scheduled_at: "2026-12-14T11:00:00Z",
    });
    leads.push({ address, lead_id, slot });
  }

  const server = {
    refuse: "",
    logins: 0,
    taken: 0,
    recipients: [] as string[],
  };
  const listener = net.createServer((socket) => {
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
          if (!server.refuse) server.taken++;
          reply(server.refuse || "250 2.0.0 OK");
        } else if (line.startsWith("EHLO"))
          reply("250-smtp.test\r\n250 AUTH PLAIN");
        else if (line.startsWith("AUTH")) {
          server.logins++;
          reply("235 2.7.0 Accepted");
        } else if (line.startsWith("RCPT TO")) {
          server.recipients.push(line.replace(/^.*<|>.*$/g, "").toLowerCase());
          reply("250 2.1.5 OK");
        } else if (line === "DATA") {
          inMessage = true;
          reply("354 Go ahead");
        } else if (line === "QUIT") socket.end("221 bye\r\n");
        else reply("250 OK");
      }
    });
  });
  await new Promise<void>((ready) => listener.listen(0, "127.0.0.1", ready));
  onTestFinished(async () => {
    listener.close();
    await exec("delete from mailcrm_campaign where id = $1", [campaign_id]);
  });
  env.MAILCRM_MAILBOXES = JSON.stringify([{ email, password: "sample" }]);
  env.MAILCRM_SMTP_HOST = "127.0.0.1";
  env.MAILCRM_SMTP_PORT = (listener.address() as net.AddressInfo).port;
  env.MAILCRM_SMTP_ALLOW_PLAIN = true;
  resetConfigCache();
  return { email, mailbox_id, campaign_id, leads, server };
}

/** What is left of a lead: its status, its planned emails, its logged emails and its replies. */
const lead = (campaign_id: string, lead_id: string) =>
  one(
    `select cl.enrollment_status as status,
            (select count(*)::int from mailcrm_queue_slot q where q.campaign_lead_id = cl.id) as planned,
            (select count(*)::int from mailcrm_email_log l where l.campaign_id = $1 and l.lead_id = $2) as logged,
            (select count(*)::int from mailcrm_lead_reply r where r.campaign_id = $1 and r.lead_id = $2) as replies
       from mailcrm_campaign_lead cl where cl.campaign_id = $1 and cl.lead_id = $2`,
    [campaign_id, lead_id],
  );

it("at Gmail's daily limit keeps every lead, asks no more, and sends an hour later", async () => {
  const { campaign_id, leads, server } = await dueEmails(2);
  const [first, second] = leads;
  server.refuse =
    "550-5.4.5 Daily user sending limit exceeded. For more information on Gmail\r\n550 5.4.5 sending limits go to https://support.google.com/a/answer/166852";

  expect(await sendSlot(first!.slot)).toBe("transient");
  expect(await sendSlot(second!.slot)).toBe("kept:mailbox_paused");
  vi.setSystemTime(NOON.getTime() + 59 * 60_000);
  expect(await sendSlot(first!.slot)).toBe("kept:mailbox_paused");
  expect(server.logins).toBe(1);
  for (const { lead_id } of leads)
    expect(await lead(campaign_id, lead_id)).toEqual({
      status: "active",
      planned: 1,
      logged: 0,
      replies: 0,
    });

  server.refuse = "";
  vi.setSystemTime(NOON.getTime() + 61 * 60_000);
  expect(await sendSlot(first!.slot)).toBe("sent");
  expect(server.taken).toBe(1);
});

it("sends a test to MAILCRM_TEST_TO while that is on, and says so", async () => {
  const { mailbox_id, server } = await dueEmails(1);
  env.MAILCRM_TEST_TO = "me@example.com";
  onTestFinished(() => {
    env.MAILCRM_TEST_TO = "";
  });
  expect(await sendTestEmail(mailbox_id, "friend@example.org")).toMatchObject({
    ok: true,
    toEmail: "me@example.com",
  });
  expect(server.recipients).toEqual(["me@example.com"]);
});

it("sends Diagnose's test message to MAILCRM_TEST_TO while that is on", async () => {
  const { mailbox_id, server } = await dueEmails(1);
  env.MAILCRM_TEST_TO = "me@example.com";
  onTestFinished(() => {
    env.MAILCRM_TEST_TO = "";
  });
  expect(await diagnoseMailbox(mailbox_id, "friend@example.org")).toMatchObject(
    { ok: true },
  );
  expect(server.recipients).toEqual(["me@example.com"]);
});

it("stops the mailbox, and keeps the lead, when Gmail takes an email for spam", async () => {
  const { campaign_id, mailbox_id, leads, server } = await dueEmails(1);
  server.refuse =
    "550 5.7.1 This message is likely unsolicited email. To reduce the amount of spam sent to Gmail, this message has been blocked.";
  const told: Record<string, unknown>[] = [];
  onMailcrmEvent((event, data) => {
    if (event === "token_expired" && data.inbox_id === mailbox_id)
      told.push(data);
  });

  expect(await sendSlot(leads[0]!.slot)).toBe("auth_failed");
  expect(await lead(campaign_id, leads[0]!.lead_id)).toMatchObject({
    status: "active",
    planned: 1,
  });
  expect(
    await one("select paused from mailcrm_mailbox where id = $1", [mailbox_id]),
  ).toEqual({ paused: true });
  expect(told).toHaveLength(1);
  const notice = buildNotification("token_expired", told[0]!);
  expect(notice.title).toMatch(/^The mail server blocked an email/);
  expect(notice.message).toContain("likely unsolicited email");
});

it("gives a lead up only when Gmail's report says the address is no good", async () => {
  const { email, mailbox_id, campaign_id, leads } = await dueEmails(1);
  const { address, lead_id } = leads[0]!;
  const sent = `<${randomUUID()}@example.com>`;
  await insert("mailcrm_email_log", {
    campaign_id,
    lead_id,
    mailbox_id,
    step_position: 0,
    message_id: sent,
    thread_id: sent,
    sent_at: NOON,
  });
  const report = async (about: { action: string; text?: string }) =>
    (
      await processInbound(
        { id: mailbox_id, email },
        await gmailReport({
          subject: about.action === "delayed" ? "Delay" : "Failure",
          about: address,
          inReplyTo: sent,
          ...about,
        }),
      )
    ).kind;
  const untouched = { status: "active", planned: 1, logged: 1, replies: 0 };

  expect(await report({ action: "delayed" })).toBe("message");
  expect(await lead(campaign_id, lead_id)).toEqual(untouched);
  expect(
    await report({
      action: "failed",
      text: "You have reached a limit for sending mail. Your message was not sent.",
    }),
  ).toBe("message");
  expect(await lead(campaign_id, lead_id)).toEqual(untouched);

  expect(await report({ action: "failed" })).toBe("bounce");
  expect(await lead(campaign_id, lead_id)).toEqual({
    ...untouched,
    status: "bounced",
    planned: 0,
  });
});
