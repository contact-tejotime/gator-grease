import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { summarizeContracts } from "../contracts/summary.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import { customers, locations, traps } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { conflict, notFound } from "../../lib/errors.ts";
import { saveFile } from "../files/service.ts";
import { cardView, savedCardOf } from "../online/summary.ts";
import type { UploadedFile } from "../../http/upload.ts";

export type Customer = typeof customers.$inferSelect;
export type Location = typeof locations.$inferSelect;
export type Trap = typeof traps.$inferSelect;
type Saved = "id" | "createdAt" | "companyId" | "archivedAt";
export type CustomerInput = Omit<typeof customers.$inferInsert, Saved>;
export type LocationInput = Omit<
  typeof locations.$inferInsert,
  Saved | "customerId"
>;
export type TrapInput = Pick<
  typeof traps.$inferInsert,
  "kind" | "capacityGallons" | "capacityEstimated" | "position"
>;

export const MAX_TRAPS = 8;

/* ---------- Finding records of the own company ---------- */

export async function requireCustomer(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Customer> {
  const [customer] = await executor
    .select()
    .from(customers)
    .where(and(eq(customers.companyId, companyId), eq(customers.id, id)));
  if (!customer) throw notFound("This customer does not exist.");
  return customer;
}

export async function requireLocation(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Location> {
  const [location] = await executor
    .select()
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.id, id)));
  if (!location) throw notFound("This location does not exist.");
  return location;
}

export async function requireTrap(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Trap> {
  const [trap] = await executor
    .select()
    .from(traps)
    .where(
      and(
        eq(traps.companyId, companyId),
        eq(traps.id, id),
        isNull(traps.archivedAt),
      ),
    );
  if (!trap) throw notFound("This trap does not exist.");
  return trap;
}

export function trapsOf(
  executor: Executor,
  locationIds: string[],
): Promise<Trap[]> {
  if (locationIds.length === 0) return Promise.resolve([]);
  return executor
    .select()
    .from(traps)
    .where(
      and(inArray(traps.locationId, locationIds), isNull(traps.archivedAt)),
    )
    .orderBy(asc(traps.number));
}

/** All traps of a location together decide the price. */
export const totalCapacity = (list: Pick<Trap, "capacityGallons">[]) =>
  list.reduce((sum, trap) => sum + trap.capacityGallons, 0);

/* ---------- Customers ---------- */

export async function readCustomer(
  context: AppContext,
  companyId: string,
  id: string,
) {
  const { db } = context;
  const customer = await requireCustomer(db, companyId, id);
  const company = await loadCompany(db, companyId);
  const contracts = (
    await summarizeContracts(db, companyId, todayOf(context, company))
  ).filter((deal) => deal.customerId === id);
  const places = await db
    .select()
    .from(locations)
    .where(and(eq(locations.customerId, id), isNull(locations.archivedAt)))
    .orderBy(asc(locations.createdAt), asc(locations.name));
  const allTraps = await trapsOf(
    db,
    places.map((place) => place.id),
  );
  const card = context.stripe
    ? await savedCardOf(db, id, context.stripe.live)
    : null;
  return {
    customer,
    savedCard: card && cardView(card),
    locations: places.map((place) => ({
      ...place,
      traps: allTraps.filter((trap) => trap.locationId === place.id),
      contract:
        contracts.find(
          (deal) => deal.locationId === place.id && deal.status !== "ended",
        ) ?? null,
    })),
    contracts,
  };
}

/** Stops a second "Coastal Kitchens LLC" made by accident. */
async function refuseSameName(
  executor: Executor,
  companyId: string,
  name: string,
  exceptId?: string,
): Promise<void> {
  const rows = await executor
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.companyId, companyId),
        sql`lower(${customers.name}) = lower(${name})`,
        isNull(customers.archivedAt),
      ),
    );
  if (rows.some((row) => row.id !== exceptId)) {
    const message = "You already have a customer with this name.";
    throw conflict(message, { name: message }, "customer_exists");
  }
}

type NewLocation = LocationInput & { traps: TrapInput[] };

/** With a location both are saved, or neither: a retry starts clean. */
export async function createCustomer(
  context: AppContext,
  user: CurrentUser,
  { location, ...input }: CustomerInput & { location?: NewLocation },
): Promise<Customer & { locationId: string | null }> {
  return context.db.transaction(async (tx) => {
    const customer = await insertCustomer(context, tx, user.companyId, input);
    const saved =
      location &&
      (await insertLocationWithTraps(context, tx, customer, location));
    return { ...customer, locationId: saved?.id ?? null };
  });
}

async function insertLocationWithTraps(
  context: AppContext,
  tx: Transaction,
  customer: Customer,
  { traps: newTraps, ...input }: NewLocation,
): Promise<Location & { traps: Trap[] }> {
  const { companyId, id } = customer;
  const location = await insertLocation(context, tx, companyId, id, input);
  const saved: Trap[] = [];
  for (const trap of newTraps) {
    saved.push(await insertTrap(context, tx, location, trap));
  }
  return { ...location, traps: saved };
}

export async function insertCustomer(
  { now }: AppContext,
  tx: Transaction,
  companyId: string,
  input: CustomerInput,
): Promise<Customer> {
  await refuseSameName(tx, companyId, input.name);
  const [customer] = await tx
    .insert(customers)
    .values({ ...input, companyId, createdAt: now() })
    .returning();
  if (!customer) throw new Error("The customer was not saved.");
  return customer;
}

