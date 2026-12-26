import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  notExists,
  sql,
} from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import {
  isForeignKeyViolation,
  isUniqueViolation,
  type Executor,
  type Transaction,
} from "../../db/client.ts";
import {
  authTokens,
  bookings,
  companies,
  contracts,
  jobs,
  messages,
  timeOffers,
  trucks,
  userRoles,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { conflict, notFound } from "../../lib/errors.ts";
import { sortRoles, STAFF_ROLES, type StaffRole } from "../../lib/roles.ts";
import {
  ADMIN_RESET_HOURS,
  createResetLink,
  sendInvite,
} from "../auth/password-links.ts";
import { endAllSessions } from "../auth/sessions.ts";
import { LIVE_STATUSES, OPEN_STATUSES } from "../scheduling/common.ts";

type User = typeof users.$inferSelect;

/**
 * Where an invite stands. "not_sent" means nobody was told: email and texts
 * are switched off, or every one of them failed.
 */
type InviteState = "sent" | "sending" | "not_sent";

export type StaffMember = {
  id: string;
  name: string;
  initials: string;
  email: string;
  mobile: string | null;
  roles: StaffRole[];
  status: User["status"];
  lastLoginAt: Date | null;
  /** Only while the person has not accepted yet. */
  invite: {
    state: InviteState;
    expiresAt: Date | null;
    expired: boolean;
  } | null;
};

export type StaffInput = {
  name: string;
  email: string;
  mobile: string | null;
  roles: StaffRole[];
};

/** "Luis Ramos" is LR, "Jay" is JA. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = [...(words[0] ?? "")];
  const last = [...(words.at(-1) ?? "")];
  const letters = words.length > 1 ? [first[0], last[0]] : [first[0], first[1]];
  return letters.join("").toUpperCase();
}

const isStaffRole = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

/**
 * Reads staff of one company. Customers with a login are never staff, and
 * deleted people are gone from the list.
 */
async function readStaff(
  context: AppContext,
  executor: Executor,
  companyId: string,
  id?: string,
): Promise<StaffMember[]> {
  const rows = await executor
    .select({
      user: users,
      roles: sql<string[]>`array_agg(${userRoles.role}::text)`,
    })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(users.companyId, companyId),
        inArray(userRoles.role, [...STAFF_ROLES]),
        isNull(users.deletedAt),
        id ? eq(users.id, id) : undefined,
      ),
    )
    .groupBy(users.id)
    .orderBy(asc(users.createdAt), asc(users.name));

  const invited = rows
    .filter((row) => row.user.status === "invited")
    .map((row) => row.user.id);
  const invites = await readInvites(context, executor, invited);

  return rows.map(({ user, roles }) => ({
    id: user.id,
    name: user.name,
    initials: user.initials,
    email: user.email,
    mobile: user.mobile,
    roles: sortRoles(roles.filter(isStaffRole)),
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    invite: invites.get(user.id) ?? null,
  }));
}

async function readInvites(
  { now }: AppContext,
  executor: Executor,
  userIds: string[],
): Promise<Map<string, NonNullable<StaffMember["invite"]>>> {
  const result = new Map<string, NonNullable<StaffMember["invite"]>>();
  if (userIds.length === 0) return result;

  const links = await executor
    .select({
      userId: authTokens.userId,
      createdAt: authTokens.createdAt,
      expiresAt: authTokens.expiresAt,
    })
    .from(authTokens)
    .where(
      and(
        inArray(authTokens.userId, userIds),
        eq(authTokens.purpose, "invite"),
      ),
    );
  // Newest email and newest text of each person.
  const sent = await executor
    .selectDistinctOn([messages.userId, messages.channel], {
      userId: messages.userId,
      status: messages.status,
    })
    .from(messages)
    .where(
      and(
        inArray(messages.userId, userIds),
        eq(messages.template, "staff_invite"),
      ),
    )
    .orderBy(messages.userId, messages.channel, desc(messages.createdAt));

  for (const userId of userIds) {
    const states = sent
      .filter((message) => message.userId === userId)
      .map((message) => message.status);
    const link = links.find((item) => item.userId === userId);
    result.set(userId, {
      state: states.includes("sent")
        ? "sent"
        : states.includes("queued")
          ? "sending"
          : "not_sent",
      expiresAt: link?.expiresAt ?? null,
      expired: !link || link.expiresAt <= now(),
    });
  }
  return result;
}

