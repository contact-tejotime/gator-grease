import { and, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { userRoles, users } from "../../db/schema/index.ts";
import type { MessageContent } from "../../messages/templates.ts";
import type { Company } from "../company/company.ts";

/** Emails the office: every admin. */
export async function tellOffice(
  context: AppContext,
  tx: Executor,
  company: Company,
  content: MessageContent,
): Promise<void> {
  const people = await tx
    .select({ id: users.id, email: users.email })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(users.companyId, company.id),
        eq(users.status, "active"),
        eq(userRoles.role, "admin"),
      ),
    );
  for (const person of people) {
    await context.messenger.send(tx, {
      companyId: company.id,
      company: company.name,
      channel: "email",
      to: person.email,
      userId: person.id,
      content,
    });
  }
}
