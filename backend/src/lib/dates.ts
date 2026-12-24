/*
 * Calendar dates are plain text, "2026-12-23". Moments are Date objects in
 * UTC. The company's time zone turns one into the other, never the zone of the
 * server.
 */
export type DateString = string;

const DAY_MS = 24 * 60 * 60 * 1000;

const toUtcDay = (date: DateString) => Date.parse(`${date}T00:00:00Z`);

/** The calendar date of a moment, where the company is. */
export function localDate(moment: Date, timeZone: string): DateString {
  // Canada writes dates as 2026-12-23.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
}

/** The clock time of a moment, where the company is: "13:30". */
export function localTime(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(moment);
}

/** The moment of a date and clock time in the company's zone. */
export function zonedMoment(
  date: DateString,
  time: string,
  timeZone: string,
): Date {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let guess = wanted;
  // The second round is for guesses on the other side of a clock change.
  for (let round = 0; round < 2; round++) {
    const at = new Date(guess);
    const shown = Date.parse(
      `${localDate(at, timeZone)}T${localTime(at, timeZone)}:00Z`,
    );
    guess += wanted - shown;
  }
  return new Date(guess);
}

/** Midnight at the start of a date in the company's zone. */
export const startOfDay = (date: DateString, timeZone: string) =>
  zonedMoment(date, "00:00", timeZone);

export function addDays(date: DateString, days: number): DateString {
  return new Date(toUtcDay(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from one date to another. Negative when "to" is earlier. */
export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((toUtcDay(to) - toUtcDay(from)) / DAY_MS);
}

/** The same day some months later, or the last day when the month is short. */
export function addMonths(date: DateString, months: number): DateString {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** 1 for Monday to 7 for Sunday. */
export const weekday = (date: DateString) =>
  new Date(toUtcDay(date)).getUTCDay() || 7;

/** "23 Dec 2026", as the design writes dates. */
export function dateLabel(date: DateString): string {
  return new Date(toUtcDay(date))
    .toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    .replace("Sept", "Sep");
}

/** "10:30 AM" where the company is. */
export function timeLabel(moment: Date, timeZone: string): string {
  return moment
    .toLocaleTimeString("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    })
    .replace(/\s/g, " ");
}
