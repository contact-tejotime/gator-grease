import { env } from "./platform/env.ts";
import { API_PREFIX } from "./platform/constants.ts";
import {
  inferSmtpTls,
  parseEnvMailboxes,
  type EnvMailbox,
} from "./lib/mailbox-config.ts";
import type { SmtpPolicy } from "./mail/smtp.ts";

/** MailCRM's env-derived configuration, read in one place (docs/mailcrm.md §Configuration). */

/** Tracking links and unsubscribe pages hang off this. */
export function publicBaseUrl(): string {
  return (env.MAILCRM_PUBLIC_BASE_URL ?? env.APP_BASE_URL).replace(/\/+$/, "");
}

export const PUBLIC_PREFIX = `${API_PREFIX}/public/mailcrm`;

export function publicUrl(path: string): string {
  return `${publicBaseUrl()}${PUBLIC_PREFIX}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Where every email's tracking pixel, click redirects and unsubscribe page live: this API's public
 * address. `/o/…`, `/c/…` and `/u/…` are appended to it. Quickly also offered a Beacon relay and a
 * per-mailbox tracking hostname (a CNAME); the owner removed both on 2026-12-11, since the API
 * is already public on HTTPS through the user site (docs/mailcrm.md §5E.3).
 */
export function trackingBase(): string {
  return `${publicBaseUrl()}${PUBLIC_PREFIX}`;
}

/** The unsubscribe link of a preview or test email: the placeholder page saying nothing changed. */
export function previewUnsubscribeUrl(): string {
  return `${trackingBase()}/u/preview`;
}

/**
 * The SMTP host comes from env, never from a request, so the private-address check (an SSRF guard
 * for hosts an admin types) has nothing to guard; it stays off so a test can point at 127.0.0.1.
 */
export function smtpPolicy(): SmtpPolicy {
  return {
    allowPrivateHosts: true,
    allowPlain: env.MAILCRM_SMTP_ALLOW_PLAIN,
    timeoutSeconds: 0,
  };
}

export interface MailServers {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpStartTls: boolean;
  /** Blank = no IMAP: the mailboxes send only, and nothing reads their replies. */
  imapHost: string;
  imapPort: number;
  imapSsl: boolean;
}

/** The mail servers, shared by every mailbox; platform/env.ts picks them (the project's own: Gmail). */
export function mailServers(): MailServers {
  const tls = inferSmtpTls(env.MAILCRM_SMTP_PORT, env.MAILCRM_SMTP_ALLOW_PLAIN);
  return {
    smtpHost: env.MAILCRM_SMTP_HOST,
    smtpPort: env.MAILCRM_SMTP_PORT,
    smtpSecure: tls.secure,
    smtpStartTls: tls.startTls,
    imapHost: env.MAILCRM_IMAP_HOST,
    imapPort: env.MAILCRM_IMAP_PORT,
    // 143 is IMAP's plain/STARTTLS port; everything else (Gmail: 993) is implicit SSL.
    imapSsl: env.MAILCRM_IMAP_PORT !== 143,
  };
}

let parsed: EnvMailbox[] | null = null;

/**
 * The project's own email login, or the mailboxes MAILCRM_MAILBOXES names in its place. Validated at
 * boot by platform/env.ts (so this cannot fail here).
 */
export function envMailboxes(): EnvMailbox[] {
  if (!parsed) {
    const r = parseEnvMailboxes(env.MAILCRM_MAILBOXES);
    parsed = env.PROJECT_MAILBOX
      ? [env.PROJECT_MAILBOX]
      : r.ok
        ? r.mailboxes
        : [];
  }
  return parsed;
}

export function envMailboxFor(email: string): EnvMailbox | undefined {
  const e = email.trim().toLowerCase();
  return envMailboxes().find((m) => m.email === e);
}

/** Tests: re-read the env. */
export function resetConfigCache(): void {
  parsed = null;
}
