import { and, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { bookings, companies } from "../../db/schema/index.ts";
import { addDays, localTime, startOfDay, whenLabel } from "../../lib/dates.ts";
import { visitReminder } from "../../messages/templates.ts";
import { todayOf } from "../company/company.ts";
import { requireLocation } from "../customers/service.ts";
import { SYSTEM } from "../jobs/diary.ts";
import { tellCustomer } from "../jobs/notify.ts";
import { customerOf, requireJob } from "../jobs/service.ts";
import { listStaff } from "./common.ts";

/** The hour, where the company is, at which reminders go out. */
export const REMINDER_HOUR = 9;

/**
 * Runs every hour. A company whose clock shows 9 gets reminders for the visits
 * of tomorrow, once each. Companies that switched reminders off get none.
 */
export async function sendVisitReminders(context: AppContext): Promise<number> {
  const list = await context.db
    .select()
    .from(companies)
    .where(eq(companies.remindCustomers, true));
  let sent = 0;
  for (const company of list) {
    const hour = Number(localTime(context.now(), company.timeZone).slice(0, 2));
    if (hour !== REMINDER_HOUR) continue;
    const tomorrow = addDays(todayOf(context, company), 1);
    const due = await context.db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.companyId, company.id),
          eq(bookings.kind, "visit"),
          inArray(bookings.status, ["scheduled"]),
          isNull(bookings.reminderSentAt),
          gte(bookings.startsAt, startOfDay(tomorrow, company.timeZone)),
          lt(
            bookings.startsAt,
            startOfDay(addDays(tomorrow, 1), company.timeZone),
          ),
        ),
      );
    if (due.length === 0) continue;
    const staff = await listStaff(context.db, company.id);
    for (const booking of due) {
      if (!booking.jobId) continue;
      await context.db.transaction(async (tx) => {
        const job = await requireJob(tx, company.id, booking.jobId ?? "");
        const customer = await customerOf(tx, job);
        const location = await requireLocation(tx, company.id, job.locationId);
        const person = staff.find((item) => item.id === booking.technicianId);
        await tellCustomer(context, tx, {
          company,
          jobId: job.id,
          author: SYSTEM,
          what: "Reminder sent",
          content: visitReminder({
            company: company.name,
            name: location.contactName ?? customer.billingName ?? customer.name,
            place: location.name,
            when: whenLabel(booking.startsAt, company.timeZone),
            technician: person?.name ?? "Our technician",
          }),
          emails: [location.contactEmail, customer.documentsEmail],
          mobile: location.contactPhone ?? customer.billingPhone,
        });
        await tx
          .update(bookings)
          .set({ reminderSentAt: context.now() })
          .where(eq(bookings.id, booking.id));
      });
      sent += 1;
    }
  }
  return sent;
}