export function listStaff(context: AppContext, companyId: string) {
  return readStaff(context, context.db, companyId);
}

async function requireStaff(
  context: AppContext,
  executor: Executor,
  companyId: string,
  id: string,
): Promise<StaffMember> {
  const [member] = await readStaff(context, executor, companyId, id);
  if (!member) throw notFound("This staff member does not exist.");
  return member;
}

async function readUser(tx: Transaction, id: string): Promise<User> {
  const [user] = await tx.select().from(users).where(eq(users.id, id));
  if (!user) throw notFound("This staff member does not exist.");
  return user;
}

/** One change to staff at a time, so two admins cannot remove each other. */
async function lockStaff(tx: Transaction, companyId: string): Promise<void> {
  await tx
    .select({ id: companies.id })
    .from(companies)
    .where(eq(companies.id, companyId))
    .for("update");
}

async function requireAnAdmin(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const admins = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.status, "active"),
        eq(userRoles.role, "admin"),
      ),
    )
    .limit(1);
  if (admins.length === 0) {
    throw conflict("At least one admin must keep access.");
  }
}

async function saveRoles(
  tx: Transaction,
  user: Pick<User, "id" | "companyId">,
  roles: readonly StaffRole[],
): Promise<void> {
  await tx
    .delete(userRoles)
    .where(
      and(
        eq(userRoles.userId, user.id),
        inArray(userRoles.role, [...STAFF_ROLES]),
      ),
    );
  await tx.insert(userRoles).values(
    roles.map((role) => ({
      companyId: user.companyId,
      userId: user.id,
      role,
    })),
  );
}

const emailTaken = () => {
  const message = "This email already has a login.";
  return conflict(message, { email: message }, "email_taken");
};

async function catchTakenEmail<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isUniqueViolation(error, "users_email_key")) throw emailTaken();
    throw error;
  }
}

/** Adds a person and sends the invite. The link is also returned to copy. */
export function inviteStaff(
  context: AppContext,
  actor: CurrentUser,
  input: StaffInput,
): Promise<{ member: StaffMember; inviteUrl: string }> {
  return catchTakenEmail(
    context.db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          companyId: actor.companyId,
          name: input.name,
          initials: initialsOf(input.name),
          email: input.email,
          mobile: input.mobile,
        })
        .returning();
      if (!user) throw new Error("The staff member was not saved.");
      await saveRoles(tx, user, input.roles);
      const inviteUrl = await sendInvite(
        context,
        tx,
        user,
        input.roles,
        actor.name,
      );
      return {
        member: await requireStaff(context, tx, actor.companyId, user.id),
        inviteUrl,
      };
    }),
  );
}

/**
 * Changes a person. When someone who has not accepted yet gets another email
 * or role, the old invite is void and a new one goes out.
 */
