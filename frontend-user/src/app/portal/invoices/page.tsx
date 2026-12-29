import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedCard } from "@/components/portal/SavedCard";
import { EmptyState, PageHead, PageSkeleton, Pill } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { date, money, plural } from "@/lib/format";
import {
  INVOICE_TONE,
  portalLinks,
  portalPaths,
  type PortalInvoice,
  type PortalInvoices,
} from "@/lib/portal";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Invoices" };

const OPEN = new Set(["due", "overdue", "part_paid"]);

/** Every invoice sent to the customer, with what is still due. */
export default function PortalInvoicesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invoices />
    </Suspense>
  );
}

async function Invoices() {
  const user = await requireRole("customer");
  const { totals, invoices, savedCard, readOnly } =
    await apiGet<PortalInvoices>(portalPaths.invoices);
  const owed =
    totals.openCount === 0
      ? "Nothing is due."
      : `${money(totals.openCents)} due on ${plural(totals.openCount, "invoice")}${
          totals.overdueCount > 0 ? `, ${totals.overdueCount} overdue` : ""
        }.`;
  return (
    <>
      <PageHead
        title="Invoices"
        trail={[{ label: "Your locations", href: routes.customer.portal }]}
        detail={owed}
      />
      {invoices.length === 0 ? (
        <div className="card">
          <EmptyState title="No invoices yet">
            Your invoices show here once they are sent.
          </EmptyState>
        </div>
      ) : (
        <div className="card card--flush">
          {invoices.map((invoice) => (
            <InvoiceRow key={invoice.id} invoice={invoice} />
          ))}
        </div>
      )}
      {savedCard && (
        <SavedCard
          card={savedCard}
          timeZone={user.company.timeZone}
          readOnly={readOnly}
        />
      )}
    </>
  );
}

function InvoiceRow({ invoice }: { invoice: PortalInvoice }) {
  const open = OPEN.has(invoice.state) && !invoice.onItsWay;
  const where = invoice.combined ? "Several locations" : invoice.place;
  return (
    <div className="list-row">
      <span className="grow">
        <span className="fw-semibold">
          {invoice.label}
          {where && `, ${where}`}
        </span>
        <span className="subline">
          {invoice.issuedOn ? `Sent ${date(invoice.issuedOn)}. ` : ""}
          Total {money(invoice.totalCents)}
          {invoice.paidCents > 0 && invoice.state !== "paid"
            ? `, ${money(invoice.balanceCents)} still due`
            : ""}
          {invoice.refundedCents > 0
            ? `, ${money(invoice.refundedCents)} given back`
            : ""}
          .
        </span>
      </span>
      <span className="row">
        <Pill tone={invoice.onItsWay ? "blue" : INVOICE_TONE[invoice.state]}>
          {invoice.stateText}
        </Pill>
        {open ? (
          <a className="btn" href={portalLinks.pay(invoice.id)}>
            Pay now
          </a>
        ) : (
          invoice.state === "paid" && (
            <a href={portalLinks.pay(invoice.id)}>Receipt</a>
          )
        )}
        <a href={portalLinks.invoicePdf(invoice.id)} download>
          PDF
        </a>
      </span>
    </div>
  );
}
