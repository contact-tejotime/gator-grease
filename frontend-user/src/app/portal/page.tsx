import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { ChooseTimeButton } from "@/components/portal/ChooseTimeButton";
import { Button, EmptyState, Grid, PageSkeleton, Pill } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { date, dateTime, money, number } from "@/lib/format";
import {
  LOCATION_PILL,
  placeLine,
  portalLinks,
  portalPaths,
  QUOTE_PILL,
  REQUEST_PILL,
  todoText,
  visitLine,
  type Overview,
  type PortalHistory,
  type PortalLocation,
  type PortalQuote,
  type PortalQuotes,
  type PortalRequest,
  type PortalVisit,
  type TodoItem,
} from "@/lib/portal";
import { routes } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Your locations" };

/** Customer E. The portal: locations, what to do, history and documents. */
export default function PortalPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Portal />
    </Suspense>
  );
}

async function Portal() {
  await requireRole("customer");
  const [overview, history, quotes] = await Promise.all([
    apiGet<Overview>(portalPaths.overview),
    apiGet<PortalHistory>(portalPaths.history),
    apiGet<PortalQuotes>(portalPaths.quotes),
  ]);
  const { readOnly, company } = overview;
  return (
    <>
      <div className="spread">
        <h1>Your locations</h1>
        <div className="row">
          <Button variant="secondary" href={routes.customer.invoices}>
            Invoices
          </Button>
          <Button href={routes.customer.request()}>Request a service</Button>
        </div>
      </div>
      {overview.locations.length === 0 ? (
        <div className="card">
          <EmptyState title="No locations yet">
            Ask the office to add your restaurants.
          </EmptyState>
        </div>
      ) : (
        <Grid min={240}>
          {overview.locations.map((place) => (
            <LocationCard
              key={place.id}
              place={place}
              timeZone={company.timeZone}
            />
          ))}
        </Grid>
      )}
      {/* 520: the table of documents does not fit in less, on a tablet. */}
      <Grid min={520} align="start">
        <TodoCard items={overview.todo} readOnly={readOnly} />
        <HistoryCard visits={history.visits} />
      </Grid>
      {(overview.requests.length > 0 || quotes.quotes.length > 0) && (
        <Grid min={320} align="start">
          {overview.requests.length > 0 && (
            <RequestsCard
              requests={overview.requests}
              timeZone={company.timeZone}
            />
          )}
          {quotes.quotes.length > 0 && (
            <QuotesCard quotes={quotes.quotes} readOnly={readOnly} />
          )}
        </Grid>
      )}
      <Contact company={company} />
    </>
  );
}

function LocationCard({
  place,
  timeZone,
}: {
  place: PortalLocation;
  timeZone: string;
}) {
  const pill = LOCATION_PILL[place.status];
  const line = visitLine(place, timeZone);
  return (
    <div className="card stack">
      <div className="spread">
        <h2>{place.name}</h2>
        <Pill tone={pill.tone}>{pill.label}</Pill>
      </div>
      <span className="muted">{placeLine(place)}</span>
      <span>
        {line.text}
        {line.strong && <b>{line.strong}</b>}
      </span>
    </div>
  );
}

function TodoCard({
  items,
  readOnly,
}: {
  items: TodoItem[];
  readOnly: boolean;
}) {
  return (
    <div className="card stack">
      <h2>To do</h2>
      {items.length === 0 ? (
        <p className="muted">Nothing needs you right now.</p>
      ) : (
        items.map((item) => (
          <div key={item.key} className="spread">
            <span>{todoText(item)}</span>
            <TodoAction item={item} readOnly={readOnly} />
          </div>
        ))
      )}
    </div>
  );
}

function TodoAction({ item, readOnly }: { item: TodoItem; readOnly: boolean }) {
  switch (item.kind) {
    case "times":
      return (
        <ChooseTimeButton
          jobId={item.jobId}
          location={item.location}
          disabled={readOnly}
        />
      );
    case "overdue":
      return (
        <Button
          variant="secondary"
          href={routes.customer.request(item.locationId)}
        >
          Ask for a visit
        </Button>
      );
    case "invoice":
      // The API opens the invoice page through a fresh private link.
      return (
        <a className="btn" href={portalLinks.pay(item.invoiceId)}>
          Pay now
        </a>
      );
    case "quote":
      return readOnly ? (
        <Button variant="secondary" disabled>
          View quote
        </Button>
      ) : (
        <a className="btn btn--secondary" href={portalLinks.quote(item.jobId)}>
          View quote
        </a>
      );
  }
}

