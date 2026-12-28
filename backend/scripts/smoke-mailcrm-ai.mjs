// Smoke test for MailCRM's AI settings coming from env (docs/mailcrm.md §5D.1, owner 2026-12-11): the
// provider, model and key are the backend's GROQ_API_KEY / GROQ_MODEL (Groq), Settings keeps
// only the on switch, and Quickly's provider and model lists are gone. Real HTTP against a running
// API and SQL against its migrated throwaway database.
//
// Nothing leaves the machine: the API under test runs with GROQ_API_KEY blank, so every answer
// here comes before any call to Groq. Switching on with a real key, the test call and classifying
// with the env settings are proved by the unit tests (test/mailcrm/mailcrm-extras.test.ts), against a
// stubbed provider.
//
// RUNNING IT: `npm run smoke:mailcrm -- ai` in backend/. smoke-mailcrm-all.mjs makes a throwaway
// database, starts its own API with the settings this needs, runs this and drops the database.
//
// The script refuses to run when the API reports a key, so it can never call a real provider. About 15
// seconds (it waits out the API's 5-second settings cache once). The feature is left
// switched off, its stored row trimmed to the four fields this version keeps.
import {
  checks,
  mc,
  openSmokeDb,
  ownerLogin,
  sleep,
} from "./smoke-mailcrm-lib.mjs";

const { db, q } = openSmokeDb();
const t = checks();
const { ok } = t;
const FEATURE = "reply_classifier";
const ROW = `ai:${FEATURE}`;

async function main() {
  console.log("\n— Owner-only");
  ok((await mc("GET", "/settings/ai")).status === 401, "no token → 401");
  const login = await ownerLogin();
  if (login.status !== 200)
    throw new Error(`owner login failed: ${login.status}`);
  const token = login.token;
  const as = (method, path, body) => mc(method, path, { token, body });

  console.log("\n— The provider, model and key come from env");
  const list = await as("GET", "/settings/ai");
  ok(
    list.status === 200 && Array.isArray(list.json.features),
    "GET /settings/ai → 200 with the features",
  );
  const f = list.json.features?.find((x) => x.id === FEATURE);
  if (f?.apiKeySet) {
    console.error(
      "\nThe API under test has GROQ_API_KEY set. Restart it with GROQ_API_KEY= (see the header), so nothing reaches Groq.",
    );
    process.exit(1);
  }
  ok(
    f?.provider === "groq" && f?.providerLabel === "Groq",
    "the provider is Groq",
  );
  ok(
    typeof f?.model === "string" && f.model.length > 0,
    `the model is GROQ_MODEL's value (${f?.model})`,
  );
  ok(
    f?.keyVar === "GROQ_API_KEY" && f?.modelVar === "GROQ_MODEL",
    "the view names the two env variables",
  );
  ok(
    f?.apiKeySet === false && f?.connectionTested === false,
    "no key in env: apiKeySet false, not tested",
  );
  ok(
    !("apiKeyMasked" in (f ?? {})) && !("endpoint" in (f ?? {})),
    "no masked key or endpoint any more",
  );

  console.log("\n— Nothing to type in: the old inputs are refused");
  for (const extra of [
    { provider: "openai" },
    { model: "gpt-4o" },
    { apiKey: "sk-typed-key" },
    { endpoint: "https://x.openai.azure.com" },
  ]) {
    const r = await as("POST", `/settings/ai/${FEATURE}`, {
      enabled: false,
      ...extra,
    });
    ok(r.status === 400, `save with ${Object.keys(extra)[0]} → 400`);
  }
  ok(
    (
      await as("POST", `/settings/ai/${FEATURE}/verify`, {
        apiKey: "sk-typed-key",
      })
    ).status === 400,
    "test with a typed key → 400",
  );
  ok(
    (await as("GET", "/settings/ai/providers")).status === 404,
    "GET /settings/ai/providers → 404 (the provider list is gone)",
  );
  ok(
    (await as("POST", "/settings/ai/providers/groq/models", {})).status === 404,
    "POST …/providers/groq/models → 404 (the model list is gone)",
  );

  console.log("\n— Without GROQ_API_KEY the feature cannot be switched on");
  const on = await as("POST", `/settings/ai/${FEATURE}`, { enabled: true });
  ok(
    on.status === 400 && /GROQ_API_KEY/.test(on.json?.error?.message ?? ""),
    `switch on → 400 naming GROQ_API_KEY (${on.json?.error?.message ?? on.status})`,
  );
  ok(
    (await as("GET", `/settings/ai/${FEATURE}`)).json?.enabled === false,
    "still off",
  );
  const test = await as("POST", `/settings/ai/${FEATURE}/verify`, {});
  ok(
    test.status === 200 &&
      test.json.ok === false &&
      /GROQ_API_KEY/.test(test.json.error ?? ""),
    "Test connection → not ok, naming GROQ_API_KEY",
  );
  const health = await as("GET", "/health");
  const hf = health.json?.aiFeatures?.find((x) => x.id === FEATURE);
  ok(
    health.status === 200 && hf?.apiKeySet === false && hf?.enabled === false,
    "Health reads the env: no key, off",
  );

  console.log(
    "\n— A provider and key saved before the change are ignored, then dropped",
  );
  await q(
    `insert into mailcrm_setting (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = excluded.value`,
    [
      ROW,
      JSON.stringify({
        enabled: false,
        provider: "openai",
        model: "gpt-4o",
        apiKey: "enc1:legacy-sealed-key",
        endpoint: "",
        tested: true,
      }),
    ],
  );
  await sleep(5_500); // the API's settings cache
  const legacy = (await as("GET", `/settings/ai/${FEATURE}`)).json;
  ok(
    legacy?.provider === "groq" && legacy?.connectionTested === false,
    "the old provider and its test are not read",
  );
  ok(
    (await as("POST", `/settings/ai/${FEATURE}`, { enabled: false })).status ===
      200,
    "switch off → 200",
  );
  const row = (
    await q("select value from mailcrm_setting where key = $1", [ROW])
  )[0]?.value;
  ok(
    row &&
      Object.keys(row).sort().join(",") ===
        "enabled,lastError,lastErrorAt,testedFp" &&
      row.enabled === false,
    `the saved row keeps only enabled, testedFp, lastError, lastErrorAt (${JSON.stringify(row)})`,
  );
}

try {
  await main();
} catch (err) {
  t.fail++;
  console.log("  ✗ FAIL: the script stopped:", err?.message ?? err);
} finally {
  await db.end();
}
console.log(`\n${t.pass} passed, ${t.fail} failed`);
process.exit(t.fail ? 1 : 0);
