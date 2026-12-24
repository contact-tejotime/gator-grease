"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  CheckField,
  Grid,
  Notice,
  SelectField,
  TextField,
} from "@/components/ui";
import { date, number } from "@/lib/format";
import { routes } from "@/lib/routes";
import {
  boardTimes,
  clockLabel,
  type Board,
  type HandBackView,
  type Suggestion,
} from "@/lib/scheduling";
import { send } from "@/lib/send";

type Decision = "reschedule" | "reassign";

/** Option 1: the same technician, later. Option 2: someone else. */
export function HandBackDecision({
  view,
  board,
}: {
  view: HandBackView;
  board: Board;
}) {
  const router = useRouter();
  const { job, handBack, options, staff } = view;
  const own = options.filter(
    (option) => option.technicianId === handBack.technicianId,
  );
  const others = options.filter(
    (option) => option.technicianId !== handBack.technicianId,
  );
  const otherStaff = staff.filter(
    (person) => person.id !== handBack.technicianId,
  );
  const [decision, setDecision] = useState<Decision>(
    own.length > 0 || others.length === 0 ? "reschedule" : "reassign",
  );
  const [choice, setChoice] = useState<string>("0");
  const [technicianId, setTechnicianId] = useState(otherStaff[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const times = boardTimes(board.board);
  const pick = decision === "reschedule" ? own : others;

  async function decide(form: FormData) {
    setBusy(true);
    setError(null);
    setFields({});
    const chosen: Suggestion | undefined =
      choice === "custom" ? undefined : pick[Number(choice)];
    const day = chosen?.date ?? String(form.get("date") ?? "");
    const time = chosen?.time ?? String(form.get("time") ?? "");
    const body =
      decision === "reschedule"
        ? { date: day, time }
        : {
            technicianId: chosen?.technicianId ?? technicianId,
            truckId:
              chosen?.truckId ?? (String(form.get("truckId") ?? "") || null),
            date: day,
            time,
          };
    const result = await send<{ booking: { date: string } }>(
      "POST",
      `/hand-backs/${job.id}/${decision}`,
      body,
    );
    if (!result.ok) {
      setBusy(false);
      setFields(result.error.fields);
      setError(
        choice === "custom"
          ? result.error.message
          : Object.values(result.error.fields).join(" ") ||
              result.error.message,
      );
      return;
    }
    router.push(routes.dispatchAt(result.data.booking.date));
  }

  const chooser = (list: Suggestion[], withWho: boolean) => (
    <>
      {list.map((option, index) => (
        <CheckField
          key={`${option.technicianId}-${option.date}-${option.time}`}
          radio
          name="choice"
          value={String(index)}
          checked={choice === String(index)}
          onChange={() => setChoice(String(index))}
        >
          <b>
            {date(option.date, { year: undefined })}, {clockLabel(option.time)}
          </b>
          <span className="subline">
            {withWho && `${option.technician}. `}
            {option.reason}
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
    </>
  );

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void decide(new FormData(event.currentTarget));
      }}
    >
      <Grid min={300} align="start">
        <div
          className={`card stack${decision === "reschedule" ? " card--chosen" : ""}`}
        >
          <CheckField
            radio
            name="decision"
            value="reschedule"
            checked={decision === "reschedule"}
            onChange={() => {
              setDecision("reschedule");
              setChoice(own.length > 0 ? "0" : "custom");
            }}
          >
            <b className="text-md">
              Option 1: another time with {handBack.technician}
            </b>
          </CheckField>
          {decision === "reschedule" && (
            <div className="stack">
              {own.length === 0 && (
                <p className="muted">
                  No free half hour for {handBack.technician} in the next days.
                  Type a time.
                </p>
              )}
              {chooser(own, false)}
            </div>
          )}
        </div>
        <div
          className={`card stack${decision === "reassign" ? " card--chosen" : ""}`}
        >
          <CheckField
            radio
            name="decision"
            value="reassign"
            checked={decision === "reassign"}
            disabled={otherStaff.length === 0}
            onChange={() => {
              setDecision("reassign");
              setChoice(others.length > 0 ? "0" : "custom");
            }}
          >
            <b className="text-md">Option 2: another technician</b>
            {otherStaff.length === 0 && (
              <span className="subline">There is no other technician.</span>
            )}
          </CheckField>
          {decision === "reassign" && (
            <div className="stack">{chooser(others, true)}</div>
          )}
        </div>
      </Grid>
      {choice === "custom" && (
        <div className="card stack">
          <h2>The time you choose</h2>
          <Grid min={160} gap={12}>
            {decision === "reassign" && (
              <>
                <SelectField
                  label="Technician"
                  name="technicianId"
                  value={technicianId}
                  error={fields.technicianId}
                  onChange={(event) => setTechnicianId(event.target.value)}
                >
                  {otherStaff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Truck"
                  name="truckId"
                  key={technicianId}
                  defaultValue={
                    otherStaff.find((person) => person.id === technicianId)
                      ?.truckId ?? ""
                  }
                  error={fields.truckId}
                >
                  <option value="">No truck</option>
                  {board.trucks.map((truck) => (
                    <option key={truck.id} value={truck.id}>
                      {truck.name}, {number(truck.capacityGallons)} gal
                    </option>
                  ))}
                </SelectField>
              </>
            )}
            <TextField
              label="Date"
              name="date"
              type="date"
              defaultValue={board.today}
              error={fields.date}
            />
            <SelectField
              label="Time"
              name="time"
              defaultValue="08:00"
              error={fields.time}
            >
              {times.map((time) => (
                <option key={time} value={time}>
                  {clockLabel(time)}
                </option>
              ))}
            </SelectField>
          </Grid>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="row">
        <Button type="submit" disabled={busy}>
          {busy
            ? "Saving"
            : decision === "reschedule"
              ? `Book with ${handBack.technician}`
              : "Give to this technician"}
        </Button>
        <Button variant="secondary" href={routes.dispatch}>
          Not now
        </Button>
        <span className="muted">
          The customer and the technician get the new time by text and email.
        </span>
      </div>
    </form>
  );
}
