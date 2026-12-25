import type { ReportProgress } from "./forms";
import type { Tone } from "@/components/ui";
import type { ContractStatus } from "./contracts";
import type { Customer, Location } from "./customers";
import type { Booking, HandBackReason } from "./scheduling";
import type { Frequency, PreferredTime } from "./words";
import type { InvoiceSummary } from "@/lib/invoices";

export * from "./words";

export type Category = "standard" | "after_hours" | "emergency";
export type JobStatus =
  | "draft"
  | "quote"
  | "work_order"
  | "in_progress"
  | "completed"
  | "unsuccessful"
  | "cancelled";

export type Line = {
  id?: string;
  priceItemId: string | null;
  description: string;
  quantity: number;
  unitPriceCents: number;
  /** On an invoice: the job the line belongs to. Null for a typed line. */
  jobId?: string | null;
};

export type PriceItem = {
  id: string;
  code: string;
  description: string;
  unitPriceCents: number;
  capacityFrom: number | null;
  capacityTo: number | null;
  appliesTo: Category[];
};

export type JobTemplate = {
  id: string;
  name: string;
  description: string;
  instructions: string | null;
  category: Category;
  addsCleaningPrice: boolean;
  createsManifest: boolean;
  durationMinutes: number;
  /** The service report the technician fills in. Null: the first form. */
  formId: string | null;
  lines: { priceItemId: string; quantity: number }[];
};

export type Profit = {
  revenueCents: number;
  laborMinutes: number;
  laborCents: number;
  fuelCents: number;
  gallons: number;
  disposalCents: number;
  profitCents: number;
  marginPercent: number;
};

export type DiaryEntry = {
  id: string;
  at: string;
  kind: "note" | "status" | "message" | "customer" | "file";
  author: string;
  text: string;
  delivery: "queued" | "sent" | "failed" | "not_configured" | null;
  fileId: string | null;
  fileName: string | null;
};

export const STAGES = [
  "created",
  "work_order",
  "scheduled",
  "in_progress",
  "completed",
  "invoiced",
  "paid",
  "report_sent",
] as const;
export type Stage = (typeof STAGES)[number];

export type Job = {
  id: string;
  number: number;
  status: JobStatus;
  source: "quote" | "contract" | "office";
  category: Category;
  description: string;
  instructions: string | null;
  frequency: Frequency | null;
  poNumber: string | null;
  preferredTime: PreferredTime | null;
  durationMinutes: number;
  estimatedGallons: number;
  closedReason: string | null;
  templateId: string;
  contractId: string | null;
  queueId: string | null;
  holdUntil: string | null;
};

export type JobRecord = {
  job: Job;
  stage: Stage | null;
  customer: Customer;
  location: Location;
  template: { id: string; name: string; createsManifest: boolean };
  lines: Line[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  missingPrice: boolean;
  quote: {
    sentAt: string;
    acceptedAt: string | null;
    acceptedName: string | null;
    signedFileId: string | null;
  } | null;
  diary: DiaryEntry[];
  profit: Profit;
  /** The visit on the board, when there is one. */
  booking: Booking | null;
  handBack: {
    reason: HandBackReason;
    note: string | null;
    at: string;
    technician: string;
  } | null;
  contract: ContractSummary | null;
  queue: { id: string; name: string } | null;
  /** The service report, once the technician has started it. */
  report: ReportProgress | null;
  /** The truck load and the manifest, once the job is completed. */
  load: { id: string; label: string; status: string; gallons: number } | null;
  manifest: {
    id: string;
    label: string;
    status: "waiting_for_disposal" | "ready_to_send" | "sent";
    dueOn: string | null;
    daysLeft: number | null;
  } | null;
  /** The invoice the job is on, from the start of the visit. */
  invoice: InvoiceSummary | null;
};

export type ContractSummary = {
  id: string;
  frequency: Frequency;
  frequencyLabel: string;
  booking: "fixed_date" | "flexible";
  nextVisitOn: string;
  renewsOn: string;
  signedOn: string | null;
  priceCents: number;
  yearlyCents: number;
  status: ContractStatus;
};

/* ---------- Words ---------- */

export const CATEGORIES: Record<Category, string> = {
  standard: "Standard",
  after_hours: "After hours",
  emergency: "Emergency",
};

export const JOB_STATUS: Record<JobStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  quote: { label: "Quote sent", tone: "blue" },
  work_order: { label: "Work order", tone: "amber" },
  in_progress: { label: "In progress", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  unsuccessful: { label: "Unsuccessful", tone: "red" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const isOpen = (status: JobStatus) =>
  ["draft", "quote", "work_order", "in_progress"].includes(status);

/** 60 is "1 hour", 90 is "1.5 hours", 30 is "30 minutes". */
export const durationLabel = (minutes: number) =>
  minutes < 60
    ? `${minutes} minutes`
    : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

export const DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
