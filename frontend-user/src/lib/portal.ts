import type { Tone } from "@/components/ui";
import { date, localDay, money, plural, time } from "@/lib/format";
import type { PaymentState } from "@/lib/invoices";

/* The customer portal, as the API returns it. */

export type LocationStatus =
  "today" | "booked" | "overdue" | "on_schedule" | "none";

export type PortalLocation = {
  id: string;
  name: string;
  address: string;
  city: string;
  /** "Every month", or null when nothing repeats. */
  frequency: string | null;
  status: LocationStatus;
  /** When the contract's next cleaning is due, if nothing is booked. */
  dueOn: string | null;
  daysLate: number;
  next: {
    startsAt: string;
    status: "scheduled" | "on_my_way" | "on_site";
    arrivesAt: string | null;
    /** First name only. */
    technician: string;
  } | null;
};

export type TodoItem =
  | {
      kind: "times";
      key: string;
      jobId: string;
      number: number;
      location: string;
      count: number;
    }
  | {
      kind: "overdue";
      key: string;
      locationId: string;
      location: string;
      daysLate: number;
    }
  | {
      kind: "invoice";
      key: string;
      invoiceId: string;
      label: string;
      balanceCents: number;
      state: PaymentState;
      stateText: string;
    }
  | {
      kind: "quote";
      key: string;
      jobId: string;
      number: number;
      location: string;
      totalCents: number;
    };

export type RequestStatus = "new" | "converted" | "closed";

export type PortalRequest = {
  id: string;
  locationId: string;
  location: string;
  note: string;
  urgent: boolean;
  status: RequestStatus;
  createdAt: string;
  closedReason: string | null;
  jobNumber: number | null;
};

export type Overview = {
  today: string;
  /** An admin looking on: nothing can be changed. */
  readOnly: boolean;
  customer: { id: string; name: string };
  company: {
    name: string;
    phone: string | null;
    email: string | null;
    timeZone: string;
  };
  locations: PortalLocation[];
  todo: TodoItem[];
  requests: PortalRequest[];
};

export type PortalVisit = {
  jobId: string;
  number: number;
  servedOn: string | null;
  location: string;
  gallons: number | null;
  /** held: the report waits for the invoice to be paid. */
  report: "ready" | "held" | "none";
  /** waiting: the manifest is sent once the truck is emptied. */
  manifest: "ready" | "waiting" | "none";
  manifestLabel: string | null;
  invoice: { id: string; label: string; state: PaymentState } | null;
};

export type PortalHistory = { readOnly: boolean; visits: PortalVisit[] };

export type PortalQuote = {
  jobId: string;
  number: number;
  description: string;
  frequency: string | null;
  location: string;
  sentAt: string;
  acceptedAt: string | null;
  acceptedName: string | null;
  totalCents: number;
  state: "open" | "accepted" | "closed";
};

export type PortalQuotes = { readOnly: boolean; quotes: PortalQuote[] };

export type PortalInvoice = {
  id: string;
  label: string;
  state: PaymentState;
  stateText: string;
  totalCents: number;
  paidCents: number;
  refundedCents: number;
  balanceCents: number;
  /** The whole balance is on its way: nothing to pay. */
  onItsWay: boolean;
  issuedOn: string | null;
  dueOn: string | null;
  place: string | null;
  /** One invoice for the visits of several restaurants. */
  combined: boolean;
};

/** The card the customer agreed to have charged after later visits. */
export type SavedCard = {
  /** "Visa ending 4242" */
  label: string;
  /** "12/2030" */
  expiry: string | null;
  agreedAt: string;
};

export type PortalInvoices = {
  today: string;
  readOnly: boolean;
  savedCard: SavedCard | null;
  totals: { openCents: number; openCount: number; overdueCount: number };
  invoices: PortalInvoice[];
};

/** What the pages read from the API. */
export const portalPaths = {
  overview: "/portal/overview",
  history: "/portal/history",
  quotes: "/portal/quotes",
  invoices: "/portal/invoices",
  requests: "/portal/service-requests",
  times: (jobId: string) => `/portal/jobs/${jobId}/times`,
  savedCard: "/portal/saved-card",
};

