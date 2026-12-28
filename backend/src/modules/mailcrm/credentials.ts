import type { ImapCredentials, SmtpCredentials } from "./mail/types.ts";
import { envMailboxFor, mailServers } from "./config.ts";

/**
 * Where a mailbox's secrets come from (docs/mailcrm.md §Credentials): the env file, every time.
 * That is the project's own email login (SMTP_USER and SMTP_PASSWORD) or an entry of
 * MAILCRM_MAILBOXES (config.ts). Nothing is stored in the database, so there is nothing to seal, and
 * nothing here ever reaches an API response: callers get credentials to connect with.
 */

/** 15 minutes without sending after the server refused the credentials (Quickly's cooldown). */
const AUTH_COOLDOWN_MS = 15 * 60_000;
const authCooldown = new Map<string, number>();

/** Holds back this mailbox's campaign emails: after a refused login, or for `ms` at a sending limit. */
export function setAuthCooldown(
  mailboxId: string,
  ms = AUTH_COOLDOWN_MS,
): void {
  authCooldown.set(mailboxId, Date.now() + ms);
}

export function clearAuthCooldown(mailboxId: string): void {
  authCooldown.delete(mailboxId);
}

export function inAuthCooldown(mailboxId: string): boolean {
  const until = authCooldown.get(mailboxId);
  if (!until) return false;
  if (until < Date.now()) {
    authCooldown.delete(mailboxId);
    return false;
  }
  return true;
}

export interface MailboxIdentity {
  id: string;
  email: string;
}

/** Null when the address is no longer set in env (a detached mailbox can't send). */
export function smtpCredentials(m: MailboxIdentity): SmtpCredentials | null {
  const e = envMailboxFor(m.email);
  if (!e) return null;
  const s = mailServers();
  return {
    host: s.smtpHost,
    port: s.smtpPort,
    secure: s.smtpSecure,
    startTls: s.smtpStartTls,
    username: e.email,
    password: e.password,
  };
}

/** Null = no IMAP (MAILCRM_IMAP_HOST blank, or the mailbox left env): no reply sync for it. */
export function imapCredentials(m: MailboxIdentity): ImapCredentials | null {
  const e = envMailboxFor(m.email);
  const s = mailServers();
  if (!e || !s.imapHost) return null;
  return {
    host: s.imapHost,
    port: s.imapPort,
    ssl: s.imapSsl,
    username: e.email,
    password: e.password,
  };
}
