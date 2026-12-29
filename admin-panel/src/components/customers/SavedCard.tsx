"use client";

import { useState } from "react";
import { Button, Dialog, Notice } from "@/components/ui";
import type { SavedCard as Card } from "@/lib/customers";
import { date, localDay } from "@/lib/format";
import { useAction } from "@/lib/useAction";

/** The card a customer saved for later visits, and taking it away. */
export function SavedCard({
  customerId,
  card,
  timeZone,
}: {
  customerId: string;
  card: Card;
  timeZone: string;
}) {
  const [asking, setAsking] = useState(false);
  const { run, busy, error, clearError } = useAction();
  const close = () => {
    setAsking(false);
    clearError();
  };
  return (
    <div className="card stack">
      <span className="label">Saved card</span>
      <p>
        <b>{card.label}</b>
        {card.expiry && (
          <span className="subline">Valid until {card.expiry}</span>
        )}
      </p>
      <p className="muted">
        The customer agreed on {date(localDay(card.agreedAt, timeZone))} that it
        is charged after each later visit.
      </p>
      <div className="row">
        <Button variant="secondary" onClick={() => setAsking(true)}>
          Remove card
        </Button>
      </div>
      {asking && (
        <Dialog title="Remove the saved card?" onClose={close}>
          <p>
            {card.label} is not charged anymore. After a visit the customer gets
            the invoice by email. Only the customer can save a card again, when
            they pay an invoice online.
          </p>
          {error && <Notice tone="error">{error.message}</Notice>}
          <div className="row">
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  "DELETE",
                  `/customers/${customerId}/saved-card`,
                  undefined,
                  close,
                )
              }
            >
              {busy ? "Removing" : "Remove card"}
            </Button>
            <Button variant="secondary" onClick={close}>
              Keep it
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
