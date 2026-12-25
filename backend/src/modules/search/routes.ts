import {
  and,
  asc,
  desc,
  eq,
  ilike,
  isNull,
  or,
  type AnyColumn,
} from "drizzle-orm";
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

/** Only the first words of a long search count; the rest are left out. */
const MAX_WORDS = 8;

/**
 * The words of a search, so a whole address typed or pasted in one line
 * finds the place: "415 Palm Beach Blvd, Fort Myers" has six.
 */
export function wordsOf(q: string): string[] {
  return q
    .split(/[\s,;]+/)
    .map((word) => word.replace(/^[.()"']+|[.()"':]+$/g, ""))
    .filter(Boolean)
    .slice(0, MAX_WORDS);
}

/** Every word somewhere in the columns, each in any one of them. */
const everyWord = (words: string[], columns: AnyColumn[]) =>
  and(
    ...words.map((word) =>
      or(...columns.map((column) => ilike(column, anywhere(word)))),
    ),
  );

async function search(
  { db }: AppContext,
  companyId: string,
  q: string,
): Promise<SearchResult[]> {
  const words = wordsOf(q);
  if (words.length === 0) return [];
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
            : everyWord(words, [
                jobs.poNumber,
                jobs.description,
                locations.name,
              ]),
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
            everyWord(words, [
              customers.name,
              customers.billingName,
              customers.documentsEmail,
            ]),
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
            everyWord(words, [
              locations.name,
              locations.address,
              locations.city,
              locations.state,
              locations.zip,
              locations.county,
              locations.contactName,
            ]),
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
    // A whole address pasted in fits; only its first words are used.
    query: z.object({ q: z.string().trim().max(200).default("") }),
    handler: async ({ context, user, query }) => ({
      results:
        query.q.length < 2 && !/^\d$/.test(query.q)
          ? []
          : await search(context, user.companyId, query.q),
    }),
  }),
];