export function updateStaff(
  context: AppContext,
  actor: CurrentUser,
  id: string,
  changes: Partial<StaffInput>,
): Promise<{ member: StaffMember; inviteUrl: string | null }> {
  return catchTakenEmail(
    context.db.transaction(async (tx) => {
      await lockStaff(tx, actor.companyId);
      const before = await requireStaff(context, tx, actor.companyId, id);

      if (
        changes.roles &&
        id === actor.id &&
        !changes.roles.includes("admin")
      ) {
        throw conflict("You cannot take away your own admin access.", {
          roles: "You cannot take away your own admin access.",
        });
      }

      const { roles, ...details } = changes;
      if (Object.keys(details).length > 0) {
        await tx
          .update(users)
          .set({
            ...details,
            ...(details.name ? { initials: initialsOf(details.name) } : {}),
          })
          .where(eq(users.id, id));
      }
      if (roles) {
        await saveRoles(tx, { id, companyId: actor.companyId }, roles);
        await requireAnAdmin(tx, actor.companyId);
      }

      const emailChanged =
        changes.email !== undefined && changes.email !== before.email;
      const rolesChanged =
        roles !== undefined && sortRoles(roles).join() !== before.roles.join();
      let inviteUrl: string | null = null;
      if (before.status === "invited" && (emailChanged || rolesChanged)) {
        inviteUrl = await sendInvite(
          context,
          tx,
          await readUser(tx, id),
          roles ?? before.roles,
          actor.name,
        );
      } else if (emailChanged) {
        // A reset link in the old mailbox must stop working.
        await tx.delete(authTokens).where(eq(authTokens.userId, id));
      }
      return {
        member: await requireStaff(context, tx, actor.companyId, id),
        inviteUrl,
      };
    }),
  );
}

export function resendInvite(
  context: AppContext,
  actor: CurrentUser,
  id: string,
): Promise<{ member: StaffMember; inviteUrl: string }> {
  return context.db.transaction(async (tx) => {
    const member = await requireStaff(context, tx, actor.companyId, id);
    if (member.status !== "invited") {
      throw conflict("This person is not waiting for an invite.");
    }
    const inviteUrl = await sendInvite(
      context,
      tx,
      await readUser(tx, id),
      member.roles,
      actor.name,
    );
    return {
      member: await requireStaff(context, tx, actor.companyId, id),
      inviteUrl,
    };
  });
}

/** For someone who forgot the password while email is switched off. */
export function createStaffResetLink(
  context: AppContext,
  actor: CurrentUser,
  id: string,
): Promise<{ resetUrl: string; hours: number }> {
  return context.db.transaction(async (tx) => {
    const member = await requireStaff(context, tx, actor.companyId, id);
    if (member.status !== "active") {
      throw conflict("Only an active login can get a password link.");
    }
    const resetUrl = await createResetLink(
      context,
      tx,
      await readUser(tx, id),
      member.roles,
      { site: null, hours: ADMIN_RESET_HOURS, send: false },
    );
    return { resetUrl, hours: ADMIN_RESET_HOURS };
  });
}

/** Switches access off at once: every login and every open link ends. */
export function revokeStaff(
  context: AppContext,
  actor: CurrentUser,
  id: string,
): Promise<StaffMember> {
  return context.db.transaction(async (tx) => {
    await lockStaff(tx, actor.companyId);
    await requireStaff(context, tx, actor.companyId, id);
    if (id === actor.id) throw conflict("You cannot revoke your own access.");
    await tx.update(users).set({ status: "revoked" }).where(eq(users.id, id));
    await endAllSessions(tx, id);
    await tx.delete(authTokens).where(eq(authTokens.userId, id));
    await requireAnAdmin(tx, actor.companyId);
    return requireStaff(context, tx, actor.companyId, id);
  });
}

