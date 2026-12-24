/**
 * The business rules behind the screens, as small pure functions.
 * Each one names the number in the design it reproduces; rules.test.ts
 * checks those numbers.
 */
import type {
  BookingStatus,
  Cents,
  CompanyRules,
  CostRates,
  Customer,
  DamageNote,
  DateString,
  Frequency,
  Gallons,
  Invoice,
  JobCategory,
  Location,
  PriceListItem,
  TruckLoad,
} from "./types.ts";

/** Days the hauler has to send the completed manifest to the restaurant and the county. */
export const MANIFEST_SEND_DAYS = 30;
/** Years a manifest stays on file. */
export const MANIFEST_KEEP_YEARS = 1;
/** A flexible contract visit shows as due this many days ahead. */
export const VISIT_DUE_LEAD_DAYS = 14;
/** Photos are made smaller on the phone: the longest edge, in pixels. */
export const PHOTO_MAX_EDGE = 1600;

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcDay(date: DateString): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole days from one calendar date to another. Negative when "to" is earlier. */
export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((toUtcDay(to) - toUtcDay(from)) / DAY_MS);
}

/** What the customer still owes on an invoice. */
export function invoiceBalance(
  invoice: Pick<Invoice, "total" | "payments">,
): Cents {
  const paid = invoice.payments.reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
  return invoice.total - paid;
}

/**
 * The service report goes to the customer only when the invoice is paid in
 * full, unless the company turns the rule off. The manifest is a separate
 * document and never waits for payment.
 */
export function canReleaseReport(
  invoice: Pick<Invoice, "total" | "payments">,
  rules: Pick<CompanyRules, "holdReportUntilPaid">,
): boolean {
  return !rules.holdReportUntilPaid || invoiceBalance(invoice) <= 0;
}

/**
 * Days left to send a manifest. Removed on 2 Dec 2026 and looked at on
 * 23 Dec 2026, this is 9, as on manifest M-1024.
 */
export function daysLeftToSendManifest(
  removedOn: DateString,
  today: DateString,
): number {
  return MANIFEST_SEND_DAYS - daysBetween(removedOn, today);
}

/** Gallons on a truck load: 210 + 95 + 335 + 0 is 640 on load L-0042. */
export function loadGallons(load: Pick<TruckLoad, "pickups">): Gallons {
  return load.pickups.reduce((sum, pickup) => sum + pickup.gallons, 0);
}

/**
 * Whether the planned visits still fit on the truck. Truck 1 holds 1,000:
 * 640 on board plus 96 and 90 planned is 826, so it fits.
 */
export function plannedLoad(
  capacity: Gallons,
  onBoard: Gallons,
  plannedVisits: Gallons[],
): { planned: Gallons; fits: boolean; roomLeft: Gallons } {
  const planned = plannedVisits.reduce(
    (sum, gallons) => sum + gallons,
    onBoard,
  );
  return { planned, fits: planned <= capacity, roomLeft: capacity - planned };
}

/**
 * Gallons collected minus gallons the facility received. Load L-0041:
 * 980 collected, 940 received, so 40. Anything but zero needs a note
 * before the load is closed.
 */
export function disposalDifference(
  load: Pick<TruckLoad, "pickups" | "disposal">,
): Gallons {
  if (!load.disposal) return 0;
  return loadGallons(load) - load.disposal.gallonsReceived;
}

/**
 * The cleaning price for a location, picked by the total size of its traps.
 * Two 50 gallon traps are 100 gallons: the "51 to 100" price, $220.00.
 */
export function priceForCapacity(
  priceList: PriceListItem[],
  capacity: Gallons,
): PriceListItem | undefined {
  return priceList.find(
    (item) =>
      item.capacityFrom !== undefined &&
      item.capacityTo !== undefined &&
      capacity >= item.capacityFrom &&
      capacity <= item.capacityTo,
  );
}

/**
 * What a job category adds to the price. After hours and emergency jobs add
 * the "Extra" line of the price list, $100.00; a standard job adds nothing.
 */
export function categoryExtra(
  priceList: PriceListItem[],
  category: JobCategory,
): Cents {
  return priceList
    .filter((item) => item.appliesTo?.includes(category))
    .reduce((sum, item) => sum + item.unitPrice, 0);
}

/**
 * Who receives a location's invoices, reports and manifests. Coastal Kitchens
 * has 3 locations and one address for all of them; a location can add a copy.
 */
