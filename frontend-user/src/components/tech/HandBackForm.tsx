"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button, CheckRow, Notice } from "@/components/ui";
import { routes } from "@/lib/routes";
import {
  HAND_BACK_REASONS,
  techPath,
  type HandBackReason,
} from "@/lib/scheduling";
import { send } from "@/lib/send";

/** Why the technician cannot do the job, then one tap to tell the office. */
export function HandBackForm({ jobId }: { jobId: string }) {
  const router = useRouter();
  const id = useId();
  const [reason, setReason] = useState<HandBackReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function tell() {
    if (!reason) {
      setError("Choose why.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await send("POST", `${techPath(jobId)}/hand-back`, {
      reason,
      note: note.trim() || null,
    });
    if (!result.ok) {
      setBusy(false);
      setError(result.error.fields.reason ?? result.error.message);
      return;
    }
    router.push(routes.tech.today);
    router.refresh();
  }

  return (
    <>
      <main className="mobile__body gap-10">
        <p>
          Tell the office now, so the job can go to another time or another
          technician.
        </p>
        <span className="label" id={`${id}-why`}>
          Why
        </span>
        <div
          className="stack gap-6"
          role="radiogroup"
          aria-labelledby={`${id}-why`}
        >
          {(Object.keys(HAND_BACK_REASONS) as HandBackReason[]).map((name) => (
            <CheckRow
              key={name}
              radio
              interactive
              checked={reason === name}
              selected={reason === name}
              onClick={() => {
                setReason(name);
                setError(null);
              }}
            >
              <span>{HAND_BACK_REASONS[name]}</span>
            </CheckRow>
          ))}
        </div>
        <label className="label" htmlFor={`${id}-note`}>
          Note for the office
        </label>
        <input
          className="field"
          id={`${id}-note`}
          value={note}
          maxLength={500}
          placeholder="Free again from 2:30 PM"
          onChange={(event) => setNote(event.target.value)}
        />
        {error && <Notice tone="error">{error}</Notice>}
        <p className="muted" style={{ fontSize: 13 }}>
          The job leaves your list and shows on the office dashboard as needing
          a new booking. The customer hears from the office, not from you.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.job(jobId)}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Keep job
        </Button>
        <Button
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
          disabled={busy}
          onClick={() => void tell()}
        >
          {busy ? "Sending" : "Tell the office"}
        </Button>
      </footer>
    </>
  );
}
