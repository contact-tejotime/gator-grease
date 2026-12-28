import { many } from "./db.ts";
import { env } from "./env.ts";

/**
 * MailCRM belongs to one company: its tables have no company_id. That company is
 * MAILCRM_COMPANY_ID, or the only company there is. With several companies and no setting, or
 * before the first one exists, its addresses answer 404.
 */
type Company = { id: string; time_zone: string };
let known: Company | null = null;

async function findCompany(): Promise<Company | null> {
  if (known) return known;
  const rows = env.MAILCRM_COMPANY_ID
    ? await many<Company>("select id, time_zone from companies where id = $1", [
        env.MAILCRM_COMPANY_ID,
      ])
    : await many<Company>("select id, time_zone from companies limit 2");
  if (rows.length === 1) known = rows[0]!;
  return known;
}

export const mailcrmCompanyId = async () => (await findCompany())?.id ?? null;

/** The company's clock: the nightly jobs, and the time zone a new campaign starts with. */
export const companyTimeZone = () => known?.time_zone ?? "America/New_York";

/** Tests make many companies in one database: they say which one MailCRM belongs to. */
export function setMailcrmCompany(
  company: { id: string; timeZone: string } | null,
): void {
  known = company && { id: company.id, time_zone: company.timeZone };
}

/** Everyone who gets MailCRM's in-app notifications. */
export async function officeAdminIds(): Promise<string[]> {
  const companyId = await mailcrmCompanyId();
  if (!companyId) return [];
  const rows = await many<{ id: string }>(
    `select u.id from users u join user_roles r on r.user_id = u.id and r.role = 'admin'
      where u.company_id = $1 and u.status = 'active' and u.deleted_at is null
      order by u.created_at, u.id`,
    [companyId],
  );
  return rows.map((row) => row.id);
}
