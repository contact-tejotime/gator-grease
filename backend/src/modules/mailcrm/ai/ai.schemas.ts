import { z } from "zod/v3";

/**
 * Request shapes for Settings → AI (docs/mailcrm.md §AI). The provider, model and key come from the
 * backend env (GROQ_API_KEY, GROQ_MODEL; owner, 2026-12-11), so the only thing to save is the
 * on switch. `.strict()` refuses a `provider`, `model`, `apiKey` or `endpoint` with a 400, rather than
 * accepting a key it would never use.
 */

export const featureParam = z.object({ featureId: z.string().min(1).max(64) });

export const saveAiBody = z.object({ enabled: z.boolean() }).strict();

/** The test always uses the env's settings: nothing to send. */
export const verifyAiBody = z.object({}).strict();
