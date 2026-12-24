/* How numbers, dates and phone numbers read on every page. */

/** 39500 is "$395.00". */
export function money(cents: number): string {
  const amount = (Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${cents < 0 ? "-" : ""}$${amount}`;
}

/** 39500 is "$395": for big numbers and yearly values. */
export const wholeMoney = (cents: number) =>
  `$${Math.round(cents / 100).toLocaleString("en-US")}`;

export const number = (value: number) => value.toLocaleString("en-US");

/** 1 location, 3 locations */
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${number(count)} ${count === 1 ? one : many}`;

type Parts = Intl.DateTimeFormatOptions;
const parts = (moment: Date, options: Parts) =>
  new Intl.DateTimeFormat("en-GB", options)
    .format(moment)
    .replace("Sept", "Sep");

/** "2026-12-23" is "23 Dec 2026". */
export const date = (day: string, options: Parts = {}) =>
  parts(new Date(`${day}T00:00:00Z`), {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
  });

/** The calendar date of a moment where the company is: "2026-12-23". */
export const localDay = (moment: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(moment));

/** "10:30 AM" where the company is. */
export const time = (moment: string | Date, timeZone: string) =>
  new Date(moment)
    .toLocaleTimeString("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    })
    .replace(/\s/g, " ");

/** "23 Dec, 10:30 AM" where the company is. */
export const dateTime = (moment: string | Date, timeZone: string) =>
  `${date(localDay(moment, timeZone), { year: undefined })}, ${time(moment, timeZone)}`;

/** "Wednesday 23 December" in the company's time zone. */
export function longDate(moment: Date, timeZone: string): string {
  const day = localDay(moment, timeZone);
  return parts(new Date(`${day}T00:00:00Z`), {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).replace(",", "");
}

/** "Luis Ramos" is greeted as "Luis". */
export const firstName = (name: string) => name.split(" ")[0] ?? name;
