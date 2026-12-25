"use client";

import { useState } from "react";
import { Button, CheckRow, Notice } from "@/components/ui";
import { time } from "@/lib/format";
import { routes } from "@/lib/routes";
import { clockIn, clockLabel, techPath, type TechJob } from "@/lib/scheduling";
import { useAction } from "@/lib/useAction";
import { TrapSizeCheck } from "./TrapSizeCheck";

/** Every minute from 5 to 90 minutes ahead, in steps of 5. */
const AHEAD = Array.from({ length: 18 }, (_, index) => (index + 1) * 5);

/** The steps of a visit, from On my way to Sign and complete. */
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
      <ReportSteps view={view} />
      {!onSite && (
        <p className="muted">
          Tap On my way when you leave, and Start job when you are on site.
        </p>
      )}
      {onSite && view.traps.some((trap) => trap.capacityEstimated) && (
        <TrapSizeCheck traps={view.traps} />
      )}
      {canHandBack && (
        <Button variant="secondary" href={routes.tech.handBack(job.id)} block>
          Cannot do this job
        </Button>
      )}
    </>
  );
}

/**
 * The service report steps. They open when the job starts; each one goes to
 * its question of the report.
 */
function ReportSteps({ view }: { view: TechJob }) {
  const { job, report } = view;
  if (!report) {
    return (
      <>
        {[
          "Before photos",
          "Service report",
          "After photos",
          "Sign and complete",
        ].map((label) => (
          <CheckRow key={label} checked={false}>
            <span className="fw-semibold">{label}</span>
          </CheckRow>
        ))}
      </>
    );
  }
  const locked = report.status !== "in_progress";
  const steps = [
    {
      label: "Before photos",
      done: report.photos.before > 0 && report.damage.before,
      detail: `${report.photos.before} taken${report.damage.before ? "" : ", damage question open"}`,
      href: routes.tech.report(job.id, report.positions.before),
      shown: report.positions.before !== null,
    },
    {
      label: "Service report",
      done:
        locked || report.next === null || report.next === report.positions.sign,
      detail: `${report.answered} of ${report.total} answered`,
      href: routes.tech.report(job.id, report.next),
      shown: true,
    },
    {
      label: "After photos",
      done: report.photos.after > 0 && report.damage.after,
      detail: `${report.photos.after} taken${report.damage.after ? "" : ", damage question open"}`,
      href: routes.tech.report(job.id, report.positions.after),
      shown: report.positions.after !== null,
    },
    {
      label: "Sign and complete",
      done: locked,
      detail: locked ? "Signed and locked" : "Hauler and customer",
      href: locked ? routes.tech.done(job.id) : routes.tech.sign(job.id),
      shown: true,
    },
  ].filter((step) => step.shown);
  const current = locked ? -1 : steps.findIndex((step) => !step.done);
  return (
    <>
      {steps.map((step, index) => (
        <CheckRow
          key={step.label}
          checked={step.done}
          current={index === current}
          href={step.href}
        >
          <span className="grow">
            <span className="fw-semibold">{step.label}</span>
            <span className="subline">{step.detail}</span>
          </span>
        </CheckRow>
      ))}
      {locked ? (
        <Button href={routes.tech.done(job.id)} block>
          See what was saved
        </Button>
      ) : (
        <Button href={routes.tech.report(job.id, report.next)} block>
          Continue service report
        </Button>
      )}
    </>
  );
}
