import { eq } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { hashPassword, hashToken, newToken } from "../lib/crypto.ts";
import type { Role } from "../lib/roles.ts";
import { emailAddress } from "../http/validation.ts";
import { createLocalStorage } from "../storage/local.ts";
import type { Storage } from "../storage/storage.ts";
import { createDatabase, type Database, type Transaction } from "./client.ts";
import { addSampleCustomers } from "./sample/customers.ts";
import { addSampleJobs, addSamplePrices } from "./sample/jobs.ts";
import { addSampleInvoices } from "./sample/invoices.ts";
import { addSampleReports } from "./sample/reports.ts";
import { addSampleLoads } from "./sample/loads.ts";
import { addSampleRequests } from "./sample/portal.ts";
import { addSampleScheduling } from "./sample/scheduling.ts";
import {
  authTokens,
  companies,
  customers,
  forms,
  invoices,
  jobs,
  messages,
  priceListItems,
  serviceRequests,
  trucks,
  truckLoads,
  userRoles,
  users,
} from "./schema/index.ts";

/*
 * Sample data from the prototype, for development and browser tests. The
 * bracketed values are gaps the client still has to fill in.
 */

export const SAMPLE_COMPANY = "Gator Grease";

type SamplePerson = {
  name: string;
  initials: string;
  email: string;
  mobile: string | null;
  roles: Role[];
  /** Jay has not accepted the invite yet. */
  invited?: boolean;
};

/** example.com and 555-01xx numbers belong to nobody, so nothing can be sent. */
export const SAMPLE_PEOPLE: SamplePerson[] = [
  {
    name: "Mitul",
    initials: "MC",
    email: "mitul@example.com",
    mobile: "+12395550101",
    roles: ["owner"],
  },
  {
    name: "Drashya",
    initials: "DR",
    email: "drashya@example.com",
    mobile: "+12395550102",
    roles: ["office", "technician"],
  },
  {
    name: "Luis Ramos",
    initials: "LR",
    email: "luis@example.com",
    mobile: "+12395550103",
    roles: ["technician"],
  },
  {
    name: "Jay",
    initials: "JA",
    email: "jay@example.com",
    mobile: "+12395550104",
    roles: ["technician"],
    invited: true,
  },
  {
    name: "Maria Lopez",
    initials: "ML",
    email: "maria@example.com",
    mobile: "+12395550110",
    roles: ["customer"],
  },
];

/**
 * The sample people, with real addresses from SEED_EMAILS when it is set, so
 * emails can be tried out. The order is the order of the list above.
 */
export function samplePeople(seedEmails = ""): SamplePerson[] {
  if (!seedEmails.trim()) return SAMPLE_PEOPLE;
  const emails = seedEmails
    .split(",")
    .map((email) => emailAddress.safeParse(email).data);
  if (
    emails.length !== SAMPLE_PEOPLE.length ||
    emails.includes(undefined) ||
    new Set(emails).size !== emails.length
  ) {
    throw new Error(
      `SEED_EMAILS needs ${SAMPLE_PEOPLE.length} different email addresses with commas between them, or nothing.`,
    );
  }
  return SAMPLE_PEOPLE.map((person, index) => ({
    ...person,
    email: emails[index] ?? person.email,
  }));
}

/** The company with its people. */
async function addSampleCompany(
  tx: Transaction,
  passwordHash: string,
  people: SamplePerson[],
): Promise<string> {
  const [company] = await tx
    .insert(companies)
    .values({
      name: SAMPLE_COMPANY,
      address: "[COMPANY ADDRESS]",
      state: "FL",
      phone: "[PHONE]",
      email: "[EMAIL]",
      website: "[WEBSITE]",
      licenseNumber: "[NUMBER]",
      laborCentsPerHour: 2800,
      fuelCentsPerJob: 900,
    })
    .returning();
  if (!company) throw new Error("The sample company was not saved.");

  const start = Date.now();
  for (const [index, { roles, invited, ...person }] of people.entries()) {
    const [user] = await tx
      .insert(users)
      .values({
        ...person,
        // One second apart, so lists show them in this order.
        createdAt: new Date(start + index * 1000),
        companyId: company.id,
        status: invited ? "invited" : "active",
        passwordHash: invited ? null : passwordHash,
      })
      .returning({ id: users.id });
    if (!user) throw new Error(`${person.name} was not saved.`);
    await tx.insert(userRoles).values(
      roles.map((role) => ({
        companyId: company.id,
        userId: user.id,
        role,
      })),
    );
    if (invited) {
      // Looks sent, but nobody has this link: use "Resend" to get one.
      await tx.insert(authTokens).values({
        companyId: company.id,
        userId: user.id,
        purpose: "invite",
        tokenHash: hashToken(newToken()),
        expiresAt: new Date(start + 7 * 24 * 60 * 60 * 1000),
      });
      await tx.insert(messages).values({
        companyId: company.id,
        userId: user.id,
        channel: "email",
        recipient: person.email,
        template: "staff_invite",
        subject: `Your ${SAMPLE_COMPANY} login`,
        body: "Sample invite. Nothing was sent.",
        status: "sent",
        sentAt: new Date(start),
      });
    }
  }
  return company.id;
}

