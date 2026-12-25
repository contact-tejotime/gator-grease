import { date, number } from "./format";

/*
 * Forms and service reports, as the API sends them (module 5).
 */

export type AnswerType =
  | "date"
  | "text"
  | "long_text"
  | "number"
  | "number_total"
  | "single_choice"
  | "multiple_choice"
  | "photo"
  | "signature";

export const ANSWER_TYPES: Record<AnswerType, string> = {
  date: "Date",
  text: "Text",
  long_text: "Long text",
  number: "Number",
  number_total: "Number, added up",
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  photo: "Photo",
  signature: "Signature",
};

export type FormSummary = {
  id: string;
  name: string;
  badge: string;
  version: number;
  updatedAt: string;
  questionCount: number;
  templates: string[];
};

export type FormQuestion = {
  id: string;
  key: string;
  position: number;
  text: string;
  type: AnswerType;
  required: boolean;
  help: string | null;
  choices: string[];
  skipIfKey: string | null;
  skipIfValue: string | null;
  /** Feeds the report, the totals or the manifest: it cannot be removed. */
  system: boolean;
};

export type FormView = {
  id: string;
  name: string;
  badge: string;
  archived: boolean;
  version: { id: string; number: number; at: string };
  questions: FormQuestion[];
  templates: { id: string; name: string }[];
};

/** A question as the builder edits it, before it is saved. */
export type DraftQuestion = Omit<FormQuestion, "id" | "position" | "key"> & {
  /** Stays the same while the question moves. */
  draftId: string;
  key: string | null;
};

export type PhotoStage = "before" | "after" | "work_area" | "other";

export const PHOTO_STAGES: Record<PhotoStage, string> = {
  before: "Before cleaning",
  after: "After cleaning",
  work_area: "Completed work area",
  other: "Other",
};

export type ReportStatus = "in_progress" | "held" | "sent";

export const REPORT_STATUS: Record<
  ReportStatus,
  { label: string; tone: "blue" | "amber" | "green" }
> = {
  in_progress: { label: "Being filled in", tone: "blue" },
  held: { label: "Signed, held until paid", tone: "amber" },
  sent: { label: "Sent to the customer", tone: "green" },
};

/** The short report on the job card, once the technician has started. */
export type ReportProgress = {
  id: string;
  status: ReportStatus;
  answered: number;
  total: number;
  next: number | null;
  photos: Record<PhotoStage, number>;
  damage: { before: boolean; after: boolean };
  signed: { hauler: boolean; customer: boolean };
  positions: {
    before: number | null;
    after: number | null;
    work_area: number | null;
    sign: number | null;
  };
  lockedAt: string | null;
  sentAt: string | null;
  pdfFileId: string | null;
  totalGallons: number | null;
  result: string | null;
};

export type JobPhoto = {
  id: string;
  questionId: string | null;
  stage: PhotoStage;
  fileId: string;
  caption: string | null;
  takenAt: string;
  takenBy: string | null;
  source: "technician" | "office";
  latitude: number | null;
  longitude: number | null;
  position: number;
};

export type DamageNote = {
  damageSeen: boolean;
  description: string | null;
  photoIds: string[];
  recordedAt: string;
};

export type Signature = {
  name: string;
  fileId: string;
  signedAt: string;
  signedBy: string | null;
};

export type ReportQuestion = {
  id: string;
  key: string;
  position: number;
  text: string;
  type: AnswerType;
  required: boolean;
  help: string | null;
  choices: string[];
  stage: PhotoStage | null;
  role: "hauler" | "customer" | null;
  skipped: boolean;
  answered: boolean;
  answer: string | number | string[] | null;
  answeredAt: string | null;
};

/** The whole report, as the office reads it. */
export type ReportView = {
  timeZone: string;
  report: {
    id: string;
    status: ReportStatus;
    version: number;
    form: string;
    badge: string;
    lockedAt: string | null;
    sentAt: string | null;
    openForBusiness: boolean | null;
    totalGallons: number | null;
    grayWaterGallons: number | null;
    fogGallons: number | null;
    result: string | null;
    pdfFileId: string | null;
    startedBy: string | null;
    completedBy: string | null;
    startedAt: string;
  } | null;
  questions: ReportQuestion[];
  photos: JobPhoto[];
  damage?: { before: DamageNote | null; after: DamageNote | null };
  signatures?: { hauler: Signature | null; customer: Signature | null };
  progress?: { answered: number; total: number; next: number | null };
  missing?: { key: string; position: number; text: string }[];
  gallons?: {
    totalGallons: number;
    grayWaterGallons: number | null;
    fogGallons: number | null;
  };
};

/** The photos tab of the job card. */
export type JobPhotos = {
  timeZone: string;
  locked: boolean;
  reportStarted: boolean;
  photos: JobPhoto[];
  damage: { before: DamageNote | null; after: DamageNote | null };
  questions: Record<"before" | "after" | "work_area", number | null>;
};

/** How an answer reads on screen. */
export function answerText(question: ReportQuestion): string {
  const { answer } = question;
  if (answer === null || answer === "") return "";
  if (Array.isArray(answer)) return answer.join(", ");
  if (question.type === "date" && typeof answer === "string") {
    return date(answer);
  }
  if (typeof answer === "number") return number(answer);
  return answer;
}
