import type { ReportProgress } from "./report";
import type { Tone } from "@/components/ui";
import type { Frequency } from "./words";

/* The technician's day and the customer's visit links, as the API sends them. */

export type BookingStatus =
  "scheduled" | "on_my_way" | "on_site" | "done" | "handed_back" | "cancelled";

export type Booking = {
  id: string;
  kind: "visit" | "disposal_run" | "survey";
  status: BookingStatus;
  jobId: string | null;
  jobNumber: number | null;
  jobStatus: string | null;
  category: "standard" | "after_hours" | "emergency" | null;
  description: string | null;
  customer: string | null;
  locationId: string | null;
  location: string | null;
  address: string | null;
  city: string | null;
  technicianId: string;
  technician: string;
  truckId: string | null;
  truck: string | null;
  startsAt: string;
  endsAt: string;
  date: string;
  time: string;
  durationMinutes: number;
  estimatedGallons: number;
  arrivesAt: string | null;
  onMyWayAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  note: string | null;
};

export type Today = {
  date: string;
  timeZone: string;
  technician: { id: string; name: string };
  truck: {
    id: string;
    name: string;
    capacityGallons: number;
    onBoardGallons: number;
  } | null;
  bookings: (Booking & {
    contactName: string | null;
    contactPhone: string | null;
    accessNotes: string | null;
  })[];
  nextId: string | null;
  doneCount: number;
  /** The open load of the truck, for the disposal run. */
  load: { id: string; label: string } | null;
};

export type TechJob = {
  job: {
    id: string;
    number: number;
    status: string;
    category: "standard" | "after_hours" | "emergency";
    description: string;
    instructions: string | null;
    frequency: Frequency | null;
    durationMinutes: number;
    estimatedGallons: number;
    poNumber: string | null;
  };
  booking: Booking | null;
  customer: { id: string; name: string };
  location: {
    id: string;
    name: string;
    address: string;
    city: string;
    state: string;
    zip: string | null;
    latitude: number | null;
    longitude: number | null;
    contactName: string | null;
    contactRole: string | null;
    contactPhone: string | null;
    managerName: string | null;
    managerPhone: string | null;
    accessNotes: string | null;
    businessHours: string | null;
    mapsUrl: string;
  };
  traps: {
    id: string;
    number: number;
    kind: "inside_trap" | "outside_interceptor";
    capacityGallons: number;
    capacityEstimated: boolean;
    position: string | null;
    photoFileId: string | null;
  }[];
  prices: {
    lines: { description: string; quantity: number; unitPriceCents: number }[];
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
  } | null;
  handBack: {
    reason: HandBackReason;
    reasonLabel: string;
    note: string | null;
    at: string;
  } | null;
  /** The service report, once the job has started. */
  report: ReportProgress | null;
  timeZone: string;
};

export type Visit = {
  company: { name: string; phone: string | null; timeZone: string };
  place: string;
  description: string;
  technician: { name: string; phone: string | null };
  status: BookingStatus;
  startsAt: string;
  arrivesAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  live: boolean;
};

export type Offers = {
  company: { name: string; phone: string | null; timeZone: string };
  number: number;
  place: string;
  description: string;
  durationMinutes: number;
  options: {
    id: string;
    startsAt: string;
    endsAt: string;
    technician: string;
    label: string;
  }[];
  chosen: { id: string; startsAt: string; label: string } | null;
  state: "open" | "chosen" | "closed";
};

export type HandBackReason =
  | "truck_full"
  | "running_late"
  | "no_site_access"
  | "equipment_problem"
  | "not_available"
  | "other";

export const HAND_BACK_REASONS: Record<HandBackReason, string> = {
  truck_full: "Truck is full or needs the disposal run first",
  running_late: "Running late on the job before",
  no_site_access: "Cannot get into the site",
  equipment_problem: "Truck or equipment problem",
  not_available: "Not available at that time",
  other: "Something else",
};

export const BOOKING_STATUS: Record<
  BookingStatus,
  { label: string; tone: Tone }
> = {
  scheduled: { label: "Scheduled", tone: "neutral" },
  on_my_way: { label: "On the way", tone: "blue" },
  on_site: { label: "In progress", tone: "blue" },
  done: { label: "Completed", tone: "green" },
  handed_back: { label: "Handed back", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const techPath = (jobId: string) =>
  `/tech/jobs/${encodeURIComponent(jobId)}`;
export const visitPath = (token: string) =>
  `/public/visits/${encodeURIComponent(token)}`;
export const timesPath = (token: string) =>
  `/public/times/${encodeURIComponent(token)}`;

/** "13:05" reads as "1:05 PM". */
export function clockLabel(time: string): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const twelve = hours % 12 || 12;
  return `${twelve}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** The clock where the company is, "13:05", some minutes from now. */
export function clockIn(minutes: number, timeZone: string): string {
  const moment = new Date(Date.now() + minutes * 60_000);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(moment);
  return parts.replace(/^24/, "00");
}
