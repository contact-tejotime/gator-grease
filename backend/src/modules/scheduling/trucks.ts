import { and, eq, inArray } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { isUniqueViolation, type Executor } from "../../db/client.ts";
import { bookings, trucks, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { conflict } from "../../lib/errors.ts";
import {
  capacityOf,
  gallonsOnBoard,
  LIVE_STATUSES,
  listTrucks,
  requireStaff,
  requireTruck,
  type Truck,
} from "./common.ts";

export type TruckInput = {
  name: string;
  tankGallons: number[];
  defaultDriverId: string | null;
};

export type TruckView = {
  id: string;
  name: string;
  tankGallons: number[];
  capacityGallons: number;
  onBoardGallons: number;
  defaultDriverId: string | null;
  defaultDriver: string | null;
};

async function describe(
  executor: Executor,
  companyId: string,
  rows: Truck[],
): Promise<TruckView[]> {
  const onBoard = await gallonsOnBoard(executor, companyId);
  const driverIds = rows.flatMap((truck) =>
    truck.defaultDriverId ? [truck.defaultDriverId] : [],
  );
  const drivers =
    driverIds.length > 0
      ? await executor
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, driverIds))
      : [];
  return rows.map((truck) => ({
    id: truck.id,
    name: truck.name,
    tankGallons: truck.tankGallons,
    capacityGallons: capacityOf(truck),
    onBoardGallons: onBoard.get(truck.id) ?? 0,
    defaultDriverId: truck.defaultDriverId,
    defaultDriver:
      drivers.find((person) => person.id === truck.defaultDriverId)?.name ??
      null,
  }));
}

export async function readTrucks(
  executor: Executor,
  companyId: string,
): Promise<TruckView[]> {
  return describe(executor, companyId, await listTrucks(executor, companyId));
}

async function checkDriver(
  executor: Executor,
  companyId: string,
  driverId: string | null,
): Promise<void> {
  if (driverId) await requireStaff(executor, companyId, driverId);
}

const sameName = (error: unknown) =>
  isUniqueViolation(error, "trucks_name_key")
    ? conflict("There is a truck with this name already.", {
        name: "There is a truck with this name already.",
      })
    : error;

export async function createTruck(
  context: AppContext,
  user: CurrentUser,
  input: TruckInput,
): Promise<TruckView> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    await checkDriver(tx, companyId, input.defaultDriverId);
    const [truck] = await tx
      .insert(trucks)
      .values({ ...input, companyId, createdAt: context.now() })
      .returning()
      .catch((error: unknown) => {
        throw sameName(error);
      });
    if (!truck) throw new Error("The truck was not saved.");
    const [view] = await describe(tx, companyId, [truck]);
    if (!view) throw new Error("The truck was not saved.");
    return view;
  });
}

export async function updateTruck(
  context: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<TruckInput> & { archived?: boolean },
): Promise<TruckView> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const truck = await requireTruck(tx, companyId, id);
    const { archived, ...details } = changes;
    if (details.defaultDriverId !== undefined) {
      await checkDriver(tx, companyId, details.defaultDriverId);
    }
    if (archived) {
      const [live] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.truckId, id),
            inArray(bookings.status, LIVE_STATUSES),
          ),
        )
        .limit(1);
      if (live) {
        throw conflict(
          "This truck still has bookings. Move them to another truck first.",
        );
      }
    }
    const [saved] = await tx
      .update(trucks)
      .set({
        ...details,
        ...(archived !== undefined && {
          archivedAt: archived ? context.now() : null,
        }),
      })
      .where(eq(trucks.id, truck.id))
      .returning()
      .catch((error: unknown) => {
        throw sameName(error);
      });
    if (!saved) throw new Error("The truck was not saved.");
    const [view] = await describe(tx, companyId, [saved]);
    if (!view) throw new Error("The truck was not saved.");
    return view;
  });
}
