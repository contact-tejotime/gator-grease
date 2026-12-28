/**
 * The shapes MailCRM's mail transport uses (docs/mailcrm.md §Mailboxes). MailCRM sends over SMTP and
 * reads replies over IMAP. Pure types and one error class: no env, no database, so the transport
 * modules stay testable on their own.
 */

/** What the sender hands the transport. `raw` is the finished RFC 822 message from mime.ts. */
export interface OutgoingMessage {
  from: string;
  fromName: string;
  to: string;
  subject: string;
  raw: Buffer;
  /** The `<…>` Message-ID inside `raw`. */
  messageId: string;
}

export interface SendResult {
  /** The Message-ID the recipient's server saw. */
  messageId: string;
  /** The thread key: the first References id, else the message's own id (Quickly's SMTP rule). */
  threadId: string | null;
}

/**
 * How a send failed decides what happens to the slot (docs/mailcrm.md §Sending):
 *  - `bounce` / `invalid_recipient`: permanent for this lead; the enrollment becomes bounced.
 *  - `auth` / `permission`: the server refuses this mailbox (its password, or what it sends as
 *    spam), so the next lead would fare no better; the mailbox is paused.
 *  - `transient`: try the same slot again later. With `retryAfterMs` the whole mailbox waits that
 *    long first: it reached its own sending limit.
 */
export type SendFailureKind =
  "bounce" | "invalid_recipient" | "auth" | "permission" | "transient";

export class MailSendError extends Error {
  readonly kind: SendFailureKind;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    kind: SendFailureKind,
    message: string,
    /** The SMTP reply code when there was one. */
    status?: number,
    retryAfterMs?: number,
  ) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.name = "MailSendError";
  }
}

export function isMailSendError(e: unknown): e is MailSendError {
  return (
    e instanceof MailSendError ||
    (typeof e === "object" &&
      e !== null &&
      (e as { name?: unknown }).name === "MailSendError")
  );
}

/** Credentials as the transport needs them. Never logged, never returned by the API. */
export interface SmtpCredentials {
  host: string;
  port: number;
  secure: boolean;
  startTls: boolean;
  username: string;
  password: string;
}

export interface ImapCredentials {
  host: string;
  port: number;
  ssl: boolean;
  username: string;
  password: string;
}
