import { z } from "zod";

/** Reads every setting from the environment once, and fails early with a clear list. */

/** An empty line in .env ("SMTP_HOST=") means "not set". */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const url = z
  .url({ protocol: /^https?$/ })
  .transform((value) => value.replace(/\/+$/, ""));

/** Whether a Stripe key moves test money or real money. Null: not a secret key. */
function stripeMoney(key: string): "test" | "live" | null {
  // sk_ is a full key, rk_ a restricted one, rkcs_ belongs to a temporary account.
  const match = /^(?:sk|rk|rkcs)_(test|live)_/.exec(key);
  return match ? (match[1] as "test" | "live") : null;
}

const environment = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, "must start with postgresql://"),
    APP_SECRET: z.string().min(32, "must be at least 32 characters"),
    ADMIN_URL: url,
    USER_URL: url,
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
    SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    UPLOAD_DIR: z.string().trim().min(1),
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    MAIL_FROM: optional,
    TWILIO_ACCOUNT_SID: optional,
    TWILIO_AUTH_TOKEN: optional,
    TWILIO_FROM: optional,
    DEMO_PAYMENTS: z.enum(["on", "off", ""]).default("off"),
    STRIPE_SECRET_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
  })
  .superRefine((env, context) => {
    if (env.DEMO_PAYMENTS === "on" && env.NODE_ENV === "production") {
      context.addIssue({
        code: "custom",
        path: ["DEMO_PAYMENTS"],
        message: "must be off in production: it marks invoices paid for free",
      });
    }
    if (env.STRIPE_SECRET_KEY) {
      const money = stripeMoney(env.STRIPE_SECRET_KEY);
      if (!money) {
        context.addIssue({
          code: "custom",
          path: ["STRIPE_SECRET_KEY"],
          message:
            "must be a secret key from Stripe, like sk_test_..., not the publishable one (pk_)",
        });
      }
      if (money === "live" && env.NODE_ENV !== "production") {
        context.addIssue({
          code: "custom",
          path: ["STRIPE_SECRET_KEY"],
          message: "moves real money: use a test key outside production",
        });
      }
      if (env.NODE_ENV === "production" && !env.STRIPE_WEBHOOK_SECRET) {
        context.addIssue({
          code: "custom",
          path: ["STRIPE_WEBHOOK_SECRET"],
          message: "is needed when STRIPE_SECRET_KEY is set",
        });
      }
    }
    if (
      env.STRIPE_WEBHOOK_SECRET &&
      !env.STRIPE_WEBHOOK_SECRET.startsWith("whsec_")
    ) {
      context.addIssue({
        code: "custom",
        path: ["STRIPE_WEBHOOK_SECRET"],
        message: "must start with whsec_",
      });
    }
    if (env.SMTP_HOST && !env.MAIL_FROM) {
      context.addIssue({
        code: "custom",
        path: ["MAIL_FROM"],
        message: "is needed when SMTP_HOST is set",
      });
    }
    if (env.TWILIO_ACCOUNT_SID && !(env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM)) {
      context.addIssue({
        code: "custom",
        path: ["TWILIO_AUTH_TOKEN"],
        message: "and TWILIO_FROM are needed when TWILIO_ACCOUNT_SID is set",
      });
    }
  });

export type Config = {
  env: "development" | "test" | "production";
  port: number;
  logLevel: string;
  databaseUrl: string;
  appSecret: string;
  adminUrl: string;
  userUrl: string;
  trustProxy: number;
  sessionDays: number;
  uploadDir: string;
  /** Null when email is switched off. */
  smtp: {
    host: string;
    port: number;
    user?: string;
    password?: string;
    from: string;
  } | null;
  /** Null when text messages are switched off. */
  twilio: { accountSid: string; authToken: string; from: string } | null;
  /** "Pay" on the invoice link marks it paid. No card is charged. */
  demoPayments: boolean;
  /** Null when online payment is switched off. */
  stripe: {
    secretKey: string;
    /** Null on a computer Stripe cannot reach: payments are then looked up. */
    webhookSecret: string | null;
    /** True when the key moves real money. */
    live: boolean;
  } | null;
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = environment.safeParse(source);
  if (!parsed.success) {
    // Names and reasons only: the values can be secrets.
    const lines = parsed.error.issues.map(
      (issue) => `  ${issue.path.join(".")} ${issue.message}`,
    );
    throw new Error(`Settings are missing or wrong:\n${lines.join("\n")}`);
  }
  const env = parsed.data;
  return {
    env: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    appSecret: env.APP_SECRET,
    adminUrl: env.ADMIN_URL,
    userUrl: env.USER_URL,
    trustProxy: env.TRUST_PROXY,
    sessionDays: env.SESSION_DAYS,
    uploadDir: env.UPLOAD_DIR,
    smtp:
      env.SMTP_HOST && env.MAIL_FROM
        ? {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            user: env.SMTP_USER,
            password: env.SMTP_PASSWORD,
            from: env.MAIL_FROM,
          }
        : null,
    twilio:
      env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM
        ? {
            accountSid: env.TWILIO_ACCOUNT_SID,
            authToken: env.TWILIO_AUTH_TOKEN,
            from: env.TWILIO_FROM,
          }
        : null,
    // The real pay page takes the place of the demo form.
    demoPayments: env.DEMO_PAYMENTS === "on" && !env.STRIPE_SECRET_KEY,
    stripe: env.STRIPE_SECRET_KEY
      ? {
          secretKey: env.STRIPE_SECRET_KEY,
          webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? null,
          live: stripeMoney(env.STRIPE_SECRET_KEY) === "live",
        }
      : null,
  };
}
