import { sql, type SQL } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { csvFile } from "../../lib/csv.ts";
import { addDays, localDate, startOfDay } from "../../lib/dates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { categoryLabel } from "./words.ts";

/** One job as every list shows it. */
export type JobRow = {
  id: string;
  number: number;
  status: string;
  category: "standard" | "after_hours" | "emergency";
  description: string;
  createdAt: string;
  customerId: string;
  customer: string;
  locationId: string;
  location: string;
  city: string;
  county: string;
  totalCents: number;
  quoteSentAt: string | null;
  quoteAcceptedAt: string | null;
  /** The live booking, when the job is on the board. */
  startsAt: string | null;
  bookingStatus: string | null;
  technicianId: string | null;
  technician: string | null;
  contractId: string | null;
  queue: string | null;
  holdUntil: string | null;
};

/**
 * The jobs of a company with everything the lists, counts and reports need,
 * as a table for "from (...)".
 */
export const jobFacts = (companyId: string): SQL => sql`
  select
    j.id, j.number, j.status::text as status, j.category::text as category,
    j.description, j.created_at as "createdAt", j.closed_at as "closedAt",
    j.customer_id as "customerId", c.name as customer,
    j.location_id as "locationId", l.name as location, l.city, l.county,
    (money.subtotal + greatest(0, round(money.subtotal
      * j.tax_rate_basis_points / 10000.0)))::int as "totalCents",
    q.sent_at as "quoteSentAt", q.accepted_at as "quoteAcceptedAt",
    bk.starts_at as "startsAt", bk.status::text as "bookingStatus",
    bk.technician_id as "technicianId", bk.technician,
    j.contract_id as "contractId", qu.name as queue, j.hold_until as "holdUntil",
    coalesce(bk.starts_at, j.closed_at, j.created_at) as "sortDate"
  from jobs j
  join customers c on c.id = j.customer_id
  join locations l on l.id = j.location_id
  left join quotes q on q.job_id = j.id
  left join queues qu on qu.id = j.queue_id
  left join lateral (
    select b.starts_at, b.status, b.technician_id, u.name as technician
    from bookings b join users u on u.id = b.technician_id
    where b.job_id = j.id
      and b.status in ('scheduled', 'on_my_way', 'on_site', 'handed_back')
    limit 1
  ) bk on true
  cross join lateral (
    select coalesce(sum(quantity * unit_price_cents), 0) as subtotal
    from job_lines where job_id = j.id
  ) money
  where j.company_id = ${companyId}`;

const VIEW_RULES = {
  all: sql`true`,
  drafts: sql`f.status = 'draft'`,
  quotes: sql`f.status = 'quote'`,
  to_schedule: sql`f.status = 'work_order'
    and (f."bookingStatus" is null or f."bookingStatus" = 'handed_back')`,
  scheduled: sql`f.status = 'work_order'
    and f."bookingStatus" in ('scheduled', 'on_my_way', 'on_site')`,
  in_progress: sql`f.status = 'in_progress'`,
  completed: sql`f.status = 'completed'`,
  failed: sql`f.status in ('unsuccessful', 'cancelled')`,
} as const;
export type JobView = keyof typeof VIEW_RULES;
export const JOB_VIEWS = Object.keys(VIEW_RULES) as [JobView, ...JobView[]];

export const PERIODS = ["30", "90", "365", "all"] as const;
const PAGE_SIZE = 25;

export type JobFilter = {
  view: JobView;
  period: (typeof PERIODS)[number];
  county: string | null;
  customerId: string | null;
  technicianId: string | null;
  q: string | null;
};

async function filterRule(
  context: AppContext,
  companyId: string,
  filter: JobFilter,
): Promise<SQL> {
  const rules: SQL[] = [];
  if (filter.period !== "all") {
    const company = await loadCompany(context.db, companyId);
    const from = startOfDay(
      addDays(todayOf(context, company), -Number(filter.period)),
      company.timeZone,
    );
    // Old work that is not finished must never drop off the list.
    rules.push(
      sql`(f.status in ('draft', 'quote', 'work_order', 'in_progress')
        or f."sortDate" >= ${from.toISOString()})`,
    );
  }
  if (filter.county) rules.push(sql`f.county = ${filter.county}`);
  if (filter.customerId) {
    rules.push(sql`f."customerId" = ${filter.customerId}`);
  }
  if (filter.technicianId) {
    rules.push(sql`f."technicianId" = ${filter.technicianId}`);
  }
  if (filter.q && /^\d+$/.test(filter.q)) {
    rules.push(sql`f.number::text = ${filter.q}`);
  } else if (filter.q) {
    const like = `%${filter.q.replace(/[\\%_]/g, "\\$&")}%`;
    rules.push(
      sql`(f.customer ilike ${like} or f.location ilike ${like}
        or f.description ilike ${like})`,
    );
  }
  return rules.length > 0 ? sql.join(rules, sql` and `) : sql`true`;
}

export async function listJobs(
  context: AppContext,
  companyId: string,
  filter: JobFilter & { page: number },
) {
  const { db } = context;
  const matches = await filterRule(context, companyId, filter);
  const facts = jobFacts(companyId);
  const counts = sql.join(
    JOB_VIEWS.map(
      (view) =>
        sql`count(*) filter (where ${VIEW_RULES[view]})::int as ${sql.identifier(view)}`,
    ),
    sql`, `,
  );
  const [rows, [count], counties] = await Promise.all([
    db.execute<JobRow>(sql`
      select * from (${facts}) f
      where ${matches} and ${VIEW_RULES[filter.view]}
      order by f.number desc
      limit ${PAGE_SIZE} offset ${(filter.page - 1) * PAGE_SIZE}`),
    db
      .execute<Record<JobView, number>>(
        sql`select ${counts} from (${facts}) f where ${matches}`,
      )
      .then((result) => result.rows),
    db.execute<{ county: string }>(sql`
      select distinct county from locations
      where company_id = ${companyId} order by county`),
  ]);
  return {
    jobs: rows.rows,
    counts: count ?? ({} as Record<JobView, number>),
    counties: counties.rows.map((row) => row.county),
    page: filter.page,
    pageSize: PAGE_SIZE,
    total: count?.[filter.view] ?? 0,
  };
}

/** The same list as a file for a spreadsheet, without pages. */
export async function exportJobs(
  context: AppContext,
  companyId: string,
  filter: JobFilter,
): Promise<string> {
  const [matches, company] = await Promise.all([
    filterRule(context, companyId, filter),
    loadCompany(context.db, companyId),
  ]);
  const { rows } = await context.db.execute<JobRow>(sql`
    select * from (${jobFacts(companyId)}) f
    where ${matches} and ${VIEW_RULES[filter.view]}
    order by f.number desc limit 20000`);
  const day = (moment: string | null) =>
    moment ? localDate(new Date(moment), company.timeZone) : "";
  return csvFile(
    [
      "Job",
      "Created",
      "Customer",
      "Location",
      "City",
      "County",
      "Description",
      "Category",
      "Status",
      "Total",
    ],
    rows.map((row) => [
      row.number,
      day(row.createdAt),
      row.customer,
      row.location,
      row.city,
      row.county,
      row.description,
      categoryLabel(row.category),
      row.status.replace("_", " "),
      row.totalCents / 100,
    ]),
  );
}
