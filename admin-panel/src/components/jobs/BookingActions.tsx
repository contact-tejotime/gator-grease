"use client";

import { useState } from "react";
import { BookingDialog } from "@/components/dispatch/BookingDialog";
import { Button, Notice } from "@/components/ui";
import type { JobRecord } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { addDays, type Board } from "@/lib/scheduling";
import { load } from "@/lib/send";

/** Book, move or cancel the visit of a job, from the job card. */
export function BookingActions({ record }: { record: JobRecord }) {
  const { job, booking, handBack } = record;
  const [board, setBoard] = useState<Board | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live =
    booking &&
    (booking.status === "scheduled" ||
      booking.status === "on_my_way" ||
      booking.status === "on_site");

  async function change() {
    if (!booking) return;
    setBusy(true);
    setError(null);
    const answer = await load<Board>(
      `/dispatch?from=${booking.date}&to=${addDays(booking.date, 1)}`,
    );
    setBusy(false);
    if (!answer) {
      setError("The board did not load. Try again.");
      return;
    }
    setBoard(answer);
  }

  if (handBack && job.status === "work_order") {
    return (
      <div className="row">
        <Button href={routes.handedBack(job.id)}>Decide what happens</Button>
        <Button variant="secondary" href={routes.bookJob(job.id)}>
          Book on the board
        </Button>
      </div>
    );
  }
  if (!live) {
    if (job.status !== "work_order") return null;
    return <Button href={routes.bookJob(job.id)}>Book on the board</Button>;
  }
  return (
    <div className="stack gap-8">
      <div className="row">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void change()}
        >
          {booking.status === "scheduled"
            ? "Change the booking"
            : "See the booking"}
        </Button>
        <Button variant="secondary" href={routes.dispatchAt(booking.date)}>
          Show on the board
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {board && (
        <BookingDialog
          booking={booking}
          board={board}
          onClose={() => setBoard(null)}
        />
      )}
    </div>
  );
}
