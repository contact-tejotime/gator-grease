import { and, asc, eq, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { customers, locations } from "../../db/schema/index.ts";
import type { DateString } from "../../lib/dates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { summarizeContracts } from "../contracts/summary.ts";
import type { Frequency } from "../jobs/words.ts";

export const CUSTOMER_VIEWS = [
  "all",
  "on_contract",
  "overdue",
  "no_contract",
  "archived",
] as const;
export type CustomerView = (typeof CUSTOMER_VIEWS)[number];
export const CUSTOMER_SORTS = ["name", "newest", "next_service"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];
const PAGE_SIZE = 25;

/** Every open customer with its open locations, to choose from for a job. */
export async function listCustomerChoices(
  { db }: AppContext,
  companyId: string,
) {
  const [people, places] = await Promise.all([
    db
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .where(
        and(eq(customers.companyId, companyId), isNull(customers.archivedAt)),
      )
      .orderBy(asc(customers.name)),
    db
      .select({
        id: locations.id,
        customerId: locations.customerId,
        name: locations.name,
        address: locations.address,
        city: locations.city,
        state: locations.state,
        zip: locations.zip,
        county: locations.county,
        contactName: locations.contactName,
        contactPhone: locations.contactPhone,
      })
      .from(locations)
      .where(
        and(eq(locations.companyId, companyId), isNull(locations.archivedAt)),
      )
      .orderBy(asc(locations.name)),
  ]);
  return {
    customers: people.map((customer) => ({
      ...customer,
      locations: places.filter((place) => place.customerId === customer.id),
    })),
  };
}

/**
 * The customers list with its tab counts. A company has hundreds of
 * customers, not millions, so the rows are read once and worked out here.
 */
export async function listCustomers(
  context: AppContext,
  companyId: string,
  filter: {
    view: CustomerView;
    county: string | null;
    frequency: Frequency | null;
    q: string | null;
    sort: CustomerSort;
    page: number;
  },
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const [people, places, deals] = await Promise.all([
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
    summarizeContracts(db, companyId, today),
  ]);

  const search = filter.q?.toLowerCase();
  const rows = people.map((customer) => {
    const own = places.filter((place) => place.customerId === customer.id);
    const contracts = deals.filter(
      (deal) => deal.customerId === customer.id && deal.status !== "ended",
    );
    const nextServiceOn: DateString | null =
      contracts.map((deal) => deal.nextVisitOn).sort()[0] ?? null;
    return {
      customer,
      own,
      contracts,
      nextServiceOn,
      overdue: contracts.some((deal) => deal.status === "missed_service"),
    };
  });
  const matches = rows.filter(
    ({ customer, own, contracts }) =>
      (!filter.county || own.some((place) => place.county === filter.county)) &&
      (!filter.frequency ||
        contracts.some((deal) => deal.frequency === filter.frequency)) &&
      (!search ||
        [
          customer.name,
          customer.billingName,
          customer.documentsEmail,
          customer.billingPhone,
          ...own.flatMap((place) => [place.name, place.address, place.city]),
        ].some((text) => text?.toLowerCase().includes(search))),
  );
  const open = matches.filter(({ customer }) => !customer.archivedAt);
  const inView: Record<CustomerView, typeof rows> = {
    all: open,
    on_contract: open.filter((row) => row.contracts.length > 0),
    overdue: open.filter((row) => row.overdue),
    no_contract: open.filter((row) => row.contracts.length === 0),
    archived: matches.filter(({ customer }) => customer.archivedAt),
  };
  const chosen = [...inView[filter.view]];
  if (filter.sort === "newest") {
    chosen.sort(
      (a, b) => b.customer.createdAt.getTime() - a.customer.createdAt.getTime(),
    );
  } else if (filter.sort === "next_service") {
    // The customers without a contract come last.
    chosen.sort((a, b) =>
      (a.nextServiceOn ?? "9999").localeCompare(b.nextServiceOn ?? "9999"),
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
      contractCount: row.contracts.length,
      frequencies: [...new Set(row.contracts.map((deal) => deal.frequency))],
      nextServiceOn: row.nextServiceOn,
      overdue: row.overdue,
      yearlyCents: row.contracts.reduce(
        (sum, deal) => sum + deal.yearlyCents,
        0,
      ),
      contractStatus: row.contracts[0]?.status ?? null,
    })),
    counts: Object.fromEntries(
      CUSTOMER_VIEWS.map((view) => [view, inView[view].length]),
    ) as Record<CustomerView, number>,
    totals: {
      customers: people.filter((customer) => !customer.archivedAt).length,
      locations: places.length,
      onContract: rows.filter(
        (row) => !row.customer.archivedAt && row.contracts.length > 0,
      ).length,
      yearlyCents: deals
        .filter((deal) => deal.status !== "ended")
        .reduce((sum, deal) => sum + deal.yearlyCents, 0),
    },
    counties: [...new Set(places.map((place) => place.county))].sort(),
    today,
    page: filter.page,
    pageSize: PAGE_SIZE,
    total: chosen.length,
  };
}
