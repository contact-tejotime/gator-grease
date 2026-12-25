"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, CheckRow, Dialog, Notice } from "@/components/ui";
import { portalPaths } from "@/lib/portal";
import type { Offers } from "@/lib/scheduling";
import { load, send } from "@/lib/send";

/** "Choose a time": the times the office offered, and booking one. */
export function ChooseTimeButton({
  jobId,
  location,
  disabled,
}: {
  jobId: string;
  location: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Choose a time
      </Button>
      {open && (
        <TimesDialog
          jobId={jobId}
          location={location}
          onClose={(changed) => {
            setOpen(false);
            // Only now: the page drawn again has no line to choose for.
            if (changed) router.refresh();
          }}
        />
      )}
    </>
  );
}

function TimesDialog({
  jobId,
  location,
  onClose,
}: {
  jobId: string;
  location: string;
  /** Says whether the visit was booked, or the times changed meanwhile. */
  onClose: (changed: boolean) => void;
}) {
  // undefined while it loads, null when it could not be read.
  const [offers, setOffers] = useState<Offers | null | undefined>(undefined);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const close = () => onClose(changed);

  async function read() {
    const answer = await load<Offers>(portalPaths.times(jobId));
    setOffers(answer);
    setChosen((before) =>
      answer?.options.some((option) => option.id === before)
        ? before
        : (answer?.options[0]?.id ?? null),
    );
  }

  useEffect(() => {
    let live = true;
    void load<Offers>(portalPaths.times(jobId)).then((answer) => {
      if (!live) return;
      setOffers(answer);
      setChosen(answer?.options[0]?.id ?? null);
    });
    return () => {
      live = false;
    };
  }, [jobId]);

  async function book() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const result = await send("POST", portalPaths.times(jobId), {
      offerId: chosen,
    });
    setBusy(false);
    setChanged(true);
    if (!result.ok) setError(result.error.message);
    // Shows the booking, or what changed meanwhile.
    await read();
  }

  return (
    <Dialog title={`Choose a time for ${location}`} onClose={close}>
      {offers === undefined && <p className="muted">Loading the times.</p>}
      {offers === null && (
        <Notice tone="error">
          The times could not be loaded. Close this and try again.
        </Notice>
      )}
      {offers?.state === "chosen" && offers.chosen && (
        <Notice tone="success">
          Booked for {offers.chosen.label}. You get a reminder the day before.
        </Notice>
      )}
      {offers?.state === "closed" && (
        <Notice>
          These times are not open anymore. The office will be in touch.
        </Notice>
      )}
      {offers?.state === "open" && (
        <>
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
          <p className="muted">Your choice books the visit at once.</p>
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="row">
        {offers?.state === "open" && (
          <Button disabled={busy || !chosen} onClick={() => void book()}>
            {busy ? "Booking" : "Book this time"}
          </Button>
        )}
        <Button variant="secondary" onClick={close}>
          {offers?.state === "open" ? "Cancel" : "Close"}
        </Button>
      </div>
    </Dialog>
  );
}
