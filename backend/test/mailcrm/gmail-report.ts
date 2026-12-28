import { parseRaw } from "../../src/modules/mailcrm/unibox/sync.ts";

/** A delivery report the way Gmail writes one, read by MailCRM's own parser. */
export function gmailReport(report: {
  /** "Failure" or "Delay", as in Gmail's "Delivery Status Notification (…)". */
  subject: string;
  action: string;
  status?: string;
  text?: string;
  about?: string;
  inReplyTo?: string;
}) {
  const about = report.about ?? "gone@example.org";
  const failed = report.action === "failed";
  const status = report.status ?? (failed ? "5.1.1" : "4.4.1");
  const text =
    report.text ??
    (failed
      ? `** Address not found **\n\nYour message wasn't delivered to ${about} because the address couldn't be found, or is unable to receive mail.\n\nLearn more here: https://support.google.com/mail/?p=NoSuchUser\n\nThe response was:\n\n550 5.1.1 The email account that you tried to reach does not exist.`
      : `** Delivery incomplete **\n\nThere was a temporary problem delivering your message to ${about}. Gmail will retry for 47 more hours. You'll be notified if the delivery fails permanently.`);
  const answered = report.inReplyTo ?? "<first@example.com>";
  const raw = [
    "From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
    "To: office@example.com",
    "Auto-Submitted: auto-replied",
    `Subject: Delivery Status Notification (${report.subject})`,
    `Message-ID: <${crypto.randomUUID()}@mx.google.com>`,
    `In-Reply-To: ${answered}`,
    `References: ${answered}`,
    `X-Failed-Recipients: ${about}`,
    "Date: Mon, 14 Dec 2026 04:05:06 -0800 (PST)",
    'Content-Type: multipart/report; boundary="outer"; report-type=delivery-status',
    "",
    "--outer",
    'Content-Type: multipart/related; boundary="related"',
    "",
    "--related",
    'Content-Type: multipart/alternative; boundary="both"',
    "",
    "--both",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    text,
    "",
    "--both",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    `<html><body><p>${text.replaceAll("\n", "<br>")}</p></body></html>`,
    "",
    "--both--",
    "--related--",
    "--outer",
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; googlemail.com",
    `X-Original-Message-ID: ${answered}`,
    "",
    `Final-Recipient: rfc822; ${about}`,
    `Action: ${report.action}`,
    `Status: ${status}`,
    "Last-Attempt-Date: Mon, 14 Dec 2026 04:05:06 -0800 (PST)",
    "",
    "--outer",
    "Content-Type: message/rfc822",
    "",
    "From: office@example.com",
    `To: ${about}`,
    "Subject: Grease traps",
    `Message-ID: ${answered}`,
    "",
    "Hello",
    "",
    "--outer--",
    "",
  ].join("\r\n");
  return parseRaw(Buffer.from(raw), `INBOX:1:${crypto.randomUUID()}`, 1, null);
}
