import type { Tone } from "@/components/ui";
import type { Category, Frequency, Line } from "./jobs";

/* Maintenance contracts, as the API sends them. */

export type ContractStatus =
  | "not_signed"
  | "active"
  | "renewal_due"
  | "missed_service"
  | "cancel_requested"
  | "ended";

export type ContractRow = {
  id: string;
  customerId: string;
  customer: string;
  locationId: string;
  location: string;
  address: string;
  city: string;
  frequency: Frequency;
  frequencyLabel: string;
  booking: "fixed_date" | "flexible";
  startsOn: string;
  nextVisitOn: string;
  renewsOn: string;
  signedOn: string | null;
  yearlyIncreasePercent: number;
  priceCents: number;
  yearlyCents: number;
  visitsPerYear: number;
  status: ContractStatus;
  statusLabel: string;
  technicianId: string | null;
  technician: string | null;
  daysLate: number;
  daysToRenewal: number;
  cancelNote: string | null;
  hasOpenJob: boolean;
};

export type ContractVisit = {
  id: string;
  number: number;
  status: string;
  createdAt: string;
  closedAt: string | null;
  startsAt: string | null;
  bookingStatus: string | null;
};

export type Contract = ContractRow & {
  visitTime: string;
  durationMinutes: number;
  category: Category;
  templateId: string;
  template: string;
  notes: string | null;
  endsOn: string | null;
  endedAt: string | null;
  endedReason: string | null;
  cancelRequestedAt: string | null;
  lines: Line[];
  nextPriceCents: number;
  upcoming: string[];
  visits: ContractVisit[];
  agreement: { id: string; name: string } | null;
  timeZone: string;
};

export type ContractList = {
  contracts: ContractRow[];
  counts: Record<ContractStatus | "all", number>;
  totals: {
    active: number;
    yearlyCents: number;
    dueSoon: number;
    renewalsSoon: number;
  };
  today: string;
};

export type DueVisits = {
  today: string;
  until: string;
  total: number;
  cities: {
    city: string;
    visits: {
      contractId: string;
      customer: string;
      location: string;
      address: string;
      dueOn: string;
      daysLate: number;
      frequency: Frequency;
      frequencyLabel: string;
      priceCents: number;
      technician: string | null;
    }[];
  }[];
};

export type MonthLoad = {
  month: string;
  from: string;
  to: string;
  days: { date: string; count: number; minutes: number }[];
  total: number;
  byCity: { city: string; count: number }[];
};

/** The pill of a contract. Renewal and increase share one color. */
export function contractTone(status: ContractStatus): Tone {
  switch (status) {
    case "active":
      return "green";
    case "renewal_due":
      return "amber";
    case "missed_service":
    case "cancel_requested":
      return "red";
    default:
      return "neutral";
  }
}

export const CONTRACT_VIEWS: Record<ContractStatus | "all", string> = {
  all: "All",
  active: "Active",
  not_signed: "Not signed yet",
  renewal_due: "Renewal due",
  missed_service: "Service overdue",
  cancel_requested: "Asked to cancel",
  ended: "Ended",
};

export const BOOKING_WORDS = {
  fixed_date: "Fixed date",
  flexible: "Flexible, when due",
} as const;
