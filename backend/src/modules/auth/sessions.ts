import { and, eq, gt, lt, ne } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  authTokens,
  sessions,
  userRoles,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { hashToken, newToken } from "../../lib/crypto.ts";
import {
  rolesOnSite,
  sortRoles,
  type Role,
  type Site,
} from "../../lib/roles.ts";

const DAY = 24 * 60 * 60 * 1000;

export async function loadRoles(
  executor: Executor,
  userId: string,
): Promise<Role[]> {
  const rows = await executor
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  return sortRoles(rows.map((row) => row.role));
}

/** Starts a login and returns the token for the cookie. */
export async function createSession(
  { config, now }: AppContext,
  executor: Executor,
  user: { id: string; companyId: string },
  site: Site,
): Promise<string> {
  const token = newToken();
  await executor.insert(sessions).values({
    companyId: user.companyId,
    userId: user.id,
    site,
    tokenHash: hashToken(token),
    expiresAt: new Date(now().getTime() + config.sessionDays * DAY),
  });
  await executor
    .update(users)
    .set({ lastLoginAt: now() })
    .where(eq(users.id, user.id));
  return token;
}

/**
 * The person behind a cookie, or null. Status and roles are read every time,
 * so revoking access or changing a role works on the next click.
 */
export async function findSessionUser(
  { db, config, now }: AppContext,
  site: Site,
  token: string,
): Promise<CurrentUser | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      viewAsCustomerId: sessions.viewAsCustomerId,
      id: users.id,
      companyId: users.companyId,
      name: users.name,
      customerId: users.customerId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        eq(sessions.site, site),
        gt(sessions.expiresAt, now()),
        eq(users.status, "active"),
      ),
    );
  if (!row) return null;

  const allRoles = await loadRoles(db, row.id);
  // Viewing a customer's portal: only while they still work in the office.
  const viewing = row.viewAsCustomerId !== null;
  if (viewing && rolesOnSite(allRoles, "admin").length === 0) return null;
  const roles: Role[] = viewing ? ["customer"] : rolesOnSite(allRoles, site);
  if (roles.length === 0) return null;

  // Someone who uses the site keeps their login: renew it past the half.
  // Looking at a customer's portal stays short.
  const lifetime = config.sessionDays * DAY;
  if (!viewing && row.expiresAt.getTime() - now().getTime() < lifetime / 2) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(now().getTime() + lifetime) })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    id: row.id,
    companyId: row.companyId,
    name: row.name,
    roles,
    site,
    sessionId: row.sessionId,
    customerId: viewing ? row.viewAsCustomerId : row.customerId,
    readOnly: viewing,
  };
}

export async function endSession(
  { db }: AppContext,
  sessionId: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

/** Logs a person out everywhere, or everywhere but here. */
export async function endAllSessions(
  executor: Executor,
  userId: string,
  exceptSessionId?: string,
): Promise<void> {
  await executor
    .delete(sessions)
    .where(
      and(
        eq(sessions.userId, userId),
        exceptSessionId ? ne(sessions.id, exceptSessionId) : undefined,
      ),
    );
}

/** Daily: removes logins and links that ran out. */
export async function removeExpiredLogins({
  db,
  now,
}: AppContext): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, now()));
  await db
    .delete(authTokens)
    .where(lt(authTokens.expiresAt, new Date(now().getTime() - 30 * DAY)));
}
