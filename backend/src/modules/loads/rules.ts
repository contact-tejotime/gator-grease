import { addDays, daysBetween, type DateString } from "../../lib/dates.ts";

/* Rules of truck loads and manifests, without the database. */

/** "L-0042" */
export const loadLabel = (number: number) =>
  `L-${String(number).padStart(4, "0")}`;

/** "M-1024" */
export const manifestLabel = (number: number) => `M-${number}`;

export type ManifestRule = {
  state: string;
  form: string;
  days: number;
  countedFrom: "disposal" | "removal";
  yearsKept: number;
};

/**
 * Florida: DEP Form 62-705.300(3) and s. 403.0741(3), F.S. The hauler sends
 * the completed manifest within 30 days after the date of disposal, and keeps
 * a copy for one year.
 */
export const FLORIDA_RULE: ManifestRule = {
  state: "FL",
  form: "DEP Form 62-705.300(3), Grease Waste Service Manifest",
  days: 30,
  countedFrom: "disposal",
  yearsKept: 1,
};

/**
 * The day a manifest must be sent by. Counted from the disposal, it waits for
 * the disposal: M-1033 is still on the truck, so it has no deadline yet.
 */
export function dueOnOf(
  rule: Pick<ManifestRule, "days" | "countedFrom">,
  dates: { removedOn: DateString; disposedOn: DateString | null },
): DateString | null {
  const from =
    rule.countedFrom === "removal" ? dates.removedOn : dates.disposedOn;
  return from ? addDays(from, rule.days) : null;
}

/**
 * Days left to send. Removed 2 Dec, disposed 4 Dec, and today is 23 Dec:
 * 30 days run to 3 Jan, so 11 are left. Negative when it is late.
 */
export const daysLeftOf = (dueOn: DateString, today: DateString): number =>
  daysBetween(today, dueOn);

/** Collected minus received: 980 collected, 940 received is 40. */
export const gallonGap = (collected: number, received: number | null) =>
  received === null ? null : collected - received;

/** "40 gallons less than collected", for the office and the phone. */
export function gapWords(gap: number): string {
  const amount = `${Math.abs(gap).toLocaleString("en-US")} gallon${Math.abs(gap) === 1 ? "" : "s"}`;
  return gap > 0
    ? `${amount} less than collected`
    : `${amount} more than collected`;
}

/** Until when the sent manifest is kept. */
export function keepUntilOf(
  sentOn: DateString,
  rule: Pick<ManifestRule, "yearsKept">,
): DateString {
  const [year, rest] = [Number(sentOn.slice(0, 4)), sentOn.slice(4)];
  const kept = `${year + rule.yearsKept}${rest}`;
  // 29 February has no twin in most years.
  return kept.endsWith("-02-29") ? `${year + rule.yearsKept}-03-01` : kept;
}
