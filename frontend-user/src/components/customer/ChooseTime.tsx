"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, CheckRow, Notice } from "@/components/ui";
import { timesPath, type Offers } from "@/lib/scheduling";
import { send } from "@/lib/send";

/** The offered times as one choice, and a button that books it. */
export function ChooseTime({
  token,
  offers,
}: {
  token: string;
  offers: Offers;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string | null>(
    offers.options[0]?.id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const result = await send("POST", `${timesPath(token)}/choose`, {
      offerId: chosen,
    });
    if (!result.ok) {
      setBusy(false);
      setError(result.error.message);
      // Another time may have been booked meanwhile: show the page again.
      router.refresh();
      return;
    }
    router.refresh();
  }

  return (
    <>
      <main className="mobile__body gap-8">
        <span className="label">Times we can come</span>
        <div className="stack gap-6" role="radiogroup" aria-label="Times">
          {offers.options.map((option) => (
            <CheckRow
              key={option.id}
              radio
              interactive
              checked={chosen === option.id}
              selected={chosen === option.id}
              onClick={() => setChosen(option.id)}
            >
              <span className="grow">
                <span className="fw-semibold">{option.label}</span>
                <span className="subline">With {option.technician}</span>
              </span>
            </CheckRow>
          ))}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <p className="muted">
          Your choice books the visit at once. You get a reminder the day
          before.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button block disabled={busy || !chosen} onClick={() => void choose()}>
          {busy ? "One moment" : "Book this time"}
        </Button>
      </footer>
    </>
  );
}