/** One part of the sample data. It runs only when its table is empty. */
type SampleStep = {
  name: string;
  isEmpty: (tx: Transaction, companyId: string) => Promise<boolean>;
  add: (tx: Transaction, companyId: string, storage: Storage) => Promise<void>;
};

const emptyTable =
  (table: PgTable & { companyId: PgColumn }): SampleStep["isEmpty"] =>
  async (tx, companyId) =>
    (await tx.$count(table, eq(table.companyId, companyId))) === 0;

/** In the order of the modules: later parts use the records of earlier ones. */
const STEPS: SampleStep[] = [
  {
    name: "customers",
    isEmpty: emptyTable(customers),
    add: addSampleCustomers,
  },
  {
    name: "prices and job templates",
    isEmpty: emptyTable(priceListItems),
    add: addSamplePrices,
  },
  { name: "jobs", isEmpty: emptyTable(jobs), add: addSampleJobs },
  {
    name: "trucks, bookings and contracts",
    isEmpty: emptyTable(trucks),
    add: addSampleScheduling,
  },
  {
    name: "forms and service reports",
    isEmpty: emptyTable(forms),
    add: addSampleReports,
  },
  {
    name: "truck loads and manifests",
    isEmpty: emptyTable(truckLoads),
    add: addSampleLoads,
  },
  {
    name: "invoices and payments",
    isEmpty: emptyTable(invoices),
    add: addSampleInvoices,
  },
  {
    name: "service requests",
    isEmpty: emptyTable(serviceRequests),
    add: addSampleRequests,
  },
];

/**
 * Adds the sample company, and the parts of the sample data it does not have
 * yet. Running it again changes nothing. Returns the names of what was added.
 */
export async function seed(
  db: Database,
  password: string,
  {
    people = SAMPLE_PEOPLE,
    storage,
  }: { people?: SamplePerson[]; storage: Storage },
): Promise<string[]> {
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const added: string[] = [];
    const [existing] = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.name, SAMPLE_COMPANY));
    let companyId = existing?.id;
    if (!companyId) {
      companyId = await addSampleCompany(tx, passwordHash, people);
      added.push("company and people");
    }
    for (const step of STEPS) {
      if (!(await step.isEmpty(tx, companyId))) continue;
      await step.add(tx, companyId, storage);
      added.push(step.name);
    }
    return added;
  });
}

if (import.meta.main) {
  const { DATABASE_URL, SEED_PASSWORD, SEED_EMAILS, NODE_ENV, UPLOAD_DIR } =
    process.env;
  if (NODE_ENV === "production") {
    throw new Error(
      "Sample data is for development. It is never added in production.",
    );
  }
  if (!DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  if (!SEED_PASSWORD || SEED_PASSWORD.length < 10) {
    throw new Error("Set SEED_PASSWORD in .env to at least 10 characters.");
  }
  const people = samplePeople(SEED_EMAILS);
  const { db, pool } = createDatabase(DATABASE_URL, 2);
  try {
    const added = await seed(db, SEED_PASSWORD, {
      people,
      storage: createLocalStorage(UPLOAD_DIR || "./uploads"),
    });
    console.log(
      added.length > 0
        ? `Sample data added: ${added.join(", ")}. Logins: ${people
            .filter((person) => !person.invited)
            .map((person) => person.email)
            .join(", ")}`
        : "Sample data is already there. Nothing changed.",
    );
  } finally {
    await pool.end();
  }
}