/**
 * Links the browser follows itself: each opens a page through a fresh
 * private link, or downloads a document.
 */
export const portalLinks = {
  quote: (jobId: string) => `/api/v1/portal/quotes/${jobId}/open`,
  pay: (invoiceId: string) => `/api/v1/portal/invoices/${invoiceId}/open`,
  invoicePdf: (invoiceId: string) => `/api/v1/portal/invoices/${invoiceId}/pdf`,
  report: (jobId: string) => `/api/v1/portal/jobs/${jobId}/report`,
  manifest: (jobId: string) => `/api/v1/portal/jobs/${jobId}/manifest`,
};

export const LOCATION_PILL: Record<
  LocationStatus,
  { tone: Tone; label: string }
> = {
  today: { tone: "blue", label: "Visit today" },
  booked: { tone: "green", label: "Booked" },
  overdue: { tone: "red", label: "Overdue" },
  on_schedule: { tone: "green", label: "On schedule" },
  none: { tone: "neutral", label: "Nothing planned" },
};

export const INVOICE_TONE: Record<PaymentState, Tone> = {
  draft: "neutral",
  void: "neutral",
  paid: "green",
  part_paid: "amber",
  overdue: "red",
  due: "amber",
};

export const REQUEST_PILL: Record<
  RequestStatus,
  { tone: Tone; label: string }
> = {
  new: { tone: "blue", label: "With the office" },
  converted: { tone: "green", label: "Visit being planned" },
  closed: { tone: "neutral", label: "Closed" },
};

export const QUOTE_PILL: Record<
  PortalQuote["state"],
  { tone: Tone; label: string }
> = {
  open: { tone: "amber", label: "Waiting for you" },
  accepted: { tone: "green", label: "Accepted" },
  closed: { tone: "neutral", label: "Closed" },
};

export const PREFERRED_TIMES = [
  { value: "any", label: "Any time" },
  { value: "mornings", label: "Mornings" },
  { value: "afternoons", label: "Afternoons" },
] as const;

const days = (count: number) => plural(count, "day");

/** "Naples. Cleaned every month." */
export function placeLine(place: PortalLocation): string {
  return place.frequency
    ? `${place.city}. Cleaned ${place.frequency.toLowerCase()}.`
    : `${place.city}.`;
}

/** The line under the restaurant's name: its next visit, or how late it is. */
export function visitLine(
  place: PortalLocation,
  timeZone: string,
): { text: string; strong?: string } {
  const { next } = place;
  if (next) {
    if (next.status === "on_my_way") {
      return { text: `${next.technician} is on the way.` };
    }
    if (next.status === "on_site") {
      return { text: `${next.technician} is on site now.` };
    }
    const at = time(next.startsAt, timeZone);
    if (place.status === "today") {
      return { text: `Technician ${next.technician}, `, strong: at };
    }
    return {
      text: "Next visit: ",
      strong: `${date(localDay(next.startsAt, timeZone))}, ${at}`,
    };
  }
  if (place.status === "overdue" && place.dueOn) {
    return { text: "Due since ", strong: date(place.dueOn) };
  }
  if (place.status === "on_schedule" && place.dueOn) {
    return { text: "Next cleaning due ", strong: date(place.dueOn) };
  }
  return { text: "No visit planned." };
}

/** The words of a line in "To do". */
export function todoText(item: TodoItem): string {
  switch (item.kind) {
    case "times":
      return `${item.location} cleaning: ${plural(item.count, "time")} to choose from`;
    case "overdue":
      return `${item.location} cleaning is ${days(item.daysLate)} overdue`;
    case "invoice":
      return item.state === "part_paid"
        ? `Invoice ${item.label}, ${money(item.balanceCents)} still due`
        : `Invoice ${item.label}, ${money(item.balanceCents)}, ${item.stateText.toLowerCase()}`;
    case "quote":
      return `Quote for ${item.location}, ${money(item.totalCents)}`;
  }
}