/** Gives access back. Someone who never chose a password is invited again. */
export function restoreStaff(
  context: AppContext,
  actor: CurrentUser,
  id: string,
): Promise<{ member: StaffMember; inviteUrl: string | null }> {
  return context.db.transaction(async (tx) => {
    await lockStaff(tx, actor.companyId);
    const member = await requireStaff(context, tx, actor.companyId, id);
    if (member.status !== "revoked") {
      throw conflict("This person already has access.");
    }
    const user = await readUser(tx, id);
    const status = user.passwordHash ? "active" : "invited";
    await tx.update(users).set({ status }).where(eq(users.id, id));
    const inviteUrl =
      status === "invited"
        ? await sendInvite(context, tx, user, member.roles, actor.name)
        : null;
    return {
      member: await requireStaff(context, tx, actor.companyId, id),
      inviteUrl,
    };
  });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Nobody would turn up for work that is still in the person's name: visits to
 * go to, and offered times a customer can still pick. The office moves these
 * first. Offers that are past, or whose job is booked or closed, do not count.
 */
async function refuseWithOpenWork(
  { now }: AppContext,
  tx: Transaction,
  companyId: string,
  member: StaffMember,
): Promise<void> {
  const [booked] = await tx
    .select({ jobs: count() })
    .from(bookings)
    .where(
      and(
        eq(bookings.companyId, companyId),
        eq(bookings.technicianId, member.id),
        inArray(bookings.status, LIVE_STATUSES),
      ),
    );
  const [offered] = await tx
    .select({ jobs: countDistinct(timeOffers.jobId) })
    .from(timeOffers)
    .innerJoin(jobs, eq(jobs.id, timeOffers.jobId))
    .where(
      and(
        eq(timeOffers.companyId, companyId),
        eq(timeOffers.technicianId, member.id),
        eq(timeOffers.status, "offered"),
        gt(timeOffers.startsAt, now()),
        eq(jobs.status, "work_order"),
        notExists(
          tx
            .select({ id: bookings.id })
            .from(bookings)
            .where(
              and(
                eq(bookings.jobId, timeOffers.jobId),
                inArray(bookings.status, OPEN_STATUSES),
              ),
            ),
        ),
      ),
    );
  const onBoard = booked?.jobs ?? 0;
  const waiting = offered?.jobs ?? 0;
  if (onBoard + waiting === 0) return;

  const work = [
    onBoard > 0 && `${plural(onBoard, "open booking")} on the dispatch board`,
    waiting > 0 &&
      `${plural(waiting, "job")} with times offered to the customer`,
  ].filter(Boolean);
  throw conflict(
    `${member.name} still has ${work.join(" and ")}. Give ${onBoard + waiting === 1 ? "it" : "them"} to someone else first, then delete.`,
    undefined,
    "has_open_work",
  );
}

/**
 * Deletes a person. Someone named on past visits, reports or invoices keeps
 * that name there: they leave the staff list, can never log in again, and
 * their email is free for a new invite. Anyone else is removed completely.
 */
export function deleteStaff(
  context: AppContext,
  actor: CurrentUser,
  id: string,
): Promise<{ keptOnRecords: boolean }> {
  return context.db.transaction(async (tx) => {
    await lockStaff(tx, actor.companyId);
    const member = await requireStaff(context, tx, actor.companyId, id);
    if (id === actor.id) throw conflict("You cannot delete yourself.");
    await refuseWithOpenWork(context, tx, actor.companyId, member);

    // Plans for later, not records: they go with the person.
    await tx
      .update(contracts)
      .set({ technicianId: null })
      .where(
        and(
          eq(contracts.companyId, actor.companyId),
          eq(contracts.technicianId, id),
          isNull(contracts.endedAt),
        ),
      );
    await tx
      .update(trucks)
      .set({ defaultDriverId: null })
      .where(
        and(
          eq(trucks.companyId, actor.companyId),
          eq(trucks.defaultDriverId, id),
        ),
      );

    let keptOnRecords = false;
    try {
      // Logins, links, roles, messages and saved views go with the row.
      await tx.transaction((removal) =>
        removal.delete(users).where(eq(users.id, id)),
      );
    } catch (error) {
      if (!isForeignKeyViolation(error)) throw error;
      keptOnRecords = true;
      await tx
        .update(users)
        .set({ status: "revoked", deletedAt: context.now() })
        .where(eq(users.id, id));
      await endAllSessions(tx, id);
      await tx.delete(authTokens).where(eq(authTokens.userId, id));
    }
    await requireAnAdmin(tx, actor.companyId);
    return { keptOnRecords };
  });
}
