import { and, asc, eq, inArray } from "drizzle-orm";
import { addDays, localDate, zonedMoment } from "../../lib/dates.ts";
import { moneyLabel } from "../../lib/money.ts";
import {
  dueOnOf,
  invoiceLabel,
  METHOD_WORDS,
} from "../../modules/invoices/rules.ts";
import { totalsOf } from "../../modules/pricing/rules.ts";
import type { Transaction } from "../client.ts";
import {
  bookings,
  counters,
  customers,
  invoiceJobs,
  invoiceLines,
  invoices,
  jobDiary,
  jobLines,
  jobs,
  payments,
  serviceReports,
  users,
} from "../schema/index.ts";
import { at, SAMPLE_JOBS, TIME_ZONE } from "./story.ts";

/*
 * Module 7: the invoices of the prototype's Office 12. Job N is on invoice
 * INV-01NN. INV-0116 (Bayside Grill) is due in 7 days, INV-0114 (Sunrise
 * Cafe, cash on delivery) is 2 days overdue, INV-0115 and INV-0113 are paid
 * and released their reports, and INV-0117 is the draft of the visit under
 * way. The older ones are mostly paid; Gulf Pizza owes, and Lakeside Deli
 * paid part.
 */

type Person = "Mitul" | "Drashya" | "Luis Ramos";
type Plan = {
  paid?: {
    day: number;
    method: "cash" | "check" | "bank_transfer";
    by: Person;
    reference?: string;
    /** Only this much, in cents. */
    part?: number;
  };
  /** A reminder went out on this day. */
  reminded?: number;
};

const PLANS: Record<number, Plan> = {
  1: { paid: { day: -84, method: "check", by: "Mitul", reference: "2214" } },
  2: { paid: { day: -58, method: "bank_transfer", by: "Mitul" } },
  3: { paid: { day: -62, method: "cash", by: "Luis Ramos" } },
  4: { paid: { day: -61, method: "cash", by: "Luis Ramos" } },
  5: { paid: { day: -45, method: "check", by: "Drashya", reference: "1187" } },
  6: { paid: { day: -55, method: "bank_transfer", by: "Mitul" } },
  7: { paid: { day: -36, method: "check", by: "Drashya", reference: "2290" } },
  8: { paid: { day: -40, method: "cash", by: "Drashya" } },
  9: { reminded: -12 },
  10: { paid: { day: -27, method: "bank_transfer", by: "Mitul" } },
  11: { paid: { day: -24, method: "check", by: "Drashya", reference: "2301" } },
  12: {
    paid: {
      day: -10,
      method: "check",
      by: "Drashya",
      reference: "1203",
      part: 10_000,
    },
  },
  13: { paid: { day: -12, method: "cash", by: "Drashya" } },
  14: {},
  15: { paid: { day: -1, method: "bank_transfer", by: "Mitul" } },
  16: {},
};

