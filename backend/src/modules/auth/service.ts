import { and, eq, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import {
  authTokens,
  companies,
  customers,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import {
  hashPassword,
  pretendToVerifyPassword,
  verifyPassword,
} from "../../lib/crypto.ts";
import { ApiError, badRequest, unauthorized } from "../../lib/errors.ts";
import { homeSite, rolesOnSite, type Site } from "../../lib/roles.ts";
import { createResetLink, RESET_HOURS, sendInvite } from "./password-links.ts";
import { createSession, endAllSessions, loadRoles } from "./sessions.ts";

const wrongLogin = () =>
  new ApiError(401, "wrong_login", "The email or the password is not right.");

export function siteUrl({ config }: AppContext, site: Site): string {
  return site === "admin" ? config.adminUrl : config.userUrl;
}

/** Checks a password and starts a session. Returns the cookie token. */
export async function logIn(
  context: AppContext,
  site: Site,
  input: { email: string; password: string },
): Promise<string> {
  const user = await context.db.query.users.findFirst({
    where: and(eq(users.email, input.email), isNull(users.deletedAt)),
  });
  if (!user?.passwordHash) {
    await pretendToVerifyPassword(input.password);
    throw wrongLogin();
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw wrongLogin();
  }

  // From here on the person knows the password, so the answer can be exact.
  if (user.status !== "active") {
    throw new ApiError(
      403,
      "access_revoked",
      "Your access was switched off. Ask the owner.",
    );
  }
  const roles = await loadRoles(context.db, user.id);
  if (rolesOnSite(roles, site).length === 0) {
    throw new ApiError(
      403,
      "wrong_site",
      site === "admin"
        ? "This login is for the technician and customer site."
        : "This login is for the office site.",
      { details: { url: `${siteUrl(context, homeSite(roles))}/login` } },
    );
  }
  return createSession(context, context.db, user, site);
}

/**
 * "Forgot password". Says nothing about whether the email is known. Someone
 * who never accepted the invite gets a new invite.
 */
export async function requestPasswordReset(
  context: AppContext,
  site: Site | null,
  email: string,
): Promise<void> {
  const user = await context.db.query.users.findFirst({
    where: and(eq(users.email, email), isNull(users.deletedAt)),
  });
  if (!user || user.status === "revoked") return;

  const roles = await loadRoles(context.db, user.id);
  await context.db.transaction(async (tx) => {
    if (user.status === "invited") {
      const [company] = await tx
        .select({ name: companies.name })
        .from(companies)
        .where(eq(companies.id, user.companyId));
      await sendInvite(context, tx, user, roles, company?.name ?? "The office");
    } else {
      await createResetLink(context, tx, user, roles, {
        site,
        hours: RESET_HOURS,
        send: true,
      });
    }
  });
}

export async function changePassword(
  context: AppContext,
  current: CurrentUser,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  const user = await context.db.query.users.findFirst({
    where: eq(users.id, current.id),
  });
  if (!user?.passwordHash) throw unauthorized();
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    const message = "This is not your current password.";
    throw badRequest(message, { currentPassword: message }, "wrong_password");
  }

  const passwordHash = await hashPassword(input.newPassword);
  await context.db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await tx.delete(authTokens).where(eq(authTokens.userId, user.id));
    await endAllSessions(tx, user.id, current.sessionId);
  });
}

/** Who is logged in, for the header of every page. */
export async function describeCurrentUser(
  { db }: AppContext,
  current: CurrentUser,
) {
  const [row] = await db
    .select({
      name: users.name,
      initials: users.initials,
      email: users.email,
      mobile: users.mobile,
      companyName: companies.name,
      companyPhone: companies.phone,
      timeZone: companies.timeZone,
    })
    .from(users)
    .innerJoin(companies, eq(companies.id, users.companyId))
    .where(eq(users.id, current.id));
  if (!row) throw unauthorized();

  const [customer] = current.customerId
    ? await db
        .select({ id: customers.id, name: customers.name })
        .from(customers)
        .where(eq(customers.id, current.customerId))
    : [];

  return {
    id: current.id,
    name: row.name,
    initials: row.initials,
    email: row.email,
    mobile: row.mobile,
    roles: current.roles,
    company: {
      name: row.companyName,
      phone: row.companyPhone,
      timeZone: row.timeZone,
    },
    /** The customer a portal login belongs to, or the one being looked at. */
    customer: customer ?? null,
    /** Office staff looking at a customer's portal. */
    readOnly: current.readOnly,
  };
}
