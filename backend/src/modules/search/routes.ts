import { and, asc, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "../../context.ts";
import { customers, jobs, locations } from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";

export type SearchResult = {
  kind: "job" | "customer" | "location";
  id: string;
  title: string;
  detail: string;
  /** The customer a location belongs to: the page that shows it. */
  customerId?: string;
};
const PER_KIND = 8;

/** Finds text anywhere, with % and _ taken as they are typed. */
const anywhere = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

async function search(
  { db }: AppContext,
  companyId: string,
  q: string,
): Promise<SearchResult[]> {
  const like = anywhere(q);
  const digits = q.replace(/\D/g, "");
  const phone = digits.length >= 4 ? anywhere(digits) : null;
  // "17", "job 17" and "#17" all mean that job.
  const jobNumber = /^(?:job\s*)?#?(\d{1,7})$/i.exec(q)?.[1];

  const [work, people, places] = await Promise.all([
    db
      .select({
        id: jobs.id,
        number: jobs.number,
        description: jobs.description,
        place: locations.name,
      })
      .from(jobs)
      .innerJoin(locations, eq(locations.id, jobs.locationId))
      .where(
        and(
          eq(jobs.companyId, companyId),
          jobNumber
            ? eq(jobs.number, Number(jobNumber))
            : or(
                ilike(jobs.poNumber, like),
                ilike(jobs.description, like),
                ilike(locations.name, like),
              ),
        ),
      )
      .orderBy(desc(jobs.number))
      .limit(PER_KIND),
    db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.companyId, companyId),
          isNull(customers.archivedAt),
          or(
            ilike(customers.name, like),
            ilike(customers.billingName, like),
            ilike(customers.documentsEmail, like),
            phone ? ilike(customers.billingPhone, phone) : undefined,
          ),
        ),
      )
      .orderBy(asc(customers.name))
      .limit(PER_KIND),
    db
      .select()
      .from(locations)
      .where(
        and(
          eq(locations.companyId, companyId),
          isNull(locations.archivedAt),
          or(
            ilike(locations.name, like),
            ilike(locations.address, like),
            ilike(locations.city, like),
            ilike(locations.contactName, like),
            phone ? ilike(locations.contactPhone, phone) : undefined,
          ),
        ),
      )
      .orderBy(asc(locations.name))
      .limit(PER_KIND),
  ]);

  return [
    ...work.map((row): SearchResult => ({
      kind: "job",
      id: row.id,
      title: `Job ${row.number}, ${row.place}`,
      detail: row.description,
    })),
    ...people.map((row): SearchResult => ({
      kind: "customer",
      id: row.id,
      title: row.name,
      detail: row.billingName ?? "",
    })),
    ...places.map((row): SearchResult => ({
      kind: "location",
      id: row.id,
      title: row.name,
      detail: `${row.address}, ${row.city}`,
      customerId: row.customerId,
    })),
  ];
}

export const searchRoutes = [
  route({
    method: "get",
    path: "/search",
    access: access.roles("owner", "office"),
    query: z.object({ q: z.string().trim().max(100).default("") }),
    handler: async ({ context, user, query }) => ({
      results:
        query.q.length < 2 && !/^\d$/.test(query.q)
          ? []
          : await search(context, user.companyId, query.q),
    }),
  }),
];
