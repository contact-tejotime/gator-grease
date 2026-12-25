import { and, eq } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import {
  damageNotes,
  formQuestions,
  photos,
  reportAnswers,
  serviceReports,
  signatures,
} from "../../db/schema/index.ts";
import {
  progressOf,
  ROLE_OF_KEY,
  SIGN_KEYS,
  STAGE_OF_KEY,
  type Answered,
  type AnswerValue,
  type Question,
} from "./questions.ts";

/* How far a job's report is. Read by the job card and the technician's job. */

export type Report = typeof serviceReports.$inferSelect;

export async function reportOf(
  executor: Executor,
  jobId: string,
): Promise<Report | null> {
  const [report] = await executor
    .select()
    .from(serviceReports)
    .where(eq(serviceReports.jobId, jobId));
  return report ?? null;
}

/** Everything the technician has answered so far, by question key. */
export async function answeredOf(
  executor: Executor,
  report: Report,
  questions: Question[],
): Promise<Answered> {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const values = new Map<string, AnswerValue>();
  for (const row of await executor
    .select()
    .from(reportAnswers)
    .where(eq(reportAnswers.reportId, report.id))) {
    const question = byId.get(row.questionId);
    if (question) values.set(question.key, row.value as AnswerValue);
  }
  const counts = new Map<string, number>();
  for (const photo of await executor
    .select({ questionId: photos.questionId })
    .from(photos)
    .where(eq(photos.jobId, report.jobId))) {
    const question = photo.questionId ? byId.get(photo.questionId) : null;
    if (question) {
      counts.set(question.key, (counts.get(question.key) ?? 0) + 1);
    }
  }
  const signed = new Set<"hauler" | "customer">();
  for (const row of await executor
    .select({ role: signatures.role })
    .from(signatures)
    .where(eq(signatures.jobId, report.jobId))) {
    if (row.role !== "operator") signed.add(row.role);
  }
  // A signature question answers for its role.
  for (const question of questions) {
    const role = ROLE_OF_KEY[question.key];
    if (role && signed.has(role)) counts.set(question.key, 1);
  }
  return { values, photos: counts, signatures: signed };
}

export type ReportProgress = {
  id: string;
  status: Report["status"];
  answered: number;
  total: number;
  /** The position of the first required question without an answer. */
  next: number | null;
  photos: { before: number; after: number; work_area: number; other: number };
  /** Whether "any damage?" is answered, before and after cleaning. */
  damage: { before: boolean; after: boolean };
  signed: { hauler: boolean; customer: boolean };
  /** Where the photo questions and the signing start, to link to them. */
  positions: {
    before: number | null;
    after: number | null;
    work_area: number | null;
    sign: number | null;
  };
  lockedAt: Date | null;
  sentAt: Date | null;
  pdfFileId: string | null;
  totalGallons: number | null;
  result: string | null;
};

/** Null when the technician has not started the report. */
export async function reportProgress(
  executor: Executor,
  jobId: string,
): Promise<ReportProgress | null> {
  const report = await reportOf(executor, jobId);
  if (!report) return null;
  const questions = await executor
    .select()
    .from(formQuestions)
    .where(
      and(
        eq(formQuestions.versionId, report.versionId),
        eq(formQuestions.companyId, report.companyId),
      ),
    )
    .orderBy(formQuestions.position);
  const answered = await answeredOf(executor, report, questions);
  const progress = progressOf(questions, answered);
  const counts = { before: 0, after: 0, work_area: 0, other: 0 };
  for (const photo of await executor
    .select({ stage: photos.stage })
    .from(photos)
    .where(eq(photos.jobId, jobId))) {
    counts[photo.stage] += 1;
  }
  const notes = await executor
    .select({ stage: damageNotes.stage })
    .from(damageNotes)
    .where(eq(damageNotes.jobId, jobId));
  const positionOf = (stage: string) =>
    questions.find(
      (question) =>
        question.type === "photo" && STAGE_OF_KEY[question.key] === stage,
    )?.position ?? null;
  return {
    id: report.id,
    status: report.status,
    ...progress,
    photos: counts,
    damage: {
      before: notes.some((note) => note.stage === "before"),
      after: notes.some((note) => note.stage === "after"),
    },
    signed: {
      hauler: answered.signatures.has("hauler"),
      customer: answered.signatures.has("customer"),
    },
    positions: {
      before: positionOf("before"),
      after: positionOf("after"),
      work_area: positionOf("work_area"),
      sign:
        questions.find((question) => SIGN_KEYS.includes(question.key))
          ?.position ?? null,
    },
    lockedAt: report.lockedAt,
    sentAt: report.sentAt,
    pdfFileId: report.pdfFileId,
    totalGallons: report.totalGallons,
    result: report.result,
  };
}
