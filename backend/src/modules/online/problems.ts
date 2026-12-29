import { eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import { customers, onlinePayments } from "../../db/schema/index.ts";
import { onlinePaymentNotice } from "../../messages/templates.ts";
import type { Company } from "../company/company.ts";
import { invoiceLabel } from "../invoices/rules.ts";
import { noteOnJobs, type Invoice } from "../invoices/service.ts";
import { SYSTEM } from "../jobs/diary.ts";
import { tellOffice } from "../staff/office.ts";

/**
 * Something about an online payment that a person must look at: it waits on
 * the dashboard until it is marked as done, and every admin gets an email.
 */
export async function raiseProblem(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    rowId: string;
    problem: string;
  },
): Promise<void> {
  const { company, invoice, problem } = input;
  const label = invoiceLabel(invoice.number);
  await tx
    .update(onlinePayments)
    .set({ problem })
    .where(eq(onlinePayments.id, input.rowId));
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author: SYSTEM,
    text: `Online payment, invoice ${label}: ${problem}`,
  });
  const [customer] = await tx
    .select({ name: customers.name })
    .from(customers)
    .where(eq(customers.id, invoice.customerId));
  await tellOffice(
    context,
    tx,
    company,
    onlinePaymentNotice({
      company: company.name,
      label,
      customer: customer?.name ?? "",
      problem,
      url: `${context.config.adminUrl}/invoices/${invoice.id}`,
    }),
  );
}
