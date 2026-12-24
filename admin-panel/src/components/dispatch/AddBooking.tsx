"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Button,
  CheckField,
  CopyLink,
  Notice,
  SelectField,
  TextField,
} from "@/components/ui";
import { date, number } from "@/lib/format";
import {
  durationLabel,
  JOB_STATUS,
  PREFERRED,
  type JobRecord,
} from "@/lib/jobs";
import { routes } from "@/lib/routes";
import {
  clockLabel,
  type Board,
  type Queue,
  type Suggestion,
} from "@/lib/scheduling";
import { load, send } from "@/lib/send";
import { PlacementFields } from "./BookingDialog";

type Delivery = {
  channel: "email" | "text";
  to: string;
  status: "queued" | "not_configured";
};

type Mode = "book" | "offer" | "queue";
type Done = { text: string; url?: string; href?: string };

/** What was sent, in one line. */
function sentWords(sent: Delivery[]): string {
  const went = sent.filter((item) => item.status === "queued");
  if (went.length === 0) {
    return sent.length === 0
      ? "The customer has no email or mobile on file, so nothing was sent."
      : "Email and texts are switched off, so nothing was sent.";
  }
  return `Sent by ${went.map((item) => item.channel).join(" and ")}.`;
}

/**
 * The panel that books one job: the first free times for each technician,
 * or any time the office types, or a choice of times for the customer.
 */
