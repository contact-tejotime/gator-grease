"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useEffectEvent } from "react";
import { money } from "@/lib/format";
import type { TechPayment } from "@/lib/invoices";
import { load } from "@/lib/send";

type Invoice = NonNullable<TechPayment["invoice"]>;

/**
 * The code the customer scans to pay on their own phone. It asks every few
 * seconds whether they have paid.
 */
export function PayCode({
  jobId,
  url,
  balanceCents,
  onPaid,
}: {
  jobId: string;
  url: string;
  balanceCents: number;
  onPaid: (invoice: Invoice) => void;
}) {
  const paid = useEffectEvent(onPaid);

  useEffect(() => {
    let live = true;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void load<TechPayment>(`/tech/jobs/${jobId}/payment`).then((view) => {
        const invoice = view?.invoice;
        if (!live || !invoice) return;
        if (invoice.state === "paid" || invoice.onItsWay) {
          live = false;
          paid(invoice);
        }
      });
    }, 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [jobId]);

  return (
    <main className="mobile__body">
      <div className="card stack">
        <div className="spread">
          <b>To pay</b>
          <b className="text-xl">{money(balanceCents)}</b>
        </div>
        <QRCodeSVG
          className="pay-code"
          value={url}
          marginSize={2}
          title="Code that opens the invoice on the customer's phone"
        />
        <span className="muted" role="status">
          Waiting for the payment
        </span>
      </div>
      <p>
        Ask the customer to point the camera of their phone at this code. It
        opens the invoice, and they pay there by card or from their bank
        account.
      </p>
      <p className="muted">
        This screen changes by itself when they have paid. Bad signal? Go back
        and press Skip: they get the same page by email and text.
      </p>
    </main>
  );
}
