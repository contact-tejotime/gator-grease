import type { AppContext } from "../context.ts";
import { dateLabel, localDate, timeLabel } from "../lib/dates.ts";
import type { Company } from "../modules/company/company.ts";
import type { JobRecord } from "../modules/jobs/service.ts";
import { frequencyLabel } from "../modules/jobs/words.ts";
import { loadLogo, Paper } from "./document.ts";

/** The quote as a PDF. After acceptance it carries the name and time. */
export async function quotePdf(
  context: Pick<AppContext, "db" | "storage">,
  company: Company,
  record: JobRecord,
): Promise<Buffer> {
  const { job, customer, location, quote } = record;
  const day = (moment: Date) => dateLabel(localDate(moment, company.timeZone));
  const paper = new Paper(
    company,
    await loadLogo(context, company),
    `Quote ${job.number} for ${customer.name}`,
  );
  paper.title(
    `Quote for ${customer.name}`,
    `Job ${job.number}${quote ? `, sent ${day(quote.sentAt)}` : ""}`,
  );
  paper.facts([
    ["Contact", customer.billingName],
    [
      "Service address",
      `${location.name}\n${location.address}, ${location.city}, ${location.county} County`,
    ],
    ["How often", frequencyLabel(job.frequency)],
    ["Purchase order", job.poNumber],
  ]);
  paper.heading("Service");
  paper.text(job.description);
  paper.priceTable(
    record.lines,
    record,
    job.frequency ? "Total each visit" : "Total",
  );
  if (quote?.acceptedAt) {
    paper.heading("Accepted");
    paper.text(
      `Accepted online by ${quote.acceptedName ?? ""}, with the private link to this quote, on ${day(quote.acceptedAt)} at ${timeLabel(quote.acceptedAt, company.timeZone)}.`,
    );
  } else {
    paper.muted(
      "Accept this quote with the link in our email or text. By accepting you approve this estimate.",
    );
  }
  return paper.finish(`${company.name}, quote for job ${job.number}`);
}