export async function addSampleInvoices(tx: Transaction, companyId: string) {
  const staff = await tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.companyId, companyId));
  const person = (name: string) => {
    const found = staff.find((item) => item.name === name);
    if (!found) throw new Error(`${name} is missing.`);
    return found;
  };
  const numbers = SAMPLE_JOBS.filter(
    (sample) => PLANS[sample.number] || sample.status === "in_progress",
  ).map((sample) => sample.number);
  const rows = await tx
    .select({ job: jobs, customer: customers })
    .from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(and(eq(jobs.companyId, companyId), inArray(jobs.number, numbers)));
  const visits = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.companyId, companyId), eq(bookings.kind, "visit")));

  await tx
    .insert(counters)
    .values({ companyId, name: "invoice", nextNumber: 118 })
    .onConflictDoNothing();

  const diary: (typeof jobDiary.$inferInsert)[] = [];
  for (const sample of SAMPLE_JOBS) {
    const plan = PLANS[sample.number];
    const draft = sample.status === "in_progress";
    if (!plan && !draft) continue;
    const row = rows.find((item) => item.job.number === sample.number);
    if (!row) continue;
    const { job, customer } = row;
    if (!draft && job.status !== "completed") continue;
    const booking = visits.find((item) => item.jobId === job.id);
    const technician = person(sample.technician ?? "Luis Ramos");
    const started = booking?.startedAt ?? at(sample.day, sample.time);
    const finished =
      booking?.finishedAt ??
      new Date(started.getTime() + sample.minutes * 60_000);
    const lines = await tx
      .select({
        description: jobLines.description,
        quantity: jobLines.quantity,
        unitPriceCents: jobLines.unitPriceCents,
      })
      .from(jobLines)
      .where(eq(jobLines.jobId, job.id))
      .orderBy(asc(jobLines.position));
    const totals = totalsOf(lines, job.taxRateBasisPoints);
    const number = 100 + sample.number;
    const label = invoiceLabel(number);
    // Dated from the visit as it was saved: the sample may be days old.
    const issuedOn = localDate(finished, TIME_ZONE);
    const when = (offset: number, time: string) =>
      zonedMoment(addDays(issuedOn, offset - sample.day), time, TIME_ZONE);
    const sentAt = new Date(finished.getTime() + 2 * 60_000);
    const [invoice] = await tx
      .insert(invoices)
      .values({
        companyId,
        createdAt: started,
        number,
        customerId: customer.id,
        locationId: job.locationId,
        status: draft ? "draft" : "sent",
        taxRateBasisPoints: job.taxRateBasisPoints,
        ...totals,
        ...(!draft && {
          termsDays: customer.termsDays,
          issuedOn,
          dueOn: dueOnOf(issuedOn, customer.termsDays),
          sentAt,
        }),
        createdBy: technician.id,
      })
      .returning();
    if (!invoice) throw new Error(`${label} was not saved.`);
    await tx.insert(invoiceJobs).values({
      companyId,
      invoiceId: invoice.id,
      jobId: job.id,
      createdAt: started,
    });
    if (lines.length > 0) {
      await tx.insert(invoiceLines).values(
        lines.map((line, position) => ({
          companyId,
          invoiceId: invoice.id,
          jobId: job.id,
          ...line,
          position,
        })),
      );
    }
    const note = (
      when: Date,
      text: string,
      who: { id: string; name: string } | null,
      kind: "status" | "message" = "status",
    ) =>
      diary.push({
        companyId,
        jobId: job.id,
        createdAt: when,
        kind,
        author: who?.name ?? "System",
        authorId: who?.id ?? null,
        text,
      });
    note(
      started,
      `Draft invoice ${label} made: ${moneyLabel(totals.totalCents)}.`,
      technician,
    );
    if (draft) continue;
    const to = customer.documentsEmail;
    if (to) {
      note(sentAt, `Invoice ${label} sent by email to ${to}.`, null, "message");
    }
    if (plan?.reminded !== undefined && to) {
      note(
        when(plan.reminded, "10:00"),
        `Reminder for invoice ${label} sent by email to ${to}.`,
        person("Drashya"),
        "message",
      );
    }
    const paid = plan?.paid;
    if (!paid) continue;
    const taker = person(paid.by);
    const onSite = paid.method === "cash" && paid.day === sample.day;
    const paidAt = onSite
      ? new Date(finished.getTime() + 60_000)
      : when(paid.day, "11:30");
    const amount = Math.min(paid.part ?? totals.totalCents, totals.totalCents);
    if (amount <= 0) continue;
    await tx.insert(payments).values({
      companyId,
      createdAt: paidAt,
      invoiceId: invoice.id,
      amountCents: amount,
      method: paid.method,
      channel: onSite ? "on_site" : "office",
      reference: paid.reference ?? null,
      takenBy: taker.id,
      paidAt,
    });
    const left = totals.totalCents - amount;
    note(
      paidAt,
      `${onSite ? "Paid on site" : "Payment recorded"}: ${moneyLabel(amount)} by ${METHOD_WORDS[paid.method]}${paid.reference ? `, ${paid.reference}` : ""}, invoice ${label}. ${left === 0 ? "Paid in full." : `${moneyLabel(left)} still due.`}`,
      taker,
    );
    if (left > 0) continue;
    const [released] = await tx
      .update(serviceReports)
      .set({ status: "sent", sentAt: paidAt })
      .where(
        and(
          eq(serviceReports.jobId, job.id),
          eq(serviceReports.status, "held"),
        ),
      )
      .returning({ id: serviceReports.id });
    if (!released) continue;
    note(
      paidAt,
      "Invoice paid in full: service report released to the customer.",
      taker,
    );
    if (to) {
      note(
        paidAt,
        `Receipt for invoice ${label} and the service report sent by email to ${to}.`,
        taker,
        "message",
      );
    }
  }
  if (diary.length > 0) await tx.insert(jobDiary).values(diary);
}
