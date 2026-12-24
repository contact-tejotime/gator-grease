"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Grid,
  Notice,
  Pill,
  SelectField,
  TextField,
} from "@/components/ui";
import { dateTime, number } from "@/lib/format";
import { durationLabel, DURATIONS } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import {
  boardTimes,
  BOOKING_STATUS,
  clockLabel,
  KIND_LABELS,
  type Board,
  type Booking,
} from "@/lib/scheduling";
import { send } from "@/lib/send";

type BookingDialogProps = {
  booking: Booking;
  board: Pick<Board, "staff" | "trucks" | "board" | "timeZone">;
  onClose: () => void;
};

/** One booking on the board: change its time, truck or technician, or cancel it. */
export function BookingDialog({ booking, board, onClose }: BookingDialogProps) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const status = BOOKING_STATUS[booking.status];
  const fixed = booking.status !== "scheduled";
  const title = booking.location
    ? `${booking.location}, job ${booking.jobNumber}`
    : `${KIND_LABELS[booking.kind]}, ${booking.technician}`;

  async function cancel() {
    setError(null);
    const result = await send("POST", `/bookings/${booking.id}/cancel`, {
      tellCustomer: booking.kind === "visit",
    });
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Dialog title={title} onClose={onClose} wide>
      <div className="row">
        <Pill tone={status.tone}>{status.label}</Pill>
        <span className="muted">
          {dateTime(booking.startsAt, board.timeZone)},{" "}
          {durationLabel(booking.durationMinutes)}
          {booking.kind === "visit" &&
            `, about ${number(booking.estimatedGallons)} gal`}
        </span>
        {booking.jobId && (
          <Link href={routes.job(booking.jobId)}>Open the job</Link>
        )}
      </div>
      {booking.note && <p className="muted">{booking.note}</p>}
      {warning && <Notice>{warning}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {booking.status === "handed_back" && booking.jobId && (
        <Notice>
          {booking.technician} handed this job back.{" "}
          <Link href={routes.handedBack(booking.jobId)}>
            Decide what happens
          </Link>
          .
        </Notice>
      )}
      {fixed ? (
        <p className="muted">
          {booking.status === "done"
            ? "This visit is done."
            : booking.status === "cancelled"
              ? "This booking was cancelled."
              : booking.status === "handed_back"
                ? "It waits for your decision."
                : "The technician is already on the way. Call them to change anything."}
        </p>
      ) : cancelling ? (
        <div className="stack">
          <p>
            Cancel this booking?{" "}
            {booking.kind === "visit"
              ? "The customer gets a message, and the job waits under To schedule."
              : "It disappears from the board."}
          </p>
          <div className="row">
            <Button onClick={() => void cancel()}>Cancel the booking</Button>
            <Button variant="secondary" onClick={() => setCancelling(false)}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <ApiForm<{ warning: string | null }>
          method="PATCH"
          path={`/bookings/${booking.id}`}
          submitLabel="Save"
          body={(form) => ({
            technicianId: form.text("technicianId"),
            truckId: form.text("truckId") || null,
            date: form.text("date"),
            time: form.text("time"),
            durationMinutes: form.number("durationMinutes"),
            ...(booking.kind !== "visit" && { note: form.text("note") }),
          })}
          onSaved={({ warning: text }) => {
            if (text) {
              setWarning(text);
              router.refresh();
              return;
            }
            onClose();
            router.refresh();
          }}
          actions={
            <>
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button variant="quiet" onClick={() => setCancelling(true)}>
                Cancel the booking
              </Button>
            </>
          }
        >
          {(errors) => (
            <PlacementFields
              board={board}
              defaults={booking}
              errors={errors}
              note={booking.kind !== "visit"}
            />
          )}
        </ApiForm>
      )}
    </Dialog>
  );
}

/** Technician, truck, date, time and duration: the same boxes everywhere. */
export function PlacementFields({
  board,
  defaults,
  errors,
  note,
  onTechnician,
}: {
  board: Pick<Board, "staff" | "trucks" | "board">;
  defaults: {
    technicianId: string;
    truckId: string | null;
    date: string;
    time: string;
    durationMinutes: number;
    note?: string | null;
  };
  errors: Record<string, string>;
  note?: boolean;
  onTechnician?: (technicianId: string) => void;
}) {
  const [technicianId, setTechnicianId] = useState(defaults.technicianId);
  const [truckId, setTruckId] = useState(defaults.truckId ?? "");
  const times = boardTimes(board.board);
  if (!times.includes(defaults.time)) times.push(defaults.time);
  times.sort();
  return (
    <>
      <Grid min={160} gap={12}>
        <SelectField
          label="Technician"
          name="technicianId"
          value={technicianId}
          error={errors.technicianId}
          onChange={(event) => {
            const id = event.target.value;
            setTechnicianId(id);
            const person = board.staff.find((item) => item.id === id);
            if (person?.truckId) setTruckId(person.truckId);
            onTechnician?.(id);
          }}
        >
          {board.staff.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Truck"
          name="truckId"
          value={truckId}
          error={errors.truckId}
          onChange={(event) => setTruckId(event.target.value)}
        >
          <option value="">No truck</option>
          {board.trucks.map((truck) => (
            <option key={truck.id} value={truck.id}>
              {truck.name}, {number(truck.capacityGallons)} gal
            </option>
          ))}
        </SelectField>
        <TextField
          label="Date"
          name="date"
          type="date"
          defaultValue={defaults.date}
          error={errors.date}
        />
        <SelectField
          label="Time"
          name="time"
          defaultValue={defaults.time}
          error={errors.time}
        >
          {times.map((time) => (
            <option key={time} value={time}>
              {clockLabel(time)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Duration"
          name="durationMinutes"
          defaultValue={defaults.durationMinutes}
          error={errors.durationMinutes}
        >
          {[...new Set([...DURATIONS, defaults.durationMinutes])]
            .sort((a, b) => a - b)
            .map((minutes) => (
              <option key={minutes} value={minutes}>
                {durationLabel(minutes)}
              </option>
            ))}
        </SelectField>
      </Grid>
      {note && (
        <TextField
          label="Note"
          name="note"
          defaultValue={defaults.note ?? ""}
          autoComplete="off"
          error={errors.note}
        />
      )}
    </>
  );
}
