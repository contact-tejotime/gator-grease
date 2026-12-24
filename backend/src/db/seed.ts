import { eq } from "drizzle-orm";
import { hashPassword, hashToken, newToken } from "../lib/crypto.ts";
import type { Role } from "../lib/roles.ts";
import { emailAddress } from "../http/validation.ts";
import { createDatabase, type Database } from "./client.ts";
import {
  authTokens,
  companies,
  messages,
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

/** Adds the sample company once. Running it again changes nothing. */
export async function seed(
  db: Database,
  password: string,
  people = SAMPLE_PEOPLE,
): Promise<boolean> {
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.name, SAMPLE_COMPANY));
    if (existing.length > 0) return false;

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
    return true;
  });
}

if (import.meta.main) {
  const { DATABASE_URL, SEED_PASSWORD, SEED_EMAILS, NODE_ENV } = process.env;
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
    const added = await seed(db, SEED_PASSWORD, people);
    console.log(
      added
        ? `Sample data added. Logins: ${people
            .filter((person) => !person.invited)
            .map((person) => person.email)
            .join(", ")}`
        : "Sample data is already there. Nothing changed.",
    );
  } finally {
    await pool.end();
  }
}
