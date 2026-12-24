import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * The day view of the dispatch board: one lane per technician, one column per
 * half hour. The hours come from the API, so the board and the suggestions
 * agree.
 */
export type BoardHours = {
  startHour: number;
  endHour: number;
  slotMinutes: number;
};

export const DEFAULT_HOURS: BoardHours = {
  startHour: 7,
  endHour: 17,
  slotMinutes: 30,
};

/** Column 1 holds the technician; time starts in column 2. */
const FIRST_TIME_COLUMN = 2;

const slotsPerHour = (hours: BoardHours) => 60 / hours.slotMinutes;

export function Board({
  hours = DEFAULT_HOURS,
  children,
}: {
  hours?: BoardHours;
  children: ReactNode;
}) {
  const slots = (hours.endHour - hours.startHour) * slotsPerHour(hours);
  return (
    <div className="board" style={{ "--board-slots": slots } as CSSProperties}>
      {children}
    </div>
  );
}

/** Header row: "7 AM, 8, 9 ... 12 PM, 1 ...". */
export function BoardHead({ hours = DEFAULT_HOURS }: { hours?: BoardHours }) {
  const list = Array.from(
    { length: hours.endHour - hours.startHour },
    (_, index) => hours.startHour + index,
  );
  return (
    <div className="board__row board__row--head">
      <div />
      {list.map((hour) => (
        <div
          key={hour}
          className="label board__hour"
          style={{ gridColumn: `span ${slotsPerHour(hours)}` }}
        >
          {hourLabel(hour, hours)}
        </div>
      ))}
    </div>
  );
}

function hourLabel(hour: number, hours: BoardHours): string {
  const twelveHour = hour % 12 || 12;
  if (hour === hours.startHour) {
    return `${twelveHour} ${hour < 12 ? "AM" : "PM"}`;
  }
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
  hours?: BoardHours;
  /** Opens the job or load. */
  href?: string;
  /** Does something on the page instead. */
  onClick?: () => void;
  "aria-label"?: string;
  children: ReactNode;
};

/** A booking on the board, or a job waiting in the "To schedule" list. */
export function BookingBlock({
  tone = "green",
  start,
  minutes = 60,
  hours = DEFAULT_HOURS,
  href,
  onClick,
  children,
  ...rest
}: BookingBlockProps) {
  const classes = cx("booking", tone !== "green" && `booking--${tone}`);
  const style = start
    ? { gridColumn: gridColumnFor(start, minutes, hours) }
    : undefined;

  if (href) {
    return (
      <Link
        href={href}
        className={classes}
        style={style}
        aria-label={rest["aria-label"]}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      style={style}
      onClick={onClick}
      aria-label={rest["aria-label"]}
    >
      {children}
    </button>
  );
}

function gridColumnFor(
  start: string,
  minutes: number,
  hours: BoardHours,
): string {
  const [startHours = 0, mins = 0] = start.split(":").map(Number);
  const offset = (startHours - hours.startHour) * 60 + mins;
  const slot = Math.max(0, Math.floor(offset / hours.slotMinutes));
  const total = (hours.endHour - hours.startHour) * slotsPerHour(hours);
  const span = Math.min(
    total - slot,
    Math.max(1, Math.round(minutes / hours.slotMinutes)),
  );
  return `${FIRST_TIME_COLUMN + slot} / span ${span}`;
}
