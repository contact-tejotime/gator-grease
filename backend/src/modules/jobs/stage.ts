import type { JobStatus } from "./service.ts";

/** The steps of the job card, in order. Worked out, never stored. */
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

/** Where a job is now. Null when it ended without a visit. */
export function stageOf(job: {
  status: JobStatus;
  booked: boolean;
  invoiceSent: boolean;
  paid: boolean;
  reportSent: boolean;
}): Stage | null {
  switch (job.status) {
    case "draft":
    case "quote":
      return "created";
    case "work_order":
      return job.booked ? "scheduled" : "work_order";
    case "in_progress":
      return "in_progress";
    case "completed":
      if (job.paid) return job.reportSent ? "report_sent" : "paid";
      return job.invoiceSent ? "invoiced" : "completed";
    case "unsuccessful":
    case "cancelled":
      return null;
  }
}
