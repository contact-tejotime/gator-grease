import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";
import timezone from "dayjs/plugin/timezone.js";

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Campaign batches: cutting leads into batches, and the dates and times they go (docs/mailcrm.md
 * §5A.7). Pure: no database, no settings, and every function that needs the time takes `now`.
 *
 * Times are a local calendar date and a time of day, so 10:00 stays 10:00 across a daylight-saving
 * change.
 */

/**
 * The sizes of the batches `total` leads split into: full batches of `size`, then the rest.
 * 1,100 at 200 → [200, 200, 200, 200, 200, 100]. No leads → no batches.
 */
export function splitBatches(total: number, size: number): number[] {
  if (!Number.isInteger(size) || size < 1)
    throw new RangeError(
      "The batch size must be a whole number of at least 1.",
    );
  const n = Math.max(0, Math.floor(total));
  const out: number[] = [];
  for (let left = n; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
}

/** When a batch goes: a local calendar date ('YYYY-MM-DD') and time ('HH:MM') in the campaign's zone. */
export interface BatchSlot {
  date: string;
  time: string;
}

/** A batch's entry in a schedule: its slot, or null = Manual ("Send now"). */
export type ScheduleEntry = BatchSlot | null;

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A time of day as minutes after local midnight: 'HH:MM' or Postgres' 'HH:MM:SS'. */
export function sendTimeMinutes(sendTime: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(sendTime.trim());
  if (!m) throw new RangeError(`Not a time: ${sendTime}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new RangeError(`Not a time: ${sendTime}`);
  return h * 60 + min;
}

/** 'HH:MM' from a time ('HH:MM' or 'HH:MM:SS'). */
export function sendTimeLabel(sendTime: string): string {
  const mins = sendTimeMinutes(sendTime);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** Is this a real calendar date written 'YYYY-MM-DD'? 2026-02-30 is not. */
export function isCalendarDate(value: string): boolean {
  const m = YMD.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return (
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() === Number(m[2]) - 1 &&
    d.getUTCDate() === Number(m[3])
  );
}

/** 'YYYY-MM-DD' plus `n` calendar days. No clock, so no daylight saving. */
export function addDays(date: string, n: number): string {
  const m = YMD.exec(date);
  if (!m) throw new RangeError(`Not a date: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n))
    .toISOString()
    .slice(0, 10);
}

/** The local calendar date ('YYYY-MM-DD') and minutes after local midnight of an instant. */
export function localClock(
  now: Date,
  tz: string,
): { date: string; minutes: number } {
  const d = dayjs(now).tz(tz);
  return { date: d.format("YYYY-MM-DD"), minutes: d.hour() * 60 + d.minute() };
}

/** A local date and time in `tz` as an instant. */
export function localToInstant(slot: BatchSlot, tz: string): Date {
  return dayjs.tz(`${slot.date} ${sendTimeLabel(slot.time)}`, tz).toDate();
}

/** An instant as a local date and time in `tz`: what the edit inputs show. */
export function instantToLocal(at: Date, tz: string): BatchSlot {
  const d = dayjs(at).tz(tz);
  return { date: d.format("YYYY-MM-DD"), time: d.format("HH:mm") };
}
