import {
  addDays,
  addMonths,
  daysBetween,
  monthOf,
  monthRange,
  weekday,
  type DateString,
} from "../../lib/dates.ts";

/*
 * The days a figure covers. A range runs from its first day up to the day
 * after its last, so ranges that follow each other never share a day.
 */

export type DayRange = { from: DateString; to: DateString };

export const PERIODS = ["today", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];

/** Monday of the week a date is in. */
export const mondayOf = (date: DateString) => addDays(date, 1 - weekday(date));

/** Today, this week from Monday, or this calendar month. */
export function periodRange(period: Period, today: DateString): DayRange {
  if (period === "today") return { from: today, to: addDays(today, 1) };
  if (period === "week") {
    const from = mondayOf(today);
    return { from, to: addDays(from, 7) };
  }
  return monthRange(monthOf(today));
}

/** How a report chart groups its days: the range decides. */
export type BucketSize = "day" | "week" | "month" | "year";

export type Bucket = DayRange & { size: BucketSize };

/**
 * The columns of a chart over a range: days for a month or less, weeks from
 * Monday up to half a year, months up to three years, then years. The first
 * and last columns are cut to the range.
 */
export function bucketsOf(range: DayRange): Bucket[] {
  const days = daysBetween(range.from, range.to);
  const size: BucketSize =
    days <= 31 ? "day" : days <= 183 ? "week" : days <= 1096 ? "month" : "year";
  const startOf = (date: DateString): DateString => {
    if (size === "day") return date;
    if (size === "week") return mondayOf(date);
    if (size === "month") return `${monthOf(date)}-01`;
    return `${date.slice(0, 4)}-01-01`;
  };
  const after = (start: DateString): DateString => {
    if (size === "day") return addDays(start, 1);
    if (size === "week") return addDays(start, 7);
    return addMonths(start, size === "month" ? 1 : 12);
  };
  const buckets: Bucket[] = [];
  let start = startOf(range.from);
  while (start < range.to) {
    const end = after(start);
    buckets.push({
      from: start < range.from ? range.from : start,
      to: end > range.to ? range.to : end,
      size,
    });
    start = end;
  }
  return buckets;
}

/** The column a date falls in. */
export function bucketIndex(buckets: readonly Bucket[], date: DateString) {
  return buckets.findIndex((bucket) => bucket.from <= date && date < bucket.to);
}
