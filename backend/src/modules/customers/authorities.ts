import { and, asc, eq, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { isUniqueViolation } from "../../db/client.ts";
import { authorities } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { conflict, notFound } from "../../lib/errors.ts";

export type AuthorityInput = Pick<
  typeof authorities.$inferInsert,
  "kind" | "name" | "state" | "manifestEmail"
>;

/** Counties and cities, with the ones customers are in but nobody added yet. */
export async function listAuthorities({ db }: AppContext, companyId: string) {
  const saved = await db
    .select()
    .from(authorities)
    .where(eq(authorities.companyId, companyId))
    .orderBy(asc(authorities.kind), asc(authorities.name));
  const missing = await db.execute<{
    kind: "county" | "city";
    name: string;
    state: string;
  }>(sql`
    select distinct place.kind, place.name, place.state
    from (
      select 'county' as kind, county as name, state from locations
        where company_id = ${companyId} and archived_at is null
      union
      select 'city', city, state from locations
        where company_id = ${companyId} and archived_at is null
    ) place
    where not exists (
      select 1 from authorities a
      where a.company_id = ${companyId} and a.kind::text = place.kind
        and a.state = place.state and lower(a.name) = lower(place.name)
    )
    order by 1 desc, 2`);
  return { authorities: saved, missing: missing.rows };
}

const taken = (error: unknown) => {
  if (isUniqueViolation(error, "authorities_name_key")) {
    const message = "This one is already in the list.";
    throw conflict(message, { name: message });
  }
  throw error;
};

export async function createAuthority(
  { db }: AppContext,
  user: CurrentUser,
  input: AuthorityInput,
) {
  const [row] = await db
    .insert(authorities)
    .values({ ...input, companyId: user.companyId })
    .returning()
    .catch(taken);
  return row;
}

export async function updateAuthority(
  { db }: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<AuthorityInput>,
) {
  const [row] = await db
    .update(authorities)
    .set(changes)
    .where(
      and(eq(authorities.id, id), eq(authorities.companyId, user.companyId)),
    )
    .returning()
    .catch(taken);
  if (!row) throw notFound("This county or city does not exist.");
  return row;
}
