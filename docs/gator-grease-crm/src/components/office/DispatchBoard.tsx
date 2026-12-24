import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * The day view of the dispatch board: one lane per technician, one column per
 * half hour. Change the hours here and the grid follows.
 */
export const BOARD = {
  /** First hour shown, 24-hour clock. */
  startHour: 7,
  /** Hour the board ends, 24-hour clock. */
  endHour: 17,
  /** Length of one column in minutes. */
  slotMinutes: 30,
} as const;

const SLOTS_PER_HOUR = 60 / BOARD.slotMinutes;
const SLOT_COUNT = (BOARD.endHour - BOARD.startHour) * SLOTS_PER_HOUR;
/** Column 1 holds the technician; time starts in column 2. */
const FIRST_TIME_COLUMN = 2;

export function Board({ children }: { children: ReactNode }) {
  return (
    <div
      className="board"
      style={{ "--board-slots": SLOT_COUNT } as CSSProperties}
    >
      {children}
    </div>
  );
}

/** Header row: "7 AM, 8, 9 ... 12 PM, 1 ...". */
export function BoardHours() {
  const hours = Array.from(
    { length: BOARD.endHour - BOARD.startHour },
    (_, index) => BOARD.startHour + index,
  );

  return (
    <div className="board__row board__row--head">
      <div />
      {hours.map((hour) => (
        <div
          key={hour}
          className="label board__hour"
          style={{ gridColumn: `span ${SLOTS_PER_HOUR}` }}
        >
          {hourLabel(hour)}
        </div>
      ))}
    </div>
  );
}

function hourLabel(hour: number): string {
  const twelveHour = hour % 12 || 12;
  if (hour === BOARD.startHour)
    return `${twelveHour} ${hour < 12 ? "AM" : "PM"}`;
  if (hour === 12) return "12 PM";
  return String(twelveHour);
}

/** One technician's row. Put a BoardLaneHeader first, then the bookings. */
export function BoardLane({ children }: { children: ReactNode }) {
  return <div className="board__row board__lane">{children}</div>;
}

/** Left cell of a lane: who, which truck, how full it is. */
export function BoardLaneHeader({ children }: { children: ReactNode }) {
  return <div className="stack board__who">{children}</div>;
}

type BookingBlockProps = {
  /**
   * green: scheduled. blue: on site. amber: needs attention.
   * neutral: not a customer visit. open: a free gap the office can fill.
   */
  tone?: "green" | "blue" | "amber" | "neutral" | "open";
  /** Start time on the 24-hour clock, "13:30". Leave out when used in a list. */
  start?: string;
  /** Length in minutes. Defaults to one hour. */
  minutes?: number;
  /** Opens the job or load. Without it the block is an action to wire up. */
  href?: string;
  children: ReactNode;
};

/** A booking on the board, or a job waiting in the "To schedule" list. */
export function BookingBlock({
  tone = "green",
  start,
  minutes = 60,
  href,
  children,
}: BookingBlockProps) {
  const classes = cx("booking", tone !== "green" && `booking--${tone}`);
  const style = start
    ? { gridColumn: gridColumnFor(start, minutes) }
    : undefined;

  if (href) {
    return (
      <Link href={href} className={classes} style={style}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" className={classes} style={style}>
      {children}
    </button>
  );
}

function gridColumnFor(start: string, minutes: number): string {
  const [hours, mins] = start.split(":").map(Number);
  const slot = ((hours - BOARD.startHour) * 60 + mins) / BOARD.slotMinutes;
  const span = Math.max(1, Math.round(minutes / BOARD.slotMinutes));
  return `${FIRST_TIME_COLUMN + slot} / span ${span}`;
}