function HistoryCard({ visits }: { visits: PortalVisit[] }) {
  return (
    <div className="card stack">
      <h2>Service history and documents</h2>
      {visits.length === 0 ? (
        <p className="muted">Your visits show here once they are done.</p>
      ) : (
        // On a phone each visit is a small card: no sideways scrolling.
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col" style={{ width: "18%" }}>
                Date
              </th>
              <th scope="col" style={{ width: "24%" }}>
                Location
              </th>
              <th scope="col" style={{ width: "12%" }}>
                Gallons
              </th>
              <th scope="col" style={{ width: "46%" }}>
                Documents
              </th>
            </tr>
          </thead>
          <tbody>
            {visits.map((visit) => (
              <tr key={visit.jobId}>
                <td className="nowrap">
                  {visit.servedOn ? date(visit.servedOn) : ""}
                </td>
                <td data-label="Location">{visit.location}</td>
                <td data-label="Gallons">
                  {visit.gallons === null ? "" : number(visit.gallons)}
                </td>
                <td data-label="Documents">
                  <Documents visit={visit} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** The documents of a visit, as downloads. A held report is not a link. */
function Documents({ visit }: { visit: PortalVisit }) {
  const items: ReactNode[] = [];
  if (visit.report === "ready") {
    items.push(
      <a key="report" href={portalLinks.report(visit.jobId)} download>
        Service report
      </a>,
    );
  } else if (visit.report === "held") {
    items.push(
      <Pill key="report" tone="amber">
        Report after payment
      </Pill>,
    );
  }
  if (visit.manifest === "ready") {
    items.push(
      <a key="manifest" href={portalLinks.manifest(visit.jobId)} download>
        Manifest
      </a>,
    );
  }
  if (visit.invoice && visit.invoice.state !== "void") {
    items.push(
      <a key="invoice" href={portalLinks.invoicePdf(visit.invoice.id)} download>
        Invoice
      </a>,
    );
  }
  if (items.length === 0) return <span className="muted">None yet</span>;
  return <span className="row gap-10 doc-links">{items}</span>;
}

const clip = (text: string, length = 140) =>
  text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;

function RequestsCard({
  requests,
  timeZone,
}: {
  requests: PortalRequest[];
  timeZone: string;
}) {
  return (
    <div className="card stack">
      <h2>Your requests</h2>
      {requests.map((request) => {
        const pill = REQUEST_PILL[request.status];
        return (
          <div key={request.id} className="stack gap-4 rule-top rule-top--soft">
            <span className="spread">
              <span className="fw-semibold">
                {request.location}
                {request.urgent && ", urgent"}
              </span>
              <Pill tone={pill.tone}>{pill.label}</Pill>
            </span>
            <span className="subline">
              {dateTime(request.createdAt, timeZone)}: {clip(request.note)}
            </span>
            {request.closedReason && (
              <span className="subline">{request.closedReason}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function QuotesCard({
  quotes,
  readOnly,
}: {
  quotes: PortalQuote[];
  readOnly: boolean;
}) {
  return (
    <div className="card stack">
      <h2>Quotes</h2>
      {quotes.map((quote) => {
        const pill = QUOTE_PILL[quote.state];
        return (
          <div
            key={quote.jobId}
            className="stack gap-4 rule-top rule-top--soft"
          >
            <span className="spread">
              <span className="fw-semibold">
                {quote.location}, {money(quote.totalCents)}
              </span>
              <span className="row">
                <Pill tone={pill.tone}>{pill.label}</Pill>
                {!readOnly && quote.state !== "closed" && (
                  <a href={portalLinks.quote(quote.jobId)}>View</a>
                )}
              </span>
            </span>
            <span className="subline">
              {quote.frequency ? `${quote.frequency}. ` : ""}
              {clip(quote.description, 100)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Contact({ company }: { company: Overview["company"] }) {
  const ways = [
    company.phone && `call ${phoneLabel(company.phone)}`,
    company.email && `write to ${company.email}`,
  ].filter(Boolean);
  if (ways.length === 0) return null;
  const text = ways.join(" or ");
  return (
    <p className="muted">
      Questions? {text.charAt(0).toUpperCase() + text.slice(1)}.
    </p>
  );
}
