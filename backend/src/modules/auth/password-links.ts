import { and, eq, gt, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { authTokens, companies, users } from "../../db/schema/index.ts";
import { hashPassword, hashToken, newToken } from "../../lib/crypto.ts";
import { ApiError } from "../../lib/errors.ts";
import {
  homeSite,
  rolesOnSite,
  type Role,
  type Site,
} from "../../lib/roles.ts";
import { passwordReset, staffInvite } from "../../messages/templates.ts";
import { endAllSessions, loadRoles } from "./sessions.ts";

/*
 * Links that let a person choose a password: the invite, and "forgot
 * password". A link works once. A new one replaces the old one.
 */

const HOUR = 60 * 60 * 1000;
export const INVITE_DAYS = 7;
export const RESET_HOURS = 2;
/** The owner may hand over a reset link in person, so it lasts longer. */
export const OWNER_RESET_HOURS = 24;

export type Purpose = "invite" | "reset";
type LinkUser = typeof users.$inferSelect;

const PATHS: Record<Purpose, string> = {
  invite: "invite",
  reset: "reset-password",
};

export async function createLink(
  { config, now }: Pick<AppContext, "config" | "now">,
  executor: Executor,
  user: Pick<LinkUser, "id" | "companyId">,
  purpose: Purpose,
  site: Site,
  hours: number,
): Promise<string> {
  await executor.delete(authTokens).where(eq(authTokens.userId, user.id));
  const token = newToken();
  await executor.insert(authTokens).values({
    companyId: user.companyId,
    userId: user.id,
    purpose,
    tokenHash: hashToken(token),
    expiresAt: new Date(now().getTime() + hours * HOUR),
  });
  const base = site === "admin" ? config.adminUrl : config.usersideUrl;
  return `${base}/${PATHS[purpose]}/${token}`;
}

async function companyName(
  executor: Executor,
  companyId: string,
): Promise<string> {
  const [company] = await executor
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, companyId));
  return company?.name ?? "";
}

/** Makes an invite link and sends it by email, and by text if there is a mobile. */
export async function sendInvite(
  context: AppContext,
  executor: Executor,
  user: LinkUser,
  roles: readonly Role[],
  invitedBy: string,
): Promise<string> {
  const url = await createLink(
    context,
    executor,
    user,
    "invite",
    homeSite(roles),
    INVITE_DAYS * 24,
  );
  const company = await companyName(executor, user.companyId);
  const content = staffInvite({
    company,
    name: user.name,
    invitedBy,
    roles,
    url,
    days: INVITE_DAYS,
  });
  const common = {
    companyId: user.companyId,
    userId: user.id,
    company,
    content,
  };
  await context.messenger.send(executor, {
    ...common,
    channel: "email",
    to: user.email,
  });
  if (user.mobile) {
    await context.messenger.send(executor, {
      ...common,
      channel: "text",
      to: user.mobile,
    });
  }
  return url;
}

/** Makes a reset link. Sends it by email when the person asked for it. */
export async function createResetLink(
  context: AppContext,
  executor: Executor,
  user: LinkUser,
  roles: readonly Role[],
  options: { site: Site | null; hours: number; send: boolean },
): Promise<string> {
  const site =
    options.site && rolesOnSite(roles, options.site).length > 0
      ? options.site
      : homeSite(roles);
  const url = await createLink(
    context,
    executor,
    user,
    "reset",
    site,
    options.hours,
  );
  if (options.send) {
    const company = await companyName(executor, user.companyId);
    await context.messenger.send(executor, {
      companyId: user.companyId,
      userId: user.id,
      company,
      channel: "email",
      to: user.email,
      content: passwordReset({
        company,
        name: user.name,
        url,
        hours: options.hours,
      }),
    });
  }
  return url;
}

const expiredLink = () =>
  new ApiError(
    410,
    "link_expired",
    "This link was used or has run out. Ask for a new one.",
  );

/** An invite is for someone without a password, a reset for someone with one. */
const STATUS_FOR = { invite: "invited", reset: "active" } as const;

/** Who a link belongs to, so the page can greet them. Does not use it up. */
export async function findLink(
  { db, now }: AppContext,
  token: string,
  purpose: Purpose,
): Promise<{ name: string; email: string }> {
  const [row] = await db
    .select({ name: users.name, email: users.email })
    .from(authTokens)
    .innerJoin(users, eq(users.id, authTokens.userId))
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(token)),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, now()),
        eq(users.status, STATUS_FOR[purpose]),
      ),
    );
  if (!row) throw expiredLink();
  return row;
}

/** Uses up a link and saves the new password. Logs out every other device. */
export async function usePasswordLink(
  context: AppContext,
  input: { token: string; purpose: Purpose; password: string },
): Promise<{ user: LinkUser; roles: Role[] }> {
  // Fail before the slow hash when the link is no good.
  await findLink(context, input.token, input.purpose);
  const passwordHash = await hashPassword(input.password);

  return context.db.transaction(async (tx) => {
    const [link] = await tx
      .update(authTokens)
      .set({ usedAt: context.now() })
      .where(
        and(
          eq(authTokens.tokenHash, hashToken(input.token)),
          eq(authTokens.purpose, input.purpose),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, context.now()),
        ),
      )
      .returning({ userId: authTokens.userId });
    if (!link) throw expiredLink();

    const [user] = await tx
      .update(users)
      .set({ passwordHash, status: "active" })
      .where(
        and(
          eq(users.id, link.userId),
          eq(users.status, STATUS_FOR[input.purpose]),
        ),
      )
      .returning();
    if (!user) throw expiredLink();

    await endAllSessions(tx, user.id);
    return { user, roles: await loadRoles(tx, user.id) };
  });
}
