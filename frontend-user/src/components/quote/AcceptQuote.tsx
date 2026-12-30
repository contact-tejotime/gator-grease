"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, Notice } from "@/components/ui";
import { quotePath } from "@/lib/quote";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

/** The quote, with the Accept button at the bottom. One tap accepts it. */
export function AcceptQuote({
  token,
  children,
}: {
  token: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    const result = await send("POST", `${quotePath(token)}/accept`);
    if (result.ok) {
      router.push(routes.customer.quoteAccepted(token));
      return;
    }
    setBusy(false);
    setError(result.error.message);
  }

  return (
    <>
      <main className="mobile__body">
        {children}
        {error && <Notice tone="error">{error}</Notice>}
        <p className="muted">
          By accepting you approve this estimate. We will then send you
          appointment times.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button block disabled={busy} onClick={() => void accept()}>
          {busy ? "One moment" : "Accept quote"}
        </Button>
      </footer>
    </>
  );
}
