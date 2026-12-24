import {
  addDays,
  addMonths,
  daysBetween,
  type DateString,
} from "../../lib/dates.ts";
import type { Frequency } from "../jobs/words.ts";

/* The rules of a maintenance contract, as small functions without a database. */

/** A flexible visit shows as due this many days ahead. */
export const VISIT_DUE_LEAD_DAYS = 14;
/** A renewal shows on the contracts page this many days ahead. */
export const RENEWAL_LEAD_DAYS = 60;
/** How far ahead a fixed-date contract books its visits. */
export const BOOK_AHEAD_DAYS = 35;

const STEP: Record<Frequency, { days?: number; months?: number }> = {
  weekly: { days: 7 },
  every_2_weeks: { days: 14 },
  monthly: { months: 1 },
  every_2_months: { months: 2 },
  every_3_months: { months: 3 },
};

/**
 * The date the next visit is due. Every 3 months from 23 Dec 2026 is 23 Mar
 * 2027, then 23 Jun and 23 Sep, as on the contracts screen. A day the month
 * does not have becomes its last day: 30 Nov plus 3 months is 28 Feb.
 */
export function nextDueDate(
  from: DateString,
  frequency: Frequency,
): DateString {
  const step = STEP[frequency];
  return step.months
    ? addMonths(from, step.months)
    : addDays(from, step.days ?? 0);
}

/** The next visits from a start date: the start itself, then one per step. */
export function visitDates(
  start: DateString,
  frequency: Frequency,
  options: { count?: number; until?: DateString | null } = {},
): DateString[] {
  const dates: DateString[] = [];
  const count = options.count ?? 3;
  let next = start;
  while (dates.length < count) {
    if (options.until && next > options.until) break;
    dates.push(next);
    next = nextDueDate(next, frequency);
  }
  return dates;
}

/** Whether a flexible visit belongs on the due list: within 14 days, or late. */
export const isVisitDue = (dueOn: DateString, today: DateString) =>
  daysBetween(today, dueOn) <= VISIT_DUE_LEAD_DAYS;

/** Visits in a year: 52, 26, 12, 6 or 4. */
export const visitsPerYear = (frequency: Frequency): number =>
  ({
    weekly: 52,
    every_2_weeks: 26,
    monthly: 12,
    every_2_months: 6,
    every_3_months: 4,
  })[frequency];

export type ContractStatus =
  | "not_signed"
  | "active"
  | "renewal_due"
  | "missed_service"
  | "cancel_requested"
  | "ended";

/**
 * The one word on the contracts list. Ended and a cancellation request come
 * first; then a visit that is late; then a renewal within 60 days.
 */
export function contractStatus(
  contract: {
    signedOn: DateString | null;
    nextVisitOn: DateString;
    renewsOn: DateString;
    endedAt: Date | null;
    cancelRequestedAt: Date | null;
  },
  today: DateString,
  /** A visit is booked or under way, so a late date is not a missed one. */
  hasLiveVisit: boolean,
): ContractStatus {
  if (contract.endedAt) return "ended";
  if (contract.cancelRequestedAt) return "cancel_requested";
  if (!hasLiveVisit && contract.nextVisitOn < today) return "missed_service";
  if (daysBetween(today, contract.renewsOn) <= RENEWAL_LEAD_DAYS) {
    return "renewal_due";
  }
  return contract.signedOn ? "active" : "not_signed";
}

/** The price after a yearly increase, rounded to the cent. 4% of $395 is $410.80. */
export const increasedPrice = (cents: number, percent: number) =>
  Math.round(cents * (1 + percent / 100));
