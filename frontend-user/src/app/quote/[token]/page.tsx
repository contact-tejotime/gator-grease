import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { AcceptQuote } from "@/components/quote/AcceptQuote";
import { AskQuestion } from "@/components/quote/AskQuestion";
import { apiFind } from "@/lib/api";
import { date, localDay, money } from "@/lib/format";
import { quotePath, type Quote } from "@/lib/quote";
import { routes } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";
import { frequencyLabel } from "@/lib/words";

export const metadata: Metadata = { title: "Your quote" };

/** Customer A. Accept quote. */
export default function QuotePage({ params }: PageProps<"/quote/[token]">) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <QuoteContent params={params} />
    </Suspense>
  );
}

async function QuoteContent({
  params,
}: Pick<PageProps<"/quote/[token]">, "params">) {
  const { token } = await params;
  const quote = await apiFind<Quote>(quotePath(token));
  if (!quote) return <DeadLink what="your quote" />;
  if (quote.state === "accepted")
    redirect(routes.customer.quoteAccepted(token));

  const { company } = quote;
  const day = quote.sentAt && date(localDay(quote.sentAt, company.timeZone));
  const content = (
    <>
      <div className="card stack">
        <span className="label">Service</span>
        <p>
          {quote.description}
          <span className="subline">{quote.place}</span>
        </p>
        {quote.lines.map((line, index) => (
          <div className="spread" key={index}>
            <span>
              {line.quantity > 1 && `${line.quantity} x `}
              {line.description}
            </span>
            <b>{money(line.quantity * line.unitPriceCents)}</b>
          </div>
        ))}
        {quote.taxCents > 0 && (
          <div className="spread">
            <span className="muted">Tax</span>
            <span>{money(quote.taxCents)}</span>
          </div>
        )}
        <div className="spread">
          <span className="muted">How often</span>
          <span>{frequencyLabel(quote.frequency)}</span>
        </div>
        <div className="spread rule-top">
          <b>{quote.frequency ? "Each visit" : "Total"}, tax included</b>
          <b className="text-xl">{money(quote.totalCents)}</b>
        </div>
      </div>
      <a
        className="link-button"
        href={`/api/v1${quotePath(token)}/pdf`}
        target="_blank"
      >
        Download the PDF
      </a>
    </>
  );

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Estimate from {company.name}</span>
        <h1>Quote for {quote.customer}</h1>
        <span className="muted">
          Job {quote.number}
          {day && `, sent ${day}`}
        </span>
      </header>
      {quote.state === "open" ? (
        <AcceptQuote token={token}>
          {content}
          <AskQuestion token={token} />
        </AcceptQuote>
      ) : (
        <main className="mobile__body">
          <div className="card stack gap-6">
            <b>This quote cannot be accepted anymore.</b>
            <span className="muted">
              {company.phone
                ? `Call us at ${phoneLabel(company.phone)}, and we will help.`
                : "Contact us, and we will help."}
            </span>
          </div>
          {content}
        </main>
      )}
    </>
  );
}