export function documentRecipients(
  customer: Pick<Customer, "documentsEmail">,
  location: Pick<Location, "documentsCopyEmail">,
): string[] {
  const copy = location.documentsCopyEmail;
  if (!copy || copy.toLowerCase() === customer.documentsEmail.toLowerCase()) {
    return [customer.documentsEmail];
  }
  return [customer.documentsEmail, copy];
}

/**
 * What happens to the money when the technician completes a visit.
 * Paid on site: nothing is left to do. A saved card the customer agreed to:
 * it is charged. Otherwise the invoice goes out by itself, as it does in the
 * design, or waits for the office when the company turned that rule off.
 */
export function paymentStepOnCompletion(
  balance: Cents,
  customer: Pick<Customer, "savedPaymentMethod">,
  rules: Pick<
    CompanyRules,
    "chargeSavedCardOnCompletion" | "sendInvoiceOnCompletion"
  >,
):
  | "nothing_due"
  | "charge_saved_card"
  | "send_invoice"
  | "office_sends_invoice" {
  if (balance <= 0) return "nothing_due";
  if (
    rules.chargeSavedCardOnCompletion &&
    customer.savedPaymentMethod?.autoPayAgreed
  ) {
    return "charge_saved_card";
  }
  return rules.sendInvoiceOnCompletion
    ? "send_invoice"
    : "office_sends_invoice";
}

const FREQUENCY_STEP: Record<Frequency, { days?: number; months?: number }> = {
  weekly: { days: 7 },
  every_2_weeks: { days: 14 },
  monthly: { months: 1 },
  every_2_months: { months: 2 },
  every_3_months: { months: 3 },
};

/**
 * The date the next visit is due about. Every 3 months from 23 Dec 2026 is
 * 23 Mar 2027, then 23 Jun and 23 Sep, as on the contracts screen. A day the
 * month does not have becomes its last day: 30 Nov plus 3 months is 28 Feb.
 */
export function nextDueDate(
  from: DateString,
  frequency: Frequency,
): DateString {
  const [year, month, day] = from.split("-").map(Number);
  const step = FREQUENCY_STEP[frequency];
  let next: Date;
  if (step.months) {
    const lastDay = new Date(
      Date.UTC(year, month - 1 + step.months + 1, 0),
    ).getUTCDate();
    next = new Date(
      Date.UTC(year, month - 1 + step.months, Math.min(day, lastDay)),
    );
  } else {
    next = new Date(Date.UTC(year, month - 1, day + (step.days ?? 0)));
  }
  return next.toISOString().slice(0, 10);
}

/**
 * Whether a flexible visit belongs on the "due" list of the dispatch board:
 * it is due within 14 days, or already overdue.
 */
export function isVisitDue(dueOn: DateString, today: DateString): boolean {
  return daysBetween(today, dueOn) <= VISIT_DUE_LEAD_DAYS;
}

/**
 * The size a photo is reduced to before it uploads, so it gets through on a
 * weak signal. A 4032 by 3024 phone photo becomes 1600 by 1200; a smaller
 * photo is left alone.
 */
export function photoUploadSize(
  width: number,
  height: number,
  maxEdge: number = PHOTO_MAX_EDGE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

/**
 * The damage question is answered when the technician saw none, or said what
 * and where. "Yes" without a description cannot be saved.
 */
export function damageNoteComplete(
  note: Pick<DamageNote, "damageSeen" | "description">,
): boolean {
  return !note.damageSeen || Boolean(note.description?.trim());
}

/**
 * The customer's "technician on the way" page follows the truck only between
 * "On my way" and arrival. Before and after, it shows no position.
 */
export function trackingIsLive(status: BookingStatus): boolean {
  return status === "on_my_way";
}

/**
 * Profit estimate on the job card. Job 17: $170.00 invoiced, 1 hour at
 * $28.00, $9.00 fuel, 96 gallons at $0.18 is $17.28, leaving $115.72, 68%.
 */
export function estimateJobProfit(
  job: { invoiceTotal: Cents; laborHours: number; gallons: Gallons },
  rates: CostRates,
): {
  labor: Cents;
  fuel: Cents;
  disposal: Cents;
  profit: Cents;
  marginPercent: number;
} {
  const labor = Math.round(job.laborHours * rates.laborPerHour);
  const fuel = rates.fuelPerJob;
  const disposal = Math.round(job.gallons * rates.disposalPerGallon);
  const profit = job.invoiceTotal - labor - fuel - disposal;
  const marginPercent =
    job.invoiceTotal > 0 ? Math.round((profit / job.invoiceTotal) * 100) : 0;
  return { labor, fuel, disposal, profit, marginPercent };
}
