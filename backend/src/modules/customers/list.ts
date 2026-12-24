import { and, asc, eq, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { customers, locations } from "../../db/schema/index.ts";

export const CUSTOMER_VIEWS = ["all", "archived"] as const;
export type CustomerView = (typeof CUSTOMER_VIEWS)[number];
export const CUSTOMER_SORTS = ["name", "newest"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];
const PAGE_SIZE = 25;

/**
 * The customers list with its tab counts. A company has hundreds of
 * customers, not millions, so the rows are read once and worked out here.
 */
export async function listCustomers(
  { db }: AppContext,
  companyId: string,
  filter: {
    view: CustomerView;
    county: string | null;
    q: string | null;
    sort: CustomerSort;
    page: number;
  },
) {
  const [people, places] = await Promise.all([
    db
      .select()
      .from(customers)
      .where(eq(customers.companyId, companyId))
      .orderBy(asc(customers.name)),
    db
      .select({
        customerId: locations.customerId,
        name: locations.name,
        address: locations.address,
        city: locations.city,
        county: locations.county,
      })
      .from(locations)
      .where(
        and(eq(locations.companyId, companyId), isNull(locations.archivedAt)),
      ),
  ]);

  const search = filter.q?.toLowerCase();
  const rows = people.map((customer) => {
    const own = places.filter((place) => place.customerId === customer.id);
    return { customer, own };
  });
  const matches = rows.filter(
    ({ customer, own }) =>
      (!filter.county || own.some((place) => place.county === filter.county)) &&
      (!search ||
        [
          customer.name,
          customer.billingName,
          customer.documentsEmail,
          customer.billingPhone,
          ...own.flatMap((place) => [place.name, place.address, place.city]),
        ].some((text) => text?.toLowerCase().includes(search))),
  );
  const inView: Record<CustomerView, typeof rows> = {
    all: matches.filter(({ customer }) => !customer.archivedAt),
    archived: matches.filter(({ customer }) => customer.archivedAt),
  };
  const chosen = inView[filter.view];
  if (filter.sort === "newest") {
    chosen.sort(
      (a, b) => b.customer.createdAt.getTime() - a.customer.createdAt.getTime(),
    );
  }

  const start = (filter.page - 1) * PAGE_SIZE;
  return {
    customers: chosen.slice(start, start + PAGE_SIZE).map((row) => ({
      id: row.customer.id,
      name: row.customer.name,
      billingName: row.customer.billingName,
      billingPhone: row.customer.billingPhone,
      locationCount: row.own.length,
      archived: row.customer.archivedAt !== null,
    })),
    counts: Object.fromEntries(
      CUSTOMER_VIEWS.map((view) => [view, inView[view].length]),
    ) as Record<CustomerView, number>,
    totals: {
      customers: people.filter((customer) => !customer.archivedAt).length,
      locations: places.length,
    },
    counties: [...new Set(places.map((place) => place.county))].sort(),
    page: filter.page,
    pageSize: PAGE_SIZE,
    total: chosen.length,
  };
}
