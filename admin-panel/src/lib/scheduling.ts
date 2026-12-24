import type { Tone } from "@/components/ui";
import type { Category, PreferredTime } from "./jobs";

/* The dispatch board, as the API sends it. */

export type BookingKind = "visit" | "disposal_run" | "survey";
export type BookingStatus =
  "scheduled" | "on_my_way" | "on_site" | "done" | "handed_back" | "cancelled";

export type Booking = {
  id: string;
  kind: BookingKind;
  status: BookingStatus;
  jobId: string | null;
  jobNumber: number | null;
  jobStatus: string | null;
  category: Category | null;
  description: string | null;
  customerId: string | null;
  customer: string | null;
  locationId: string | null;
  location: string | null;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  technicianId: string;
  technician: string;
  truckId: string | null;
  truck: string | null;
  startsAt: string;
  endsAt: string;
  /** "2026-12-23" and "13:00" where the company is. */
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

export type Truck = {
  id: string;
  name: string;
  tankGallons: number[];
  capacityGallons: number;
  onBoardGallons: number;
  defaultDriverId: string | null;
  defaultDriver: string | null;
};

export type BoardPerson = {
  id: string;
  name: string;
  initials: string;
  technician: boolean;
  truckId: string | null;
};

export type ToSchedule = {
  id: string;
  number: number;
  category: Category;
  description: string;
  customer: string;
  location: string;
  address: string;
  city: string;
  county: string;
  latitude: number | null;
  longitude: number | null;
  durationMinutes: number;
  estimatedGallons: number;
  preferredTime: PreferredTime | null;
  source: "quote" | "contract" | "office";
  contractId: string | null;
  createdAt: string;
  queueId: string | null;
  queue: string | null;
  holdUntil: string | null;
};

export type HandedBack = {
  id: string;
  bookingId: string;
  jobId: string;
  number: number;
  customer: string;
  location: string;
  city: string;
  technicianId: string;
  technician: string;
  reason: HandBackReason;
  note: string | null;
  at: string;
  startsAt: string;
  durationMinutes: number;
  estimatedGallons: number;
};

export type Board = {
  from: string;
  to: string;
  today: string;
  timeZone: string;
  board: { startHour: number; endHour: number; slotMinutes: number };
  closedDays: string[];
  staff: BoardPerson[];
  trucks: (Truck & { plannedGallons: number })[];
  bookings: Booking[];
  toSchedule: ToSchedule[];
  handedBack: HandedBack[];
  dueContracts: number;
};

export type Suggestion = {
  technicianId: string;
  technician: string;
  truckId: string | null;
  truck: string | null;
  date: string;
  time: string;
  reason: string;
};

export type Queue = { id: string; name: string; position: number };
export type ClosedDay = { id: string; date: string; reason: string };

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
  scheduled: { label: "Scheduled", tone: "green" },
  on_my_way: { label: "On the way", tone: "blue" },
  on_site: { label: "On site", tone: "blue" },
  done: { label: "Done", tone: "green" },
  handed_back: { label: "Handed back", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const KIND_LABELS: Record<BookingKind, string> = {
  visit: "Visit",
  disposal_run: "Disposal run",
  survey: "Site survey",
};

/** The color of a block on the board. */
export function toneOf(
  booking: Pick<Booking, "kind" | "status">,
): "green" | "blue" | "amber" | "neutral" {
  if (booking.kind !== "visit") return "neutral";
  if (booking.status === "handed_back") return "amber";
  if (booking.status === "on_my_way" || booking.status === "on_site") {
    return "blue";
  }
  return "green";
}

/** The views of the board and how many days each shows. */
export const BOARD_VIEWS = {
  day: { label: "Day", days: 1 },
  "3days": { label: "3 days", days: 3 },
  week: { label: "Week", days: 7 },
  "2weeks": { label: "2 weeks", days: 14 },
  month: { label: "Month", days: 0 },
  map: { label: "Map", days: 1 },
} as const;
export type BoardView = keyof typeof BOARD_VIEWS;

export const isBoardView = (value: string | undefined): value is BoardView =>
  value !== undefined && value in BOARD_VIEWS;

/* ---------- Calendar arithmetic on "2026-12-23" strings ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number) =>
  new Date(utc(date) + days * DAY_MS).toISOString().slice(0, 10);

export function addMonths(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)))
    .toISOString()
    .slice(0, 10);
}

/** 1 for Monday to 7 for Sunday. */
export const weekday = (date: string) => new Date(utc(date)).getUTCDay() || 7;

/** The Monday of the week a date is in. */
export const startOfWeek = (date: string) => addDays(date, 1 - weekday(date));

export const startOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

/** Every date from one to another, the second not included. */
export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date < to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/** "13:00" to minutes since midnight. */
export const minutesOf = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** "13:00" reads as "1:00 PM". */
export function clockLabel(time: string): string {
  const minutes = minutesOf(time);
  const hour = Math.floor(minutes / 60);
  const twelve = hour % 12 || 12;
  const rest = String(minutes % 60).padStart(2, "0");
  return `${twelve}:${rest} ${hour < 12 ? "AM" : "PM"}`;
}

/** Half-hour times of the board, "07:00" to "16:30". */
export function boardTimes(
  board: Board["board"] = { startHour: 7, endHour: 17, slotMinutes: 30 },
): string[] {
  const times: string[] = [];
  for (
    let minutes = board.startHour * 60;
    minutes < board.endHour * 60;
    minutes += board.slotMinutes
  ) {
    times.push(
      `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
    );
  }
  return times;
}

/** The decision page after a hand-back, as the API sends it. */
export type HandBackView = {
  job: {
    id: string;
    number: number;
    category: Category;
    description: string;
    durationMinutes: number;
    estimatedGallons: number;
    customer: string;
    location: string;
    address: string;
    city: string;
  };
  booking: Booking | null;
  handBack: {
    id: string;
    bookingId: string;
    technicianId: string;
    technician: string;
    reason: HandBackReason;
    reasonLabel: string;
    note: string | null;
    at: string;
    outcome: string | null;
    decidedAt: string | null;
  };
  options: Suggestion[];
  staff: { id: string; name: string; truckId: string | null }[];
};
