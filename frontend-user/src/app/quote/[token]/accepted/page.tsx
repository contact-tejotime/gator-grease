import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { PreferredTimes } from "@/components/quote/PreferredTimes";
import { TimelineItem } from "@/components/ui";
import { apiFind } from "@/lib/api";
import { date, firstName, localDay, money, time } from "@/lib/format";
import { quotePath, type Quote } from "@/lib/quote";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Quote accepted" };

type Props = PageProps<"/quote/[token]/accepted">;

/** Customer B. Quote accepted. */
export default function QuoteAcceptedPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <AcceptedContent params={params} />
    </Suspense>
  );
}

async function AcceptedContent({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const quote = await apiFind<Quote>(quotePath(token));
  if (!quote) return <DeadLink what="your quote" />;
  const { company, acceptedAt, acceptedName } = quote;
  if (!acceptedAt || !acceptedName) redirect(routes.customer.quote(token));

  const steps = [
    ["We send you appointment times", "By text and email"],
    [
      "The technician cleans the trap",
      "You sign on their phone and keep the manifest copy",
    ],
    [
      "You get the invoice",
      "Your service report arrives once it is paid in full",
    ],
  ];
  return (
    <>
      <header className="mobile__header">
        <span className="muted">Estimate from {company.name}</span>
        <h1>Quote accepted</h1>
        <span className="muted">
          {quote.customer}, job {quote.number}
        </span>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-6 card--success">
          <b className="text-lg">Thank you, {firstName(acceptedName)}.</b>
          <span>
            {quote.description}, {money(quote.totalCents)}
            {quote.frequency && " each visit"}.
          </span>
          <span className="muted">
            Accepted {date(localDay(acceptedAt, company.timeZone))} at{" "}
            {time(acceptedAt, company.timeZone)} by typing &quot;{acceptedName}
            &quot;.
          </span>
        </div>
        <span className="label">What happens next</span>
        <div className="card stack">
          {steps.map(([title, detail]) => (
            <TimelineItem key={title}>
              <b>{title}</b>
              <span className="subline">{detail}</span>
            </TimelineItem>
          ))}
        </div>
        <PreferredTimes token={token} saved={quote.preferredTime} />
      </main>
      <footer className="mobile__footer">
        <a
          className="btn btn--secondary btn--block"
          href={`/api/v1${quotePath(token)}/pdf`}
          target="_blank"
        >
          Download the signed quote
        </a>
      </footer>
    </>
  );
}
