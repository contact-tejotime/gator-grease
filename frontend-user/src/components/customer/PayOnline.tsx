"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button, CheckField, Notice } from "@/components/ui";
import { money } from "@/lib/format";
import { invoicePath, type PublicInvoice } from "@/lib/invoices";
import { send } from "@/lib/send";

/** The invoice changed since this page was opened: it is drawn again. */
const CHANGED = ["already_paid", "on_its_way", "invoice_void"];

/**
 * "Pay" on the invoice link. It opens Stripe's own page, so no card or bank
 * number is ever typed here.
 */
export function PayOnline({
  token,
  balanceCents,
  online,
  after,
  children,
}: {
  token: string;
  balanceCents: number;
  online: NonNullable<PublicInvoice["online"]>;
  /** What comes below the part about paying. */
  after: ReactNode;
  /** What is paid for. */
  children: ReactNode;
}) {
  const router = useRouter();
  const [saveCard, setSaveCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The browser's Back button brings this page back the way it was left.
  useEffect(() => {
    const cameBack = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", cameBack);
    return () => window.removeEventListener("pageshow", cameBack);
  }, []);

  async function pay() {
    setBusy(true);
    setError(null);
    const result = await send<{ url: string }>(
      "POST",
      `${invoicePath(token)}/checkout`,
      { saveCard },
    );
    if (result.ok) {
      window.location.assign(result.data.url);
      return;
    }
    setBusy(false);
    setError(result.error.message);
    if (CHANGED.includes(result.error.code)) router.refresh();
  }

  return (
    <>
      <main className="mobile__body">
        {children}
        <div className="card stack">
          <h2>Pay online</h2>
          <p>
            {saveCard
              ? "You pay on the secure page of Stripe, by card. Only a card can be saved, not a bank account."
              : "You pay on the secure page of Stripe, by card or from your US bank account."}
          </p>
          <CheckField
            checked={saveCard}
            onChange={(event) => setSaveCard(event.target.checked)}
          >
            {online.saveCardWords}
            {online.cardSaved && (
              <span className="subline">
                You have a saved card already. This one takes its place.
              </span>
            )}
          </CheckField>
          {!online.live && (
            <Notice>
              This is a test. No real money moves. Use the card 4242 4242 4242
              4242, any date in the future and any 3 digits.
            </Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
        </div>
        {after}
      </main>
      <footer className="mobile__footer">
        <Button block disabled={busy} onClick={() => void pay()}>
          {busy ? "Opening the pay page" : `Pay ${money(balanceCents)}`}
        </Button>
      </footer>
    </>
  );
}
