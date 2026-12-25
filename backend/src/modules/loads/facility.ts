import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { disposalFacilities, manifestRules } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { notFound } from "../../lib/errors.ts";
import { FLORIDA_RULE, type ManifestRule } from "./rules.ts";

/* The disposal facility and the manifest rules, both saved in Settings. */

export type Facility = typeof disposalFacilities.$inferSelect;
export type FacilityInput = Omit<
  typeof disposalFacilities.$inferInsert,
  "id" | "companyId" | "createdAt"
>;

export async function readFacility(
  executor: Executor,
  companyId: string,
): Promise<Facility | null> {
  const [facility] = await executor
    .select()
    .from(disposalFacilities)
    .where(eq(disposalFacilities.companyId, companyId));
  return facility ?? null;
}

/** There is one facility: the first save adds it, later saves change it. */
export async function saveFacility(
  { db }: AppContext,
  user: CurrentUser,
  changes: Partial<FacilityInput>,
): Promise<{ facility: Facility }> {
  return db.transaction(async (tx) => {
    const before = await readFacility(tx, user.companyId);
    if (before) {
      const [facility] = await tx
        .update(disposalFacilities)
        .set(changes)
        .where(eq(disposalFacilities.id, before.id))
        .returning();
      return { facility: facility ?? before };
    }
    const [facility] = await tx
      .insert(disposalFacilities)
      .values({ name: "", ...changes, companyId: user.companyId })
      .returning();
    if (!facility) throw new Error("The facility was not saved.");
    return { facility };
  });
}

export function listRules(executor: Executor, companyId: string) {
  return executor
    .select()
    .from(manifestRules)
    .where(eq(manifestRules.companyId, companyId))
    .orderBy(asc(manifestRules.state));
}

/** The rule of a state. Florida's applies until the owner saves another. */
export async function ruleFor(
  executor: Executor,
  companyId: string,
  state: string,
): Promise<ManifestRule> {
  const [rule] = await executor
    .select()
    .from(manifestRules)
    .where(
      and(
        eq(manifestRules.companyId, companyId),
        eq(manifestRules.state, state.toUpperCase()),
      ),
    );
  return rule ?? { ...FLORIDA_RULE, state: state.toUpperCase() };
}

export async function updateRule(
  { db }: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<Omit<ManifestRule, "state">>,
) {
  const [rule] = await db
    .update(manifestRules)
    .set(changes)
    .where(
      and(
        eq(manifestRules.id, id),
        eq(manifestRules.companyId, user.companyId),
      ),
    )
    .returning();
  if (!rule) throw notFound("This rule does not exist.");
  return { rule };
}

/** Every company starts with Florida's rule. */
export async function ensureFloridaRule(executor: Executor, companyId: string) {
  await executor
    .insert(manifestRules)
    .values({ ...FLORIDA_RULE, companyId })
    .onConflictDoNothing();
}
