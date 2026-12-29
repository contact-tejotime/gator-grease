import { defineConfig } from "vitest/config";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env on a build server: the settings come from its environment.
}

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("Set TEST_DATABASE_URL in .env.");
if (!new URL(databaseUrl).pathname.endsWith("_test")) {
  throw new Error(
    "TEST_DATABASE_URL must name a database that ends in _test: the tests empty it.",
  );
}

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: "test/global-setup.ts",
    // Keeps every server a test starts on 127.0.0.1, away from other files' stand-ins.
    setupFiles: ["test/loopback-servers.ts"],
    // Files run side by side: each one makes its own company.
    maxWorkers: 3,
    testTimeout: 20_000,
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: databaseUrl,
      APP_SECRET: "test-secret-test-secret-test-secret",
      ADMIN_URL: "http://admin.test",
      USER_URL: "http://users.test",
      UPLOAD_DIR: "./uploads/test",
      SMTP_HOST: "",
      TWILIO_ACCOUNT_SID: "",
      // Tests never pay with the key from .env: they have a stand-in.
      DEMO_PAYMENTS: "off",
      STRIPE_SECRET_KEY: "",
      STRIPE_WEBHOOK_SECRET: "",
      // Never a real mailbox or key from .env in a test.
      MAILCRM_COMPANY_ID: "",
      MAILCRM_MODE: "production",
      MAILCRM_TEST_TO: "",
      MAILCRM_MAILBOXES: "",
      MAILCRM_SMTP_HOST: "127.0.0.1",
      MAILCRM_IMAP_HOST: "",
      MAILCRM_PUBLIC_BASE_URL: "",
      MAILCRM_MAILTESTER_API_KEY: "",
      GROQ_API_KEY: "",
      GEMINI_API_KEY: "",
    },
  },
});
