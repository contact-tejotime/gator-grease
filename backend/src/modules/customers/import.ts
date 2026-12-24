import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "../../context.ts";
import { customers, locations } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { optionalEmail, optionalMobileNumber } from "../../http/validation.ts";
import { badRequest } from "../../lib/errors.ts";
import {
  insertCustomer,
  insertLocation,
  insertTrap,
  type Customer,
} from "./service.ts";

/** The columns of the file. Extra columns are left alone. */
export const IMPORT_COLUMNS = [
  "customer",
  "contact",
  "phone",
  "email",
  "location",
  "address",
  "city",
  "state",
  "zip",
  "county",
  "site contact",
  "site phone",
  "trap type",
  "trap gallons",
] as const;
type Column = (typeof IMPORT_COLUMNS)[number];
const MAX_ROWS = 2000;

/** Splits CSV text into cells. Handles quotes, and commas inside them. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < input.length; i++) {
    const letter = input.charAt(i);
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (letter === '"' && cell === "") quoted = true;
    else if (letter === "," || letter === "\n") {
      row.push(cell.trim());
      cell = "";
      if (letter === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += letter;
  }
  if (cell || row.length > 0) rows.push([...row, cell.trim()]);
  return rows.filter((cells) => cells.some(Boolean));
}

const required = (what: string) => z.string().min(1, `${what} is missing.`);
const rowShape = z.object({
  customer: required("The customer name"),
  contact: z.string(),
  phone: optionalMobileNumber,
  email: optionalEmail,
  location: z.string(),
  address: required("The address"),
  city: required("The city"),
  state: z.string().transform((value) => value.toUpperCase() || "FL"),
  zip: z.string(),
  county: required("The county"),
  "site contact": z.string(),
  "site phone": optionalMobileNumber,
  "trap type": z
    .string()
    .transform((value) =>
      /outside|interceptor/i.test(value)
        ? ("outside_interceptor" as const)
        : ("inside_trap" as const),
    ),
  "trap gallons": z
    .string()
    .transform((value) => (value ? Number(value.replace(/,/g, "")) : null))
    .pipe(
      z
        .int("The trap gallons are not a whole number.")
        .positive("The trap gallons must be more than 0.")
        .nullable(),
    ),
});
type Row = z.output<typeof rowShape>;

/**
 * Adds customers from a CSV file. Rows with the same customer name become
 * locations of one customer. A dry run only says what would happen.
 */
export async function importCustomers(
  context: AppContext,
  user: CurrentUser,
  { csv, dryRun }: { csv: string; dryRun: boolean },
) {
  const [header, ...lines] = parseCsv(csv);
  const names = (header ?? []).map((name) => name.toLowerCase());
  const missing = ["customer", "address", "city", "county"].filter(
    (name) => !names.includes(name),
  );
  if (missing.length > 0) {
    throw badRequest(
      `The first line must name the columns. Missing: ${missing.join(", ")}.`,
    );
  }
  if (lines.length > MAX_ROWS) {
    throw badRequest(`Import at most ${MAX_ROWS} rows at a time.`);
  }

  const problems: { line: number; message: string }[] = [];
  const rows: Row[] = [];
  lines.forEach((cells, index) => {
    const raw = Object.fromEntries(
      IMPORT_COLUMNS.map((column) => [
        column,
        cells[names.indexOf(column)] ?? "",
      ]),
    ) as Record<Column, string>;
    const parsed = rowShape.safeParse(raw);
    if (parsed.success) rows.push(parsed.data);
    else {
      problems.push({
        line: index + 2,
        message: parsed.error.issues[0]?.message ?? "This row is not readable.",
      });
    }
  });

  const result = await context.db.transaction(async (tx) => {
    const known = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.companyId, user.companyId),
          isNull(customers.archivedAt),
        ),
      );
    const places = await tx
      .select({ customerId: locations.customerId, address: locations.address })
      .from(locations)
      .where(eq(locations.companyId, user.companyId));
    const byName = new Map(
      known.map((item) => [item.name.toLowerCase(), item] as const),
    );
    const seen = new Set(
      places.map((item) => `${item.customerId} ${item.address.toLowerCase()}`),
    );

    let newCustomers = 0;
    let newLocations = 0;
    let skipped = 0;
    const fresh = new Set<string>();
    for (const row of rows) {
      const key = row.customer.toLowerCase();
      let customer: Customer | undefined = byName.get(key);
      if (dryRun && !customer) {
        const place = `${key} ${row.address.toLowerCase()}`;
        if (!fresh.has(key)) newCustomers++;
        if (fresh.has(place)) skipped++;
        else newLocations++;
        fresh.add(key).add(place);
        continue;
      }
      if (!customer) {
        customer = await insertCustomer(context, tx, user.companyId, {
          name: row.customer,
          billingName: row.contact || null,
          billingPhone: row.phone,
          documentsEmail: row.email,
        });
        byName.set(key, customer);
        newCustomers++;
      }
      const place = `${customer.id} ${row.address.toLowerCase()}`;
      if (seen.has(place)) {
        skipped++;
        continue;
      }
      seen.add(place);
      newLocations++;
      if (dryRun) continue;
      const location = await insertLocation(
        context,
        tx,
        user.companyId,
        customer.id,
        {
          name: row.location || row.customer,
          address: row.address,
          city: row.city,
          state: row.state,
          zip: row.zip || null,
          county: row.county.replace(/\s+county$/i, ""),
          contactName: row["site contact"] || null,
          contactPhone: row["site phone"],
        },
      );
      if (row["trap gallons"]) {
        await insertTrap(context, tx, location, {
          kind: row["trap type"],
          capacityGallons: row["trap gallons"],
        });
      }
    }
    return { newCustomers, newLocations, skipped };
  });
  return { ...result, rows: lines.length, problems };
}
