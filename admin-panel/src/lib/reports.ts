import { date, number, wholeMoney } from "./format";
import type { PaymentState } from "./invoices";
import { one, type SearchParams } from "./query";

/* The reports: which one, which days, and how their figures read. */

export const REPORTS = {
  revenue: { tab: "Revenue", title: "Revenue by customer" },
  gallons: { tab: "Gallons", title: "Gallons and disposal" },
  technicians: { tab: "Technicians", title: "Technician jobs and hours" },
  receivables: { tab: "Unpaid", title: "Unpaid invoices" },
} as const;
export type ReportName = keyof typeof REPORTS;

export const PRESETS = {
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  last_year: "Last year",
  all: "All time",
} as const;
export type Preset = keyof typeof PRESETS;

/** The first and last day, both included. Null is open. */
export type Range = { from: string | null; to: string | null };

const pad = (value: number) => String(value).padStart(2, "0");

/** The last day of a month: "2026-02" is "2026-02-28". */
function lastDayOf(year: number, month: number): string {
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function presetRange(preset: Preset, today: string): Range {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  switch (preset) {
    case "this_month":
      return { from: `${today.slice(0, 7)}-01`, to: lastDayOf(year, month) };
    case "last_month": {
      const y = month === 1 ? year - 1 : year;
      const m = month === 1 ? 12 : month - 1;
      return { from: `${y}-${pad(m)}-01`, to: lastDayOf(y, m) };
    }
    case "this_year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case "last_year":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case "all":
      return { from: null, to: null };
  }
}

/** A real day the API takes: from 2000 to 2099. */
function isDay(value: string | undefined): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    year >= 2000 &&
    year <= 2099 &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export const isReport = (value: string | undefined): value is ReportName =>
  value !== undefined && Object.hasOwn(REPORTS, value);

const isPreset = (value: string | undefined): value is Preset =>
  value !== undefined && Object.hasOwn(PRESETS, value);

/**
 * The days a report covers, from the address: the days typed in, else a
 * preset. Unpaid invoices start with all of them; the others with this month.
 * A day that cannot be read is left open, and a last day typed before the
 * first is taken the other way round.
 */
export function rangeFrom(
  search: SearchParams,
  report: ReportName,
  today: string,
): { range: Range; preset: Preset | null } {
  const from = one(search.from);
  const to = one(search.to);
  if (isDay(from) || isDay(to)) {
    const first = isDay(from) ? from : null;
    const last = isDay(to) ? to : null;
    return {
      range:
        first && last && first > last
          ? { from: last, to: first }
          : { from: first, to: last },
      preset: null,
    };
  }
  const chosen = one(search.range);
  const preset: Preset = isPreset(chosen)
    ? chosen
    : report === "receivables"
      ? "all"
      : "this_month";
  return { range: presetRange(preset, today), preset };
}

/** "?from=2026-12-01&to=2026-12-31", or nothing for all time. */
export function rangeQuery(range: Range): string {
  const query = new URLSearchParams();
  if (range.from) query.set("from", range.from);
  if (range.to) query.set("to", range.to);
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** "1 Dec to 31 Dec 2026", "All time", "From 1 Dec 2026". */
export function rangeWords(range: Range): string {
  if (range.from && range.to) {
    if (range.from === range.to) return date(range.from);
    const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
    return `${date(range.from, sameYear ? { year: undefined } : {})} to ${date(range.to)}`;
  }
  if (range.from) return `From ${date(range.from)}`;
  if (range.to) return `Up to ${date(range.to)}`;
  return "All time";
}

/* ---------- What the API sends ---------- */

export type BucketSize = "day" | "week" | "month" | "year";
type Bucket = { from: string; to: string; size: BucketSize };

export type RevenueReport = {
  range: Range;
  today: string;
  totals: {
    invoices: number;
    jobs: number;
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
    paidCents: number;
    owedCents: number;
    averageCents: number | null;
  };
  customers: {
    customerId: string;
    customer: string;
    invoices: number;
    jobs: number;
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
    paidCents: number;
    owedCents: number;
  }[];
  chart: (Bucket & { cents: number; jobs: number })[];
};

export type GallonsReport = {
  range: Range;
  today: string;
  totals: {
    collectedGallons: number;
    jobs: number;
    averageGallons: number | null;
    loads: number;
    disposedGallons: number;
    gapGallons: number;
    onTrucksGallons: number;
  };
  chart: (Bucket & { gallons: number; jobs: number })[];
  loads: {
    id: string;
    label: string;
    status: "open" | "disposed" | "closed";
    truck: string;
    disposedOn: string;
    ticketNumber: string | null;
    jobs: number;
    collectedGallons: number;
    receivedGallons: number;
    gapGallons: number;
  }[];
};

export type TechnicianReport = {
  range: Range;
  today: string;
  totals: {
    visits: number;
    onSiteMinutes: number;
    bookedMinutes: number;
    gallons: number;
    handedBack: number;
    disposalRuns: number;
  };
  technicians: {
    id: string;
    name: string;
    initials: string;
    visits: number;
    onSiteMinutes: number;
    bookedMinutes: number;
    gallons: number;
    handedBack: number;
    disposalRuns: number;
  }[];
};

export type Age = "not_due" | "1_30" | "31_60" | "61_90" | "over_90";

export type ReceivablesReport = {
  range: Range;
  today: string;
  totals: {
    cents: number;
    count: number;
    overdueCents: number;
    overdueCount: number;
  };
  aging: { age: Age; cents: number; count: number }[];
  invoices: {
    id: string;
    label: string;
    customerId: string;
    customer: string;
    place: string | null;
    issuedOn: string | null;
    dueOn: string | null;
    state: PaymentState;
    stateText: string;
    onItsWay: boolean;
    daysLate: number;
    age: Age;
    totalCents: number;
    paidCents: number;
    balanceCents: number;
  }[];
};

export const AGE_LABEL: Record<Age, string> = {
  not_due: "Not due yet",
  "1_30": "1 to 30 days late",
  "31_60": "31 to 60 days late",
  "61_90": "61 to 90 days late",
  over_90: "Over 90 days late",
};

/** 225 minutes is "3 h 45 min"; none is "0 h". */
export function hoursLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest === 0 ? "0 h" : `${rest} min`;
  return rest === 0 ? `${number(hours)} h` : `${number(hours)} h ${rest} min`;
}

/* ---------- Charts ---------- */

/** The words under a column, short, and in its tooltip, in full. */
export function bucketLabels(bucket: Bucket, first: boolean) {
  const { from, size } = bucket;
  switch (size) {
    case "day":
      return {
        axis: date(from, { year: undefined }),
        full: date(from, { weekday: "short" }).replace(",", ""),
      };
    case "week": {
      const last = new Date(`${bucket.to}T00:00:00Z`);
      last.setUTCDate(last.getUTCDate() - 1);
      const lastDay = last.toISOString().slice(0, 10);
      return {
        axis: date(from, { year: undefined }),
        full:
          from === lastDay
            ? date(from)
            : `${date(from, { year: undefined })} to ${date(lastDay)}`,
      };
    }
    case "month":
      return {
        axis:
          first || from.slice(5, 7) === "01"
            ? date(from, { day: undefined })
            : date(from, { day: undefined, year: undefined }),
        full: date(from, { day: undefined, month: "long" }),
      };
    case "year":
      return { axis: from.slice(0, 4), full: from.slice(0, 4) };
  }
}

export const BUCKET_WORDS: Record<BucketSize, string> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
};

/** Round steps for an axis that reaches at least the highest value. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const size = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((times) => times * size).find((s) => s >= raw) ??
    10 * size;
  const whole = Math.max(1, step);
  const top = Math.ceil(max / whole) * whole;
  const ticks: number[] = [];
  for (let value = 0; value <= top + whole / 2; value += whole) {
    ticks.push(Math.round(value * 100) / 100);
  }
  return ticks;
}

/** Axis numbers: in full below 10,000, then 12K. */
export function compact(value: number): string {
  if (value < 10_000) return number(value);
  const thousands = value / 1000;
  return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
}

export const dollarsAxis = (dollars: number) => `$${compact(dollars)}`;

export const wholeDollars = (cents: number) => wholeMoney(cents);
