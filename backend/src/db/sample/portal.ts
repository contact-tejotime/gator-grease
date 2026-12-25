import { and, eq, isNotNull } from "drizzle-orm";
import type { Transaction } from "../client.ts";
import { locations, serviceRequests, users } from "../schema/index.ts";

const HOUR = 60 * 60 * 1000;

/**
 * Two requests from Maria Lopez's portal login at Coastal Kitchens: one waits
 * for the office, one the office closed after booking by phone.
 */
export async function addSampleRequests(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const [maria] = await tx
    .select({ id: users.id, customerId: users.customerId })
    .from(users)
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.name, "Maria Lopez"),
        isNotNull(users.customerId),
      ),
    );
  const [drashya] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, companyId), eq(users.name, "Drashya")));
  if (!maria?.customerId) return;
  const places = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.customerId, maria.customerId));
  const place = (name: string) => places.find((row) => row.name === name)?.id;
  const bayside = place("Bayside Grill");
  const harbor = place("Harbor Tacos");
  const now = Date.now();
  if (bayside) {
    await tx.insert(serviceRequests).values({
      companyId,
      customerId: maria.customerId,
      locationId: bayside,
      note: "There is a grease smell by the back door since Monday. Could someone check the trap before the weekend?",
      preferredTime: "mornings",
      requestedBy: maria.id,
      createdAt: new Date(now - 3 * HOUR),
    });
  }
  if (harbor) {
    await tx.insert(serviceRequests).values({
      companyId,
      customerId: maria.customerId,
      locationId: harbor,
      note: "Can you come before the county inspection on Friday?",
      preferredTime: "any",
      status: "closed",
      closedReason: "Booked by phone with Luz Vega.",
      requestedBy: maria.id,
      handledBy: drashya?.id ?? null,
      handledAt: new Date(now - 46 * HOUR),
      createdAt: new Date(now - 52 * HOUR),
    });
  }
}