export function AddBooking({
  record,
  board,
  queues,
}: {
  record: JobRecord;
  board: Board;
  queues: Queue[];
}) {
  const router = useRouter();
  const { job, location, customer } = record;
  const [options, setOptions] = useState<Suggestion[] | null>(null);
  const [mode, setMode] = useState<Mode>("book");
  const [choice, setChoice] = useState<string>("0");
  const [picked, setPicked] = useState<number[]>([0, 1, 2]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Done | null>(null);
  const bookable = job.status === "work_order";

  useEffect(() => {
    if (!bookable) return;
    let stale = false;
    void load<{ options: Suggestion[] }>(
      `/dispatch/suggestions?jobId=${job.id}`,
    ).then((answer) => {
      if (!stale) setOptions(answer?.options ?? []);
    });
    return () => {
      stale = true;
    };
  }, [job.id, bookable]);

  const first =
    board.staff.find((person) => person.technician) ?? board.staff[0];
  const custom = {
    technicianId: first?.id ?? "",
    truckId: first?.truckId ?? null,
    date: board.from,
    time: job.preferredTime === "afternoons" ? "13:00" : "08:00",
    durationMinutes: job.durationMinutes,
  };

  async function book(form: FormData) {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const chosen = choice === "custom" ? null : options?.[Number(choice)];
    const placement = chosen
      ? {
          technicianId: chosen.technicianId,
          truckId: chosen.truckId,
          date: chosen.date,
          time: chosen.time,
        }
      : {
          technicianId: String(form.get("technicianId") ?? ""),
          truckId: String(form.get("truckId") ?? "") || null,
          date: String(form.get("date") ?? ""),
          time: String(form.get("time") ?? ""),
          durationMinutes: Number(form.get("durationMinutes")) || null,
        };
    const result = await send<{
      booking: { date: string; technician: string; time: string };
      sent: Delivery[];
      warning: string | null;
    }>("POST", "/bookings", { jobId: job.id, kind: "visit", ...placement });
    setBusy(false);
    if (!result.ok) {
      setFieldErrors(result.error.fields);
      setError(
        Object.keys(result.error.fields).length > 0 && choice !== "custom"
          ? Object.values(result.error.fields).join(" ")
          : result.error.message,
      );
      return;
    }
    const { booking, sent, warning } = result.data;
    setDone({
      text: `Booked for ${date(booking.date, { year: undefined })}, ${clockLabel(booking.time)} with ${booking.technician}. ${sentWords(sent)}${warning ? ` ${warning}` : ""}`,
      href: routes.dispatchAt(booking.date),
    });
    router.refresh();
  }

  async function offer() {
    setBusy(true);
    setError(null);
    const chosen = picked
      .map((index) => options?.[index])
      .filter((item): item is Suggestion => item !== undefined)
      .map(({ technicianId, truckId, date: day, time }) => ({
        technicianId,
        truckId,
        date: day,
        time,
      }));
    const result = await send<{ url: string; sent: Delivery[] }>(
      "POST",
      `/jobs/${job.id}/time-offers`,
      { options: chosen },
    );
    setBusy(false);
    if (!result.ok) {
      setError(Object.values(result.error.fields)[0] ?? result.error.message);
      return;
    }
    setDone({
      text: `${chosen.length === 1 ? "One time" : `${chosen.length} times`} offered. ${sentWords(result.data.sent)} The job is booked when the customer picks one.`,
      url: result.data.url,
    });
    router.refresh();
  }

  async function queue(form: FormData) {
    setBusy(true);
    setError(null);
    const queueId = String(form.get("queueId") ?? "");
    const holdUntil = String(form.get("holdUntil") ?? "");
    const result = await send("PATCH", `/jobs/${job.id}/queue`, {
      queueId: queueId || null,
      holdUntil: holdUntil || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(Object.values(result.error.fields)[0] ?? result.error.message);
      return;
    }
    setDone({
      text: queueId
        ? `Put in the queue${holdUntil ? ` until ${date(holdUntil)}` : ""}. It stays under To schedule.`
        : "Taken out of the queue.",
    });
    router.refresh();
  }

  return (
    <div className="card stack add-booking">
      <div className="spread">
        <h2>Add booking</h2>
        <Link href={routes.dispatch} aria-label="Close add booking">
          Close
        </Link>
      </div>
      <p>
        <b>{location.name}</b>, job {job.number}. {job.description}.
        <span className="subline">
          {durationLabel(job.durationMinutes)}, about{" "}
          {number(job.estimatedGallons)} gal.
          {job.preferredTime &&
            job.preferredTime !== "any" &&
            ` Customer prefers ${PREFERRED[job.preferredTime].toLowerCase()}.`}{" "}
          <Link href={routes.job(job.id)}>Open the job</Link>
        </span>
      </p>
      {!bookable ? (
        <Notice>
          This job is {JOB_STATUS[job.status].label.toLowerCase()}, so it cannot
          be booked here.
          {job.status === "quote" && " It has to be accepted first."}
        </Notice>
      ) : done ? (
        <div className="stack">
          <Notice tone="success">{done.text}</Notice>
          {done.url && (
            <CopyLink label="Link for the customer" url={done.url} />
          )}
          <div className="row">
            {done.href && (
              <Button variant="secondary" href={done.href}>
                Show on the board
              </Button>
            )}
            <Button variant="secondary" href={routes.job(job.id)}>
              Open the job
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="segmented" role="group" aria-label="What to do">
            {(
              [
                ["book", "Book a time"],
                ["offer", "Let the customer choose"],
                ["queue", "Put in a queue"],
              ] as const
            ).map(([name, label]) => (
              <button
                key={name}
                type="button"
                className={`segmented__option${mode === name ? " is-active" : ""}`}
                aria-pressed={mode === name}
                onClick={() => {
                  setMode(name);
                  setError(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          {options === null ? (
            <p className="muted" role="status">
              Looking for free times
            </p>
          ) : mode === "book" ? (
            <form
              className="stack"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void book(new FormData(event.currentTarget));
              }}
            >
              <span className="label">First free times</span>
              {options.length === 0 && (
                <p className="muted">
                  No free half hour in the next days. Type a time below.
                </p>
              )}
              {options.map((option, index) => (
                <CheckField
                  key={`${option.technicianId}-${option.date}-${option.time}`}
                  radio
                  name="choice"
                  value={String(index)}
                  checked={choice === String(index)}
                  onChange={() => setChoice(String(index))}
                >
                  <b>
                    {date(option.date, { year: undefined })},{" "}
                    {clockLabel(option.time)}
                  </b>
                  <span className="subline">
                    {option.technician}
                    {option.truck && `, ${option.truck}`}. {option.reason}
                  </span>
                </CheckField>
              ))}
              <CheckField
                radio
                name="choice"
                value="custom"
                checked={choice === "custom"}
                onChange={() => setChoice("custom")}
              >
                <b>Another time</b>
              </CheckField>
              {choice === "custom" && (
                <PlacementFields
                  board={board}
                  defaults={custom}
                  errors={fieldErrors}
                />
              )}
              <Button type="submit" disabled={busy || !first} block>
                {busy ? "Saving" : "Save booking"}
              </Button>
              <p className="muted">
                The customer gets the time by email and text. The technician
                gets a text.
              </p>
            </form>
          ) : mode === "offer" ? (
            <div className="stack">
              <span className="label">Times to offer, up to 4</span>
              {options.length === 0 ? (
                <p className="muted">
                  No free times to offer. Book a time by hand instead.
                </p>
              ) : (
                options.map((option, index) => (
                  <CheckField
                    key={`${option.technicianId}-${option.date}-${option.time}`}
                    name="offer"
                    value={String(index)}
                    checked={picked.includes(index)}
                    onChange={(event) =>
                      setPicked((current) =>
                        event.target.checked
                          ? [...current, index].slice(0, 4)
                          : current.filter((item) => item !== index),
                      )
                    }
                  >
                    <b>
                      {date(option.date, { year: undefined })},{" "}
                      {clockLabel(option.time)}
                    </b>
                    <span className="subline">{option.technician}</span>
                  </CheckField>
                ))
              )}
              <Button
                disabled={busy || picked.length === 0 || options.length === 0}
                onClick={() => void offer()}
                block
              >
                {busy ? "Sending" : "Send times to customer"}
              </Button>
              <p className="muted">
                {customer.documentsEmail || customer.billingPhone
                  ? "The customer picks one from a link. Their choice books the job by itself."
                  : "This customer has no email or mobile. You get a link to pass on."}
              </p>
            </div>
          ) : (
            <form
              className="stack"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void queue(new FormData(event.currentTarget));
              }}
            >
              <SelectField
                label="Queue"
                name="queueId"
                defaultValue={job.queueId ?? ""}
                hint={
                  queues.length === 0
                    ? "No queues yet. The owner adds them in Settings."
                    : undefined
                }
              >
                <option value="">No queue</option>
                {queues.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Hold until"
                name="holdUntil"
                type="date"
                defaultValue={job.holdUntil ?? ""}
                hint="Leave empty to keep it in sight."
              />
              <Button type="submit" disabled={busy} block>
                {busy ? "Saving" : "Save"}
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
