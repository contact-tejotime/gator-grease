import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  EditInvoice,
  RecordPayment,
  ReleaseReport,
  SendInvoice,
  VoidInvoice,
} from "@/components/invoices/InvoiceActions";
import {
  ChargeCard,
  OnlinePayments,
} from "@/components/invoices/OnlinePayments";
import {
  EmptyState,
  Notice,
  PageHead,
  PageSkeleton,
  Pill,
} from "@/components/ui";
import { apiGet } from "@/lib/api";
import { date, dateTime, localDay, money, number, time } from "@/lib/format";
import {
  CHANNEL_LABEL,
  LEAST_ONLINE_CENTS,
  METHOD_LABEL,
  reportPill,
  stateTone,
  type InvoiceRecord,
} from "@/lib/invoices";
import type { PriceItem } from "@/lib/jobs";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Invoice" };

/** Office 12, one invoice: its lines, payments and service report. */
export default function InvoicePage(props: PageProps<"/invoices/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InvoiceContent {...props} />
    </Suspense>
  );
}

const REPORT_WORDS = {
  none: "No service report",
  in_progress: "Being filled in on site",
  held: "Held until paid",
  sent: "Released",
} as const;

async function InvoiceContent({
  params,
  searchParams,
}: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  // The dashboard's "Send reminder" opens the dialog with the addresses.
  const remind = one((await searchParams).remind) === "1";
  const record = await apiGet<InvoiceRecord>(
    `/invoices/${encodeURIComponent(id)}`,
  );
  const { invoice, customer, jobs, lines, payments, online, timeZone } = record;
  const draft = invoice.status === "draft";
  const open = ["due", "part_paid", "overdue"].includes(invoice.state);
  // A draft whose visit is under way still follows the job's price.
  const ready = jobs.every((job) => job.status === "completed");
  const prices = draft
    ? (await apiGet<{ items: PriceItem[] }>("/price-list")).items
    : [];
  const several = jobs.length > 1;
  // While a payment is on its way, nobody is asked for the money again.
  const canAsk = ((draft && ready) || open) && !invoice.onItsWay;
  const jobNumber = (jobId: string | null) =>
    jobs.find((job) => job.id === jobId)?.number;
  const report = reportPill(jobs, timeZone);
  return (
    <>
      <PageHead
        title={`Invoice ${invoice.label}`}
        trail={[{ label: "Invoices", href: routes.invoices }]}
        detail={
          <>
            {customer.name}
            {invoice.combined
              ? ", combined invoice"
              : jobs[0] && jobs[0].place !== customer.name
                ? `, ${jobs[0].place}`
                : ""}
          </>
        }
      >
        <a className="btn btn--secondary" href={routes.invoicePdf(invoice.id)}>
          {draft ? "Preview PDF" : "Download PDF"}
        </a>
        {canAsk && <SendInvoice record={record} openNow={remind && open} />}
        {online.savedCard?.coversVisits && (
          <ChargeCard
            record={record}
            cardLabel={online.savedCard.label}
            canCharge={canAsk && invoice.balanceCents >= LEAST_ONLINE_CENTS}
          />
        )}
        {((draft && ready) || open) && <RecordPayment record={record} />}
      </PageHead>

      {invoice.onItsWay && (
        <Notice>
          The payment is on its way. From a bank account it can take up to 4
          business days. This page shows it by itself when it has arrived.
        </Notice>
      )}
      {draft && invoice.heldUntil && (
        <Notice>
          The technician is taking the payment on site. Without a payment the
          invoice goes to the customer by itself at{" "}
          {time(invoice.heldUntil, timeZone)}.
        </Notice>
      )}
      {draft && !invoice.heldUntil && (
        <Notice>
          {invoice.combined
            ? `Combined invoice: every visit of ${customer.name} is added here. Send it when it is complete.`
            : ready
              ? "Draft: check it, then send it."
              : "Draft: it follows the job's price until the visit is completed."}
        </Notice>
      )}
      {invoice.state === "void" && (
        <Notice tone="error">
          Voided
          {invoice.voidedAt ? ` ${dateTime(invoice.voidedAt, timeZone)}` : ""}
          {invoice.voidedBy ? ` by ${invoice.voidedBy}` : ""}:{" "}
          {invoice.voidReason}. The customer&apos;s link says it was cancelled.
        </Notice>
      )}

      <div className="split">
        <div className="split__main stack">
          <div className="card card--flush">
            <div className="card__header">
              <h2>Charges</h2>
              <Pill tone={stateTone(invoice)}>{invoice.stateText}</Pill>
            </div>
            <table className="table table--cards">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Qty</th>
                  <th className="num" scope="col">
                    Price
                  </th>
                  <th className="num" scope="col">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td>
                      {line.description}
                      {several && (
                        <span className="subline">
                          {line.jobId
                            ? `Job ${jobNumber(line.jobId)}`
                            : "Added by the office"}
                        </span>
                      )}
                    </td>
                    <td data-label="Qty">{line.quantity}</td>
                    <td className="num" data-label="Price">
                      {money(line.unitPriceCents)}
                    </td>
                    <td className="num" data-label="Total">
                      {money(line.quantity * line.unitPriceCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Subtotal</td>
                  <td className="num">{money(invoice.subtotalCents)}</td>
                </tr>
                <tr>
                  <td colSpan={3}>
                    Tax
                    {invoice.taxRateBasisPoints > 0
                      ? `, ${number(invoice.taxRateBasisPoints / 100)}%`
                      : ""}
                  </td>
                  <td className="num">{money(invoice.taxCents)}</td>
                </tr>
                <tr>
                  <td colSpan={3}>Total</td>
                  <td className="num">{money(invoice.totalCents)}</td>
                </tr>
                {invoice.paidCents > 0 && (
                  <tr>
                    <td colSpan={3}>Paid</td>
                    <td className="num">{money(-invoice.paidCents)}</td>
                  </tr>
                )}
                {invoice.state !== "void" && (
                  <tr>
                    <td colSpan={3}>
                      <b>Balance due</b>
                    </td>
                    <td className="num">
                      <b>{money(invoice.balanceCents)}</b>
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
            <div className="card__footer">
              {draft && <EditInvoice record={record} prices={prices} />}
              <span className="muted">
                {invoice.issuedOn
                  ? `Issued ${date(invoice.issuedOn)}${invoice.dueOn ? `, due ${date(invoice.dueOn)}` : ""}. Terms: ${invoice.terms.toLowerCase()}.`
                  : `Terms when sent: ${invoice.terms.toLowerCase()}.`}
              </span>
            </div>
            {invoice.note && (
              <p className="card__footer card__footer--plain pre-line">
                {invoice.note}
              </p>
            )}
          </div>

          <div className="card card--flush">
            <div className="card__header">
              <h2>Payments</h2>
              <span className="muted">
                {money(invoice.paidCents)} of {money(invoice.totalCents)}
              </span>
            </div>
            {payments.length === 0 ? (
              <EmptyState title="No payment yet">
                {invoice.state === "void"
                  ? "This invoice is void."
                  : invoice.onItsWay
                    ? "The online payment below is added here when it has arrived."
                    : `${online.on ? "The customer can pay with the link in the invoice email. " : ""}Record a cash, check, bank transfer or card payment when it comes in. The technician can also take one on site.`}
              </EmptyState>
            ) : (
              <table className="table table--cards">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">How</th>
                    <th scope="col">Taken</th>
                    <th className="num" scope="col">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        {date(localDay(payment.paidAt, timeZone))}
                        {payment.note && (
                          <span className="subline">{payment.note}</span>
                        )}
                      </td>
                      <td data-label="How">
                        <span>
                          {METHOD_LABEL[payment.method]}
                          {payment.reference && (
                            <span className="subline">{payment.reference}</span>
                          )}
                        </span>
                      </td>
                      <td data-label="Taken">
                        <span>
                          {CHANNEL_LABEL[payment.channel]}
                          {payment.takenBy && (
                            <span className="subline">{payment.takenBy}</span>
                          )}
                        </span>
                      </td>
                      <td className="num" data-label="Amount">
                        {money(payment.amountCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {online.payments.length > 0 && <OnlinePayments record={record} />}
        </div>

        <div className="split__side stack">
          <div className="card stack">
            <h2>Bill to</h2>
            <p>
              <Link href={routes.customer(customer.id)}>{customer.name}</Link>
              {customer.billingName && (
                <span className="subline">{customer.billingName}</span>
              )}
            </p>
            <p>
              <span className="label">Sends to</span>
              <br />
              {[
                ...record.recipients.emails,
                ...(record.recipients.mobile ? [record.recipients.mobile] : []),
              ].join(", ") || "No email or mobile on file"}
            </p>
            <p>
              <span className="label">Terms</span>
              <br />
              {invoice.terms}
            </p>
            {online.savedCard && (
              <p>
                <span className="label">Saved card</span>
                <br />
                {online.savedCard.label}
                {!online.savedCard.coversVisits && invoice.state !== "paid" && (
                  <span className="subline">
                    Saved after this visit, so it cannot pay this invoice. Send
                    the invoice instead.
                  </span>
                )}
              </p>
            )}
            {invoice.sentAt && (
              <p>
                <span className="label">Last sent</span>
                <br />
                {dateTime(invoice.sentAt, timeZone)}
                {invoice.sentBy ? ` by ${invoice.sentBy}` : ", by itself"}
              </p>
            )}
          </div>

          <div className="card stack">
            <div className="spread">
              <h2>Service report</h2>
              <Pill tone={report.tone}>{report.label}</Pill>
            </div>
            <ul className="plain-list stack">
              {jobs.map((job) => (
                <li key={job.id}>
                  <Link href={routes.job(job.id)}>Job {job.number}</Link>,{" "}
                  {job.place}
                  <span className="subline">
                    {[
                      job.servedOn ? date(job.servedOn) : "Visit not done",
                      job.gallons === null
                        ? null
                        : `${number(job.gallons)} gallons`,
                      REPORT_WORDS[job.report],
                    ]
                      .filter(Boolean)
                      .join(". ")}
                  </span>
                </li>
              ))}
            </ul>
            {invoice.state === "paid" ? (
              jobs.some((job) => job.report === "sent") && (
                <ReleaseReport record={record} />
              )
            ) : invoice.state !== "void" ? (
              <p className="muted">
                The report is emailed to the customer once, as soon as the
                balance reaches zero.
              </p>
            ) : null}
          </div>

          {invoice.state !== "void" && (
            <div className="card stack">
              <h2>How the customer pays</h2>
              {online.on && (
                <p>
                  Online, by card or from a bank account, with the link in the
                  invoice email.
                </p>
              )}
              <p className="pre-line">
                {record.paymentInstructions ??
                  "No payment instructions yet. Add them in Settings, and the invoice link shows them."}
              </p>
              {invoice.paidCents <= invoice.refundedCents &&
                !invoice.onItsWay && <VoidInvoice record={record} />}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
