import { and, eq, gt, isNull } from "drizzle-orm";
import type { Response } from "express";
import type { AppContext } from "../../context.ts";
import { authTokens, sessions, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { setSessionCookie } from "../../http/session-cookie.ts";
import { hashToken, newToken } from "../../lib/crypto.ts";
import { rolesOnSite } from "../../lib/roles.ts";
import { requireCustomer } from "../customers/service.ts";
import { loadRoles } from "../auth/sessions.ts";

/*
 * Office staff look at a customer's portal, read only. The office site makes
 * a link that works once and briefly; opening it on the user site starts a
 * login that reads that customer's records and changes nothing.
 */

const LINK_MINUTES = 10;
const SESSION_HOURS = 2;

export async function startViewAs(
  context: AppContext,
  user: CurrentUser,
  customerId: string,
): Promise<{ url: string }> {
  const { db, now, config } = context;
  const customer = await requireCustomer(db, user.companyId, customerId);
  const token = newToken();
  await db.insert(authTokens).values({
    companyId: user.companyId,
    userId: user.id,
    purpose: "view_as",
    customerId: customer.id,
    tokenHash: hashToken(token),
    createdAt: now(),
    expiresAt: new Date(now().getTime() + LINK_MINUTES * 60_000),
  });
  return { url: `${config.userUrl}/api/v1/auth/view-as/${token}` };
}

/**
 * Opens the link: a read-only login on the user site, then the portal. A used
 * or old link leads to a page that says so.
 */
export async function openViewAs(
  context: AppContext,
  token: string,
  response: Response,
): Promise<void> {
  const { db, now, config } = context;
  const link = await db.transaction(async (tx) => {
    const [found] = await tx
      .update(authTokens)
      .set({ usedAt: now() })
      .where(
        and(
          eq(authTokens.tokenHash, hashToken(token)),
          eq(authTokens.purpose, "view_as"),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, now()),
        ),
      )
      .returning();
    if (!found?.customerId) return null;
    // Only someone who still works in the office.
    const [person] = await tx
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, found.userId));
    const roles = await loadRoles(tx, found.userId);
    if (person?.status !== "active" || rolesOnSite(roles, "admin").length === 0)
      return null;
    const session = newToken();
    await tx.insert(sessions).values({
      companyId: found.companyId,
      userId: found.userId,
      site: "user",
      tokenHash: hashToken(session),
      viewAsCustomerId: found.customerId,
      createdAt: now(),
      expiresAt: new Date(now().getTime() + SESSION_HOURS * 3_600_000),
    });
    return session;
  });
  if (!link) {
    response.redirect(303, `${config.userUrl}/view-as/ended`);
    return;
  }
  setSessionCookie(response, config, "user", link);
  response.redirect(303, `${config.userUrl}/portal`);
}
