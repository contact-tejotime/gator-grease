import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import {
  isUniqueViolation,
  type Executor,
  type Transaction,
} from "../../db/client.ts";
import { authTokens, userRoles, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { conflict, notFound } from "../../lib/errors.ts";
import { sendInvite } from "../auth/password-links.ts";
import { endAllSessions } from "../auth/sessions.ts";
import { initialsOf } from "../staff/service.ts";
import { requireCustomer } from "./service.ts";

/* Logins of people at the customer. They see only their own records. */

const shown = {
  id: users.id,
  name: users.name,
  email: users.email,
  mobile: users.mobile,
  status: users.status,
  lastLoginAt: users.lastLoginAt,
};

export async function listPortalUsers(
  executor: Executor,
  companyId: string,
  customerId: string,
) {
  await requireCustomer(executor, companyId, customerId);
  return executor
    .select(shown)
    .from(users)
    .where(
      and(eq(users.companyId, companyId), eq(users.customerId, customerId)),
    )
    .orderBy(asc(users.createdAt));
}

async function requirePortalUser(
  tx: Transaction,
  companyId: string,
  customerId: string,
  id: string,
) {
  const [user] = await tx
    .select()
    .from(users)
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.customerId, customerId),
        eq(users.id, id),
      ),
    );
  if (!user) throw notFound("This login does not exist.");
  return user;
}

export async function invitePortalUser(
  context: AppContext,
  actor: CurrentUser,
  customerId: string,
  input: { name: string; email: string; mobile: string | null },
) {
  try {
    return await context.db.transaction(async (tx) => {
      await requireCustomer(tx, actor.companyId, customerId);
      const [user] = await tx
        .insert(users)
        .values({
          ...input,
          companyId: actor.companyId,
          customerId,
          initials: initialsOf(input.name),
          createdAt: context.now(),
        })
        .returning();
      if (!user) throw new Error("The login was not saved.");
      await tx.insert(userRoles).values({
        companyId: actor.companyId,
        userId: user.id,
        role: "customer",
      });
      const inviteUrl = await sendInvite(
        context,
        tx,
        user,
        ["customer"],
        actor.name,
      );
      return { user: { id: user.id, name: user.name }, inviteUrl };
    });
  } catch (error) {
    if (isUniqueViolation(error, "users_email_key")) {
      const message = "This email already has a login.";
      throw conflict(message, { email: message }, "email_taken");
    }
    throw error;
  }
}

/** Sends the invite again, or gives access back after it was revoked. */
export function restorePortalUser(
  context: AppContext,
  actor: CurrentUser,
  customerId: string,
  id: string,
): Promise<{ inviteUrl: string | null }> {
  return context.db.transaction(async (tx) => {
    const user = await requirePortalUser(tx, actor.companyId, customerId, id);
    if (user.status === "active") {
      throw conflict("This person already has access.");
    }
    if (user.passwordHash) {
      await tx.update(users).set({ status: "active" }).where(eq(users.id, id));
      return { inviteUrl: null };
    }
    await tx.update(users).set({ status: "invited" }).where(eq(users.id, id));
    return {
      inviteUrl: await sendInvite(context, tx, user, ["customer"], actor.name),
    };
  });
}

export function revokePortalUser(
  { db }: AppContext,
  actor: CurrentUser,
  customerId: string,
  id: string,
): Promise<void> {
  return db.transaction(async (tx) => {
    await requirePortalUser(tx, actor.companyId, customerId, id);
    await tx.update(users).set({ status: "revoked" }).where(eq(users.id, id));
    await endAllSessions(tx, id);
    await tx.delete(authTokens).where(eq(authTokens.userId, id));
  });
}
