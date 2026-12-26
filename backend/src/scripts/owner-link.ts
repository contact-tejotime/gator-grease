import { and, eq, isNull } from "drizzle-orm";
import { parseArgs } from "node:util";
import { loadConfig } from "../config.ts";
import { createDatabase } from "../db/client.ts";
import { companies, userRoles, users } from "../db/schema/index.ts";
import { emailAddress, personName } from "../http/validation.ts";
import {
  ADMIN_RESET_HOURS,
  createLink,
} from "../modules/auth/password-links.ts";
import { initialsOf } from "../modules/staff/service.ts";

/*
 * Prints a link that lets an admin choose a password. Run it on the server:
 *
 *   first start, empty database (creates the company and its first admin):
 *     node dist/scripts/owner-link.js --email you@company.com --name "Your Name" --company "Company"
 *   later, when an admin is locked out:
 *     node dist/scripts/owner-link.js --email you@company.com
 */
const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    company: { type: "string" },
  },
});
const email = emailAddress.parse(values.email ?? "");
const config = loadConfig();
const { db, pool } = createDatabase(config.databaseUrl, 2);

try {
  const url = await db.transaction(async (tx) => {
    let [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)));

    if (!user) {
      const existing = await tx.select({ id: companies.id }).from(companies);
      if (existing.length > 0) {
        throw new Error("No login has this email. Ask an admin for an invite.");
      }
      if (!values.name || !values.company) {
        throw new Error("The database is empty: add --name and --company.");
      }
      const name = personName.parse(values.name);
      const [company] = await tx
        .insert(companies)
        .values({ name: personName.parse(values.company) })
        .returning();
      if (!company) throw new Error("The company was not saved.");
      [user] = await tx
        .insert(users)
        .values({
          companyId: company.id,
          name,
          initials: initialsOf(name),
          email,
        })
        .returning();
      if (!user) throw new Error("The admin was not saved.");
      await tx
        .insert(userRoles)
        .values({ companyId: company.id, userId: user.id, role: "admin" });
    }

    const roles = await tx
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, user.id));
    if (!roles.some(({ role }) => role === "admin")) {
      throw new Error("This login is not an admin.");
    }
    if (user.status === "revoked") {
      throw new Error("This admin's access was revoked by another admin.");
    }

    return createLink(
      { config, now: () => new Date() },
      tx,
      user,
      user.status === "invited" ? "invite" : "reset",
      "admin",
      ADMIN_RESET_HOURS,
    );
  });
  console.log(
    `Open this link within ${ADMIN_RESET_HOURS} hours. It works once:\n${url}`,
  );
} finally {
  await pool.end();
}