export async function updateCustomer(
  { db, now }: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<CustomerInput> & { archived?: boolean },
): Promise<Customer> {
  return db.transaction(async (tx) => {
    const before = await requireCustomer(tx, user.companyId, id);
    const { archived, ...details } = changes;
    const comesBack = archived === false && before.archivedAt !== null;
    if (details.name !== undefined || comesBack) {
      await refuseSameName(tx, user.companyId, details.name ?? before.name, id);
    }
    const [customer] = await tx
      .update(customers)
      .set({
        ...details,
        ...(archived === undefined
          ? {}
          : { archivedAt: archived ? (before.archivedAt ?? now()) : null }),
        // A request without values would be a broken query.
        name: details.name ?? before.name,
      })
      .where(eq(customers.id, id))
      .returning();
    if (!customer) throw notFound("This customer does not exist.");
    return customer;
  });
}

/* ---------- Locations ---------- */

export async function insertLocation(
  { now }: AppContext,
  tx: Transaction,
  companyId: string,
  customerId: string,
  input: LocationInput,
): Promise<Location> {
  const [location] = await tx
    .insert(locations)
    .values({ ...input, companyId, customerId, createdAt: now() })
    .returning();
  if (!location) throw new Error("The location was not saved.");
  return location;
}

export function createLocation(
  context: AppContext,
  user: CurrentUser,
  customerId: string,
  input: NewLocation,
): Promise<Location & { traps: Trap[] }> {
  return context.db.transaction(async (tx) => {
    const customer = await requireCustomer(tx, user.companyId, customerId);
    if (customer.archivedAt) {
      throw conflict("This customer is archived. Restore them first.");
    }
    return insertLocationWithTraps(context, tx, customer, input);
  });
}

export async function readLocation(
  { db }: AppContext,
  companyId: string,
  id: string,
) {
  const location = await requireLocation(db, companyId, id);
  return {
    ...location,
    customer: await requireCustomer(db, companyId, location.customerId),
    traps: await trapsOf(db, [id]),
  };
}

export async function updateLocation(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<LocationInput> & { archived?: boolean },
) {
  const { db, now } = context;
  const before = await requireLocation(db, user.companyId, id);
  const { archived, ...details } = changes;
  // Another address: the old map position is wrong now.
  const moved =
    (["address", "city", "state", "zip"] as const).some(
      (field) =>
        details[field] !== undefined && details[field] !== before[field],
    ) && details.latitude === undefined;
  await db
    .update(locations)
    .set({
      ...details,
      ...(moved ? { latitude: null, longitude: null } : {}),
      ...(archived === undefined
        ? {}
        : { archivedAt: archived ? (before.archivedAt ?? now()) : null }),
      name: details.name ?? before.name,
    })
    .where(eq(locations.id, id));
  return readLocation(context, user.companyId, id);
}

/* ---------- Traps ---------- */

export async function insertTrap(
  { now }: Pick<AppContext, "now">,
  tx: Transaction,
  location: Pick<Location, "id" | "companyId">,
  input: TrapInput,
): Promise<Trap> {
  // Locks the location, so two people never take the same number.
  await tx
    .select({ id: locations.id })
    .from(locations)
    .where(eq(locations.id, location.id))
    .for("update");
  const used = (await trapsOf(tx, [location.id])).map((trap) => trap.number);
  let number = 1;
  while (used.includes(number)) number++;
  if (number > MAX_TRAPS) {
    throw conflict(
      `A location has at most ${MAX_TRAPS} traps, as on the state manifest.`,
    );
  }
  const [trap] = await tx
    .insert(traps)
    .values({
      ...input,
      companyId: location.companyId,
      locationId: location.id,
      number,
      createdAt: now(),
    })
    .returning();
  if (!trap) throw new Error("The trap was not saved.");
  return trap;
}

export function createTrap(
  context: AppContext,
  user: CurrentUser,
  locationId: string,
  input: TrapInput,
): Promise<Trap> {
  return context.db.transaction(async (tx) =>
    insertTrap(
      context,
      tx,
      await requireLocation(tx, user.companyId, locationId),
      input,
    ),
  );
}

export async function updateTrap(
  { db }: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<TrapInput>,
): Promise<Trap> {
  await requireTrap(db, user.companyId, id);
  const [trap] = await db
    .update(traps)
    .set(changes)
    .where(eq(traps.id, id))
    .returning();
  if (!trap) throw notFound("This trap does not exist.");
  return trap;
}

/** Keeps the row: old reports and manifests still point at it. */
export async function removeTrap(
  { db, now }: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  await requireTrap(db, user.companyId, id);
  await db.update(traps).set({ archivedAt: now() }).where(eq(traps.id, id));
}

export async function saveTrapPhoto(
  context: AppContext,
  user: CurrentUser,
  id: string,
  file: UploadedFile,
): Promise<Trap> {
  const trap = await requireTrap(context.db, user.companyId, id);
  const saved = await saveFile(context, context.db, {
    companyId: user.companyId,
    uploadedBy: user.id,
    ...file,
  });
  const [updated] = await context.db
    .update(traps)
    .set({ photoFileId: saved.id })
    .where(eq(traps.id, trap.id))
    .returning();
  return updated ?? trap;
}

/** How many live locations each customer has. */
export async function countLocations(
  executor: Executor,
  companyId: string,
): Promise<Map<string, number>> {
  const rows = await executor
    .select({ customerId: locations.customerId, places: count() })
    .from(locations)
    .where(
      and(eq(locations.companyId, companyId), isNull(locations.archivedAt)),
    )
    .groupBy(locations.customerId);
  return new Map(rows.map((row) => [row.customerId, row.places]));
}
