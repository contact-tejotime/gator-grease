/*
 * The service report on the technician's phone, as the API sends it
 * (module 5).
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

export type AnswerValue = string | number | string[];

export type PhotoStage = "before" | "after" | "work_area" | "other";

export const STAGE_WORDS: Record<PhotoStage, string> = {
  before: "Before photos",
  after: "After photos",
  work_area: "Completed work area",
  other: "Other photos",
};

/** The questions the Sign screen asks, not the report screens. */
export const SIGN_KEYS = [
  "hauler_name",
  "hauler_signature",
  "customer_name",
  "customer_signature",
];

export type ReportQuestion = {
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
  stage: PhotoStage | null;
  role: "hauler" | "customer" | null;
  skipped: boolean;
  answered: boolean;
  answer: AnswerValue | null;
  answeredAt: string | null;
};

export type ReportPhoto = {
  id: string;
  questionId: string | null;
  stage: PhotoStage;
  fileId: string;
  caption: string | null;
  takenAt: string;
  takenBy: string | null;
  source: "technician" | "office";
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

export type Gallons = {
  totalGallons: number;
  grayWaterGallons: number | null;
  fogGallons: number | null;
};

export type ReportStatus = "in_progress" | "held" | "sent";

/** GET /tech/jobs/:id/report */
export type TechReport = {
  job: { id: string; number: number; status: string; description: string };
  location: { id: string; name: string };
  booking: { id: string; status: string };
  technician: { id: string; name: string };
  traps: {
    id: string;
    number: number;
    kind: "inside_trap" | "outside_interceptor";
    capacityGallons: number;
    capacityEstimated: boolean;
  }[];
  timeZone: string;
  report: {
    id: string;
    status: ReportStatus;
    version: number;
    form: string;
    badge: string;
    lockedAt: string | null;
    openForBusiness: boolean | null;
    totalGallons: number | null;
    result: string | null;
  };
  questions: ReportQuestion[];
  photos: ReportPhoto[];
  damage: { before: DamageNote | null; after: DamageNote | null };
  signatures: { hauler: Signature | null; customer: Signature | null };
  progress: { answered: number; total: number; next: number | null };
  missing: { key: string; position: number; text: string }[];
  gallons: Gallons;
};

/** What PUT .../answers/:questionId sends back. */
export type SavedAnswer = {
  question: ReportQuestion;
  questions: Pick<ReportQuestion, "id" | "skipped" | "answered" | "answer">[];
  progress: TechReport["progress"];
  gallons: Gallons;
};

/** The short report on the job page. */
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
  totalGallons: number | null;
};

/** GET /tech/jobs/:id/summary: the Done screen. */
export type VisitSummary = {
  job: { id: string; number: number; status: string };
  location: { name: string };
  /** Where the invoice stands, without amounts. */
  invoice: {
    label: string;
    state: string;
    held: boolean;
    words: string;
  } | null;
  finishedAt: string | null;
  timeZone: string;
  report: {
    status: ReportStatus;
    answered: number;
    total: number;
    photos: number;
    signatures: { role: "hauler" | "customer"; name: string }[];
  } | null;
  gallons: { total: number; grayWater: number | null; fog: number | null };
  next: {
    jobId: string | null;
    kind: string;
    location: string | null;
    address: string | null;
    city: string | null;
    startsAt: string;
    status: string;
    estimatedGallons: number;
    note: string | null;
  } | null;
};

export const reportPath = (jobId: string) => `/tech/jobs/${jobId}/report`;

/** Hidden when the question it points at has the answer the rule names. */
export function isSkipped(
  question: Pick<ReportQuestion, "skipIfKey" | "skipIfValue">,
  answers: Map<string, AnswerValue>,
): boolean {
  if (!question.skipIfKey || question.skipIfValue === null) return false;
  const answer = answers.get(question.skipIfKey);
  if (answer === undefined) return false;
  if (Array.isArray(answer)) return answer.includes(question.skipIfValue);
  return String(answer) === question.skipIfValue;
}

/** Whether a typed answer counts as answered. */
export const hasAnswer = (value: AnswerValue | null | undefined) =>
  value !== null &&
  value !== undefined &&
  value !== "" &&
  !(Array.isArray(value) && value.length === 0);
