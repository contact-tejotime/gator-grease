"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { money } from "@/lib/format";
import { invoicePath } from "@/lib/invoices";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

/**
 * The demo pay form. The boxes hold a test card and cannot be changed, so
 * nobody types a real one. Nothing in them leaves the browser: Pay only marks
 * the invoice as paid.
 */
export function PayInvoice({
  token,
  balanceCents,
  children,
}: {
  token: string;
  balanceCents: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await send("POST", `${invoicePath(token)}/pay`);
    if (result.ok) {
      router.push(routes.customer.paid(token));
      return;
    }
    setBusy(false);
    setError(result.error.message);
  }

  return (
    <>
      <main className="mobile__body">
        {children}
        <form
          id={id}
          className="card stack"
          onSubmit={(event) => void pay(event)}
        >
          <h2>Pay by card</h2>
          <TextField label="Name on card" value="Test Customer" readOnly />
          <TextField label="Card number" value="4242 4242 4242 4242" readOnly />
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <TextField label="Expiry" value="12 / 30" readOnly />
            <TextField label="CVC" value="123" readOnly />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <p className="muted">
            Demo payment with a test card. No money moves.
          </p>
        </form>
      </main>
      <footer className="mobile__footer">
        <Button type="submit" form={id} block disabled={busy}>
          {busy ? "Processing" : `Pay ${money(balanceCents)}`}
        </Button>
      </footer>
    </>
  );
}
