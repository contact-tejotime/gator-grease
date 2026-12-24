"use client";

import { useState } from "react";
import { Button, CheckRow, Notice } from "@/components/ui";
import { time } from "@/lib/format";
import { routes } from "@/lib/routes";
import { clockIn, clockLabel, techPath, type TechJob } from "@/lib/scheduling";
import { useAction } from "@/lib/useAction";

const LATER = [
  "Before photos",
  "Measurements and gallons",
  "Cleaning checklist",
  "After photos",
  "Customer signature",
];

/** Every minute from 5 to 90 minutes ahead, in steps of 5. */
const AHEAD = Array.from({ length: 18 }, (_, index) => (index + 1) * 5);

/**
 * The steps of a visit. On my way and Start job work here; the service
 * report steps open with the next module.
 */
export function JobSteps({ view }: { view: TechJob }) {
  const { job, booking, timeZone } = view;
  const { run, busy, error, clearError } = useAction();
  const [picking, setPicking] = useState(false);
  const [minutes, setMinutes] = useState(20);
  const [told, setTold] = useState<string | null>(null);
  if (!booking) return null;
  const status = booking.status;
  const onWay = status === "on_my_way";
  const onSite = status === "on_site" || status === "done";
  const open = status === "scheduled" || onWay;
  const canHandBack = status === "scheduled" || status === "on_my_way";

  async function sayOnMyWay() {
    const ok = await run<{ arrivesAt: string }>(
      "POST",
      `${techPath(job.id)}/on-my-way`,
      { arrivesAt: clockIn(minutes, timeZone) },
      ({ arrivesAt }) =>
        setTold(
          `The customer knows you arrive about ${time(arrivesAt, timeZone)}.`,
        ),
    );
    if (ok) setPicking(false);
  }

  return (
    <>
      <span className="label">Steps</span>
      {error && <Notice tone="error">{error.message}</Notice>}
      {told && <Notice tone="success">{told}</Notice>}
      <CheckRow
        checked={onWay || onSite}
        current={status === "scheduled"}
        interactive={status === "scheduled" || onWay}
        onClick={() => {
          clearError();
          setPicking((value) => !value);
        }}
      >
        <span className="grow">
          <span className="fw-semibold">On my way</span>
          {booking.arrivesAt && (
            <span className="subline">
              Told the customer: about {time(booking.arrivesAt, timeZone)}
              {onWay && ". Tap to change"}
            </span>
          )}
        </span>
      </CheckRow>
      {picking && open && (
        <div className="card stack gap-6">
          <label className="label" htmlFor="arrives">
            I arrive in
          </label>
          <select
            id="arrives"
            className="field"
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
          >
            {AHEAD.map((ahead) => (
              <option key={ahead} value={ahead}>
                {ahead} minutes, about {clockLabel(clockIn(ahead, timeZone))}
              </option>
            ))}
          </select>
          <Button block disabled={busy} onClick={() => void sayOnMyWay()}>
            {busy ? "Sending" : "Send: on my way"}
          </Button>
          <span className="muted" style={{ fontSize: 13 }}>
            The customer gets a text and an email with the arrival time.
          </span>
        </div>
      )}
      <CheckRow
        checked={onSite}
        current={onWay}
        interactive={open}
        onClick={() => {
          clearError();
          void run("POST", `${techPath(job.id)}/start`);
        }}
      >
        <span className="fw-semibold">Start job</span>
      </CheckRow>
      {LATER.map((label, index) => (
        <CheckRow
          key={label}
          checked={false}
          current={onSite && index === 0 && status !== "done"}
        >
          <span className="fw-semibold">{label}</span>
        </CheckRow>
      ))}
      <p className="muted">
        {onSite
          ? "The service report opens here with the next update."
          : "Tap On my way when you leave, and Start job when you are on site."}
      </p>
      {canHandBack && (
        <Button variant="secondary" href={routes.tech.handBack(job.id)} block>
          Cannot do this job
        </Button>
      )}
    </>
  );
}
