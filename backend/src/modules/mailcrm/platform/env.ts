import { z } from "zod/v3";
import {
  imapHostFor,
  mailboxFromLogin,
  parseEnvMailboxes,
} from "../lib/mailbox-config.ts";

const blankAsUnset = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    inner,
  );
const boolish = (d: boolean) =>
  z.preprocess(
    (v) =>
      v === undefined || v === "" ? d : v === true || v === "true" || v === "1",
    z.boolean(),
  );

const schema = z
  .object({
    APP_SECRET: z.string().min(32),
    USER_URL: z.string().url(),
    ADMIN_URL: z.string().url(),
    UPLOAD_DIR: z.string().trim().min(1),
    // The project's own email login (src/config.ts), which MailCRM sends through too.
    NODE_ENV: z.string().default("development"),
    SMTP_HOST: z.string().trim().default(""),
    SMTP_PORT: blankAsUnset(
      z.coerce.number().int().min(1).max(65535).default(587),
    ),
    SMTP_USER: z.string().trim().default(""),
    SMTP_PASSWORD: z.string().trim().default(""),
    MAIL_FROM: z.string().default(""),
    GROQ_API_KEY: z.string().default(""),
    GROQ_MODEL: blankAsUnset(z.string().default("openai/gpt-oss-120b")),
    GEMINI_API_KEY: z.string().default(""),
    GEMINI_MODEL: blankAsUnset(z.string().default("gemini-3.5-flash-lite")),
    MAILCRM_COMPANY_ID: blankAsUnset(z.string().uuid().optional()),
    MAILCRM_MODE: blankAsUnset(
      z.enum(["production", "development"]).default("production"),
    ),
    MAILCRM_TEST_TO: z.string().trim().default(""),
    MAILCRM_MAILBOXES: z.string().default(""),
    MAILCRM_SMTP_HOST: z.string().trim().default(""),
    MAILCRM_SMTP_PORT: blankAsUnset(
      z.coerce.number().int().min(1).max(65535).optional(),
    ),
    MAILCRM_IMAP_HOST: z.string().trim().optional(),
    MAILCRM_IMAP_PORT: blankAsUnset(
      z.coerce.number().int().min(1).max(65535).default(993),
    ),
    MAILCRM_PUBLIC_BASE_URL: blankAsUnset(z.string().url().optional()),
    MAILCRM_TRUSTED_PROXIES: blankAsUnset(z.string().optional()),
    MAILCRM_SMTP_ALLOW_PLAIN: boolish(false),
    MAILCRM_MAILTESTER_API_KEY: z.string().default(""),
    MAILCRM_MAILTESTER_URL: blankAsUnset(
      z.string().url().default("https://happy.mailtester.ninja/ninja"),
    ),
  })
  .superRefine((v, ctx) => {
    const m = parseEnvMailboxes(v.MAILCRM_MAILBOXES);
    if (!m.ok)
      ctx.addIssue({
        code: "custom",
        path: ["MAILCRM_MAILBOXES"],
        message: m.error,
      });
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `MailCRM settings are missing or wrong:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")} ${i.message}`).join("\n")}`,
  );
}
const {
  NODE_ENV,
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASSWORD,
  MAIL_FROM,
  ...settings
} = parsed.data;

/** The project's own login, unless MAILCRM_MAILBOXES names other mailboxes ("[]" names none). */
const projectMailbox = settings.MAILCRM_MAILBOXES.trim()
  ? null
  : mailboxFromLogin({
      host: SMTP_HOST,
      user: SMTP_USER,
      password: SMTP_PASSWORD,
      from: MAIL_FROM,
    });

/** The project's password only ever goes to the project's server, whatever MAILCRM_SMTP_* says. */
function smtpServer(): { host: string; port: number } {
  const project = SMTP_HOST
    ? { host: SMTP_HOST, port: SMTP_PORT }
    : { host: "smtp.gmail.com", port: 465 };
  if (projectMailbox) return project;
  const { MAILCRM_SMTP_HOST: host, MAILCRM_SMTP_PORT: port } = settings;
  return {
    host: host || project.host,
    port: port ?? (host ? 465 : project.port),
  };
}
const smtp = smtpServer();

export const env = {
  ...settings,
  /** Where tracking and unsubscribe links point when MAILCRM_PUBLIC_BASE_URL is blank. */
  APP_BASE_URL: settings.USER_URL,
  PROJECT_MAILBOX: projectMailbox,
  MAILCRM_SMTP_HOST: smtp.host,
  MAILCRM_SMTP_PORT: smtp.port,
  MAILCRM_IMAP_HOST: settings.MAILCRM_IMAP_HOST ?? imapHostFor(smtp.host),
  /**
   * With the project's login only the server (NODE_ENV=production) writes to leads. Anywhere else
   * every email goes to this address or, when it is blank, to the mailbox itself.
   */
  MAILCRM_TEST_TO:
    settings.MAILCRM_TEST_TO ||
    (projectMailbox && NODE_ENV !== "production" ? projectMailbox.email : ""),
};
/** The origins a browser may call the MCP endpoint from. */
export const corsOrigins = [env.ADMIN_URL, env.USER_URL].map(
  (value) => new URL(value).origin,
);
