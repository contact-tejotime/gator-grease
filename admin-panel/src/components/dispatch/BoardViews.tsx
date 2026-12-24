"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Board,
  BoardHead,
  BoardLane,
  BoardLaneHeader,
  BookingBlock,
} from "@/components/office/DispatchBoard";
import { Avatar, Pill, ProgressBar } from "@/components/ui";
import { date, number, time } from "@/lib/format";
import { routes } from "@/lib/routes";
import {
  clockLabel,
  datesBetween,
  KIND_LABELS,
  toneOf,
  weekday,
  type Board as BoardData,
  type Booking,
} from "@/lib/scheduling";
import { BookingDialog } from "./BookingDialog";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** What a block says on the board. */
function blockWords(booking: Booking, timeZone: string) {
  const title =
    booking.kind === "visit"
      ? booking.location
      : booking.note || KIND_LABELS[booking.kind];
  const from = time(booking.startsAt, timeZone);
  const to = time(booking.endsAt, timeZone);
  const when = booking.durationMinutes === 60 ? from : `${from} to ${to}`;
  const state =
    booking.kind !== "visit"
      ? KIND_LABELS[booking.kind]
      : booking.status === "done"
        ? `${number(booking.estimatedGallons)} gal, done`
        : booking.status === "on_site"
          ? "On site"
          : booking.status === "on_my_way"
            ? "On the way"
            : booking.status === "handed_back"
              ? "Handed back"
              : booking.category === "emergency"
                ? "Emergency"
                : `Est. ${number(booking.estimatedGallons)} gal`;
  return { title, when, state };
}

/** The lanes of one day. */
export function DayBoard({ board }: { board: BoardData }) {
  const [open, setOpen] = useState<Booking | null>(null);
  const live = board.bookings.filter((item) => item.status !== "cancelled");
  // Technicians first, then anyone else who has a booking that day.
  const lanes = board.staff.filter(
    (person) =>
      person.technician || live.some((item) => item.technicianId === person.id),
  );
  return (
    <>
      <div className="table-scroll">
        <Board hours={board.board}>
          <BoardHead hours={board.board} />
          {lanes.map((person) => {
            const truck = board.trucks.find(
              (item) => item.id === person.truckId,
            );
            const used = truck
              ? truck.onBoardGallons + truck.plannedGallons
              : 0;
            return (
              <BoardLane key={person.id}>
                <BoardLaneHeader>
                  <div className="person">
                    <Avatar tone={person.technician ? "green" : "dark"}>
                      {person.initials}
                    </Avatar>
                    <div>
                      <b>{person.name}</b>
                      <span className="subline">
                        {truck
                          ? `${truck.name} · ${number(truck.capacityGallons)} gal`
                          : "No truck"}
                      </span>
                    </div>
                  </div>
                  {truck ? (
                    <>
                      <ProgressBar
                        value={(used / truck.capacityGallons) * 100}
                      />
                      <span className="subline">
                        {number(used)} of {number(truck.capacityGallons)} gal
                        planned
                      </span>
                    </>
                  ) : (
                    <span className="subline">
                      {person.technician ? "Set a truck in Settings" : "Office"}
                    </span>
                  )}
                </BoardLaneHeader>
                {live
                  .filter((item) => item.technicianId === person.id)
                  .map((item) => {
                    const words = blockWords(item, board.timeZone);
                    return (
                      <BookingBlock
                        key={item.id}
                        tone={toneOf(item)}
                        start={item.time}
                        minutes={item.durationMinutes}
                        hours={board.board}
                        onClick={() => setOpen(item)}
                        aria-label={`${words.title}, ${words.when}, ${words.state}`}
                      >
                        <b>{words.title}</b>
                        <span>{words.when}</span>
                        <span>{words.state}</span>
                      </BookingBlock>
                    );
                  })}
              </BoardLane>
            );
          })}
        </Board>
      </div>
      {board.closedDays.includes(board.from) && (
        <p className="muted" style={{ padding: "0 18px 12px" }}>
          The company is closed this day.
        </p>
      )}
      {lanes.length === 0 && (
        <p className="muted" style={{ padding: 18 }}>
          No technicians yet. Invite one in Settings.
        </p>
      )}
      {open && (
        <BookingDialog
          booking={open}
          board={board}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** Several days side by side: one column per day, one row per technician. */
export function AgendaView({ board }: { board: BoardData }) {
  const [open, setOpen] = useState<Booking | null>(null);
  const days = datesBetween(board.from, board.to);
  const live = board.bookings.filter((item) => item.status !== "cancelled");
  const lanes = board.staff.filter(
    (person) =>
      person.technician || live.some((item) => item.technicianId === person.id),
  );
  return (
    <>
      <div className="table-scroll">
        <table className="table agenda">
          <thead>
            <tr>
              <th scope="col">Technician</th>
              {days.map((day) => (
                <th key={day} scope="col">
                  <Link href={routes.dispatchAt(day)}>
                    {WEEKDAYS[weekday(day) - 1]}{" "}
                    {date(day, { year: undefined })}
                  </Link>
                  {day === board.today && (
                    <>
                      {" "}
                      <Pill tone="blue">Today</Pill>
                    </>
                  )}
                  {board.closedDays.includes(day) && (
                    <>
                      {" "}
                      <Pill tone="neutral">Closed</Pill>
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lanes.map((person) => (
              <tr key={person.id}>
                <th scope="row">{person.name}</th>
                {days.map((day) => (
                  <td key={day}>
                    <div className="stack gap-4">
                      {live
                        .filter(
                          (item) =>
                            item.technicianId === person.id &&
                            item.date === day,
                        )
                        .map((item) => {
                          const words = blockWords(item, board.timeZone);
                          return (
                            <BookingBlock
                              key={item.id}
                              tone={toneOf(item)}
                              onClick={() => setOpen(item)}
                              aria-label={`${words.title}, ${words.when}, ${words.state}`}
                            >
                              <b>{words.title}</b>
                              <span>{clockLabel(item.time)}</span>
                            </BookingBlock>
                          );
                        })}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <BookingDialog
          booking={open}
          board={board}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** The month: how many visits each day has, with the contract visits ahead. */
export function MonthView({
  board,
  month,
  due,
}: {
  board: BoardData;
  month: string;
  due: Record<string, number>;
}) {
  const first = `${month}-01`;
  const days = datesBetween(board.from, board.to);
  const leading = weekday(first) - 1;
  const live = board.bookings.filter((item) => item.status !== "cancelled");
  return (
    <div className="month">
      {WEEKDAYS.map((name) => (
        <div key={name} className="label month__name">
          {name}
        </div>
      ))}
      {Array.from({ length: leading }, (_, index) => (
        <div key={`lead-${index}`} className="month__day month__day--empty" />
      ))}
      {days.map((day) => {
        const booked = live.filter((item) => item.date === day);
        const dueCount = due[day] ?? 0;
        return (
          <Link
            key={day}
            href={routes.dispatchAt(day)}
            className={[
              "month__day",
              day === board.today && "is-today",
              board.closedDays.includes(day) && "is-closed",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <b>{Number(day.slice(8))}</b>
            {booked.length > 0 && (
              <span className="pill pill--green">{booked.length} booked</span>
            )}
            {dueCount > 0 && (
              <span className="pill pill--amber">{dueCount} due</span>
            )}
            {board.closedDays.includes(day) && (
              <span className="muted">Closed</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
