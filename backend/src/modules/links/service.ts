import { and, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { linkTokens, type linkPurpose } from "../../db/schema/index.ts";
import { hashToken, newToken } from "../../lib/crypto.ts";
import { ApiError } from "../../lib/errors.ts";

export type LinkPurpose = (typeof linkPurpose.enumValues)[number];

const PATHS: Record<LinkPurpose, string> = {
  quote: "quote",
  invoice: "pay",
  visit: "track",
  times: "times",
};
const DAYS: Record<LinkPurpose, number> = {
  quote: 90,
  invoice: 400,
  visit: 3,
  times: 14,
};

/**
 * Makes a private link to one record. The database keeps only a hash of the
 * token, so a link cannot be shown again: make a new one, the old ones stay
 * valid.
 */
export async function createRecordLink(
  { config, now }: Pick<AppContext, "config" | "now">,
  executor: Executor,
  input: { companyId: string; purpose: LinkPurpose; recordId: string },
): Promise<string> {
  const token = newToken();
  await executor.insert(linkTokens).values({
    ...input,
    tokenHash: hashToken(token),
    createdAt: now(),
    expiresAt: new Date(
      now().getTime() + DAYS[input.purpose] * 24 * 60 * 60 * 1000,
    ),
  });
  return `${config.userUrl}/${PATHS[input.purpose]}/${token}`;
}

/** The record a link opens. Unknown and old links look the same. */
export async function openRecordLink(
  { db, now }: AppContext,
  purpose: LinkPurpose,
  token: string,
): Promise<{ companyId: string; recordId: string }> {
  const [link] = await db
    .select()
    .from(linkTokens)
    .where(
      and(
        eq(linkTokens.tokenHash, hashToken(token)),
        eq(linkTokens.purpose, purpose),
      ),
    );
  if (!link || link.expiresAt <= now()) {
    throw new ApiError(
      404,
      "link_expired",
      "This link does not work anymore. Ask us for a new one.",
    );
  }
  return { companyId: link.companyId, recordId: link.recordId };
}
