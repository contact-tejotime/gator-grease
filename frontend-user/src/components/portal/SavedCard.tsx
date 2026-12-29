"use client";

import { useState } from "react";
import { Button, Dialog, Notice } from "@/components/ui";
import { date, localDay } from "@/lib/format";
import { portalPaths, type SavedCard as Card } from "@/lib/portal";
import { useAction } from "@/lib/useAction";

/** The card that is charged after each visit, and taking it back. */
export function SavedCard({
  card,
  timeZone,
  readOnly,
}: {
  card: Card;
  timeZone: string;
  readOnly: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const { run, busy, error, clearError } = useAction();
  const close = () => {
    setAsking(false);
    clearError();
  };
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Saved card</h2>
        <Button
          variant="secondary"
          disabled={readOnly}
          onClick={() => setAsking(true)}
        >
          Remove card
        </Button>
      </div>
      <span className="fw-semibold">
        {card.label}
        {card.expiry && `, valid until ${card.expiry}`}
      </span>
      <p className="muted">
        You agreed on {date(localDay(card.agreedAt, timeZone))} that this card
        is charged after each later visit. You get a receipt each time.
      </p>
      {asking && (
        <Dialog title="Remove the saved card?" onClose={close}>
          <p>
            {card.label} is not charged anymore. After a visit you get the
            invoice by email and pay it yourself.
          </p>
          {error && <Notice tone="error">{error.message}</Notice>}
          <div className="row">
            <Button
              disabled={busy}
              onClick={() =>
                void run("DELETE", portalPaths.savedCard, undefined, close)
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
