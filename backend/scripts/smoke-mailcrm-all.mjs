/**
 * Runs MailCRM's smoke scripts side by side, each against its own API, its own throwaway database
 * and its own stand-in ports, so none can disturb another. Nothing leaves this computer.
 *
 *   npm run smoke:mailcrm                    every script (about 10 minutes: "send" waits on real minutes)
 *   npm run smoke:mailcrm -- quick           the ones that take seconds
 *   npm run smoke:mailcrm -- ops tracking    only these
 *
 * It uses the server and login of TEST_DATABASE_URL and makes databases named gg_smoke_*_test,
 * which it drops again. A script that fails leaves its log in uploads/smoke/.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const QUICK = ["mailboxes", "ops", "ai", "notifications", "needs-reply"];
const SCRIPTS = [...QUICK, "campaigns", "tracking", "batches", "send"];
const PASSWORD = "smoke sample password";
const asked = process.argv
  .slice(2)
  .flatMap((name) => (name === "quick" ? QUICK : [name]));
const chosen = asked.length
  ? SCRIPTS.filter((name) => asked.includes(name))
  : SCRIPTS;

const server = process.env.TEST_DATABASE_URL;
if (!server) throw new Error("Set TEST_DATABASE_URL in .env.");
const backend = path.resolve(import.meta.dirname, "..");
const logs = path.join(backend, "uploads", "smoke");
await mkdir(logs, { recursive: true });

async function sql(text) {
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  try {
    await client.query(text);
  } finally {
    await client.end();
  }
}

/** Runs a program with exactly these settings; resolves with its exit code. */
function run(args, env, log) {
  const child = spawn(process.execPath, args, {
    cwd: backend,
    env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, ...env },
  });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  return {
    child,
    done: new Promise((resolve) =>
      child.on("exit", (code) => resolve(code ?? 1)),
    ),
  };
}

async function smoke(name, index) {
  const logFile = path.join(logs, `${name}.log`);
  const log = createWriteStream(logFile);
  const database = `gg_smoke_${name.replace("-", "_")}_test`;
  const url = new URL(server);
  url.pathname = `/${database}`;
  const files = path.join(logs, `files-${name}`);
  const [api, smtp, hook, mailtester] = [8181, 2626, 9298, 9397].map((port) =>
    String(port + index),
  );
  const env = {
    NODE_ENV: "development",
    LOG_LEVEL: "info",
    DATABASE_URL: url.href,
    APP_SECRET: "smoke-secret-smoke-secret-smoke-secret",
    ADMIN_URL: "http://localhost:3000",
    USER_URL: "http://localhost:3001",
    UPLOAD_DIR: files,
    SEED_PASSWORD: PASSWORD,
    PORT: api,
    MAILCRM_MODE: "development",
    MAILCRM_PUBLIC_BASE_URL: `http://localhost:${api}`,
    MAILCRM_SMTP_HOST: "127.0.0.1",
    MAILCRM_SMTP_PORT: smtp,
    MAILCRM_SMTP_ALLOW_PLAIN: "true",
    MAILCRM_IMAP_HOST: "",
    MAILCRM_MAILTESTER_API_KEY:
      name === "campaigns" ? "smoke-mailtester-key" : "",
    MAILCRM_MAILTESTER_URL: `http://127.0.0.1:${mailtester}/ninja`,
    MAILCRM_MAILBOXES: JSON.stringify([
      { email: "smoke@fake.test", name: "Smoke Sender", password: "secret" },
      { email: "wrongpw@fake.test", password: "nope" },
    ]),
    SMOKE_BASE_URL: `http://localhost:${api}/api/v1`,
    SMOKE_DATABASE_URL: url.href,
    SMOKE_ADMIN_PASSWORD: PASSWORD,
    SMOKE_SMTP_PORT: smtp,
    SMOKE_HOOK_PORT: hook,
    SMOKE_MAILTESTER_PORT: mailtester,
    SMOKE_UPLOAD_DIR: files,
  };
  let apiProcess;
  let code = 1;
  try {
    await rm(files, { recursive: true, force: true });
    await sql(`drop database if exists ${database} with (force)`);
    await sql(`create database ${database}`);
    for (const step of ["src/db/migrate.ts", "src/db/seed.ts"]) {
      if (await run([step], env, log).done) throw new Error(`${step} failed`);
    }
    apiProcess = run(["src/server.ts"], env, log);
    for (let tries = 0; ; tries++) {
      const up = await fetch(`http://localhost:${api}/healthz`).then(
        (r) => r.ok,
        () => false,
      );
      if (up) break;
      if (tries > 60 || apiProcess.child.exitCode !== null)
        throw new Error("the API did not start");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const file =
      name === "mailboxes" ? "smoke-mailcrm.mjs" : `smoke-mailcrm-${name}.mjs`;
    code = await run([`scripts/${file}`], env, log).done;
  } catch (error) {
    log.write(`${error.message}\n`);
  } finally {
    apiProcess?.child.kill("SIGTERM");
    await apiProcess?.done;
    await sql(`drop database if exists ${database} with (force)`);
    await rm(files, { recursive: true, force: true });
    await new Promise((resolve) => log.end(resolve));
  }
  const text = await readFile(logFile, "utf8");
  const total =
    text.match(/^\d+ passed, \d+ failed$/m)?.[0] ?? "did not finish";
  console.log(`${code === 0 ? "ok  " : "FAIL"} ${name}: ${total}`);
  if (code === 0) await rm(logFile);
  else
    console.log(
      text
        .split("\n")
        .filter((line) => line.includes("FAIL"))
        .slice(0, 15)
        .join("\n"),
      `\n     ${logFile}`,
    );
  return code;
}

const codes = await Promise.all(chosen.map(smoke));
process.exit(codes.some(Boolean) ? 1 : 0);
